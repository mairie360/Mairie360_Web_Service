#!/usr/bin/env python3
"""Temporary probe: CPU used by every container of the k6 stack, read from the cgroups.

`sample <out.csv>` reads every 2 s, for every running container, the `usage_usec` of its cgroup
`cpu.stat`, and the host's /proc/stat, and appends one line per container and interval:
time, container name, CPU used in the interval (in cores: 1.0 = one core busy all the time).
It stops on SIGTERM. `report <out.csv> <summary>` writes, per container, the mean and the
95th percentile of the cores it used and its share of the busy CPU, plus the host's busy cores,
to the job summary.

Standard library only: it runs on the bare GitHub runner.
"""

import json
import os
import signal
import subprocess
import sys
import time

ROOT = "/sys/fs/cgroup"
INTERVAL = 2.0


def containers():
    out = subprocess.run(["docker", "ps", "--no-trunc", "--format", "{{.ID}} {{.Names}}"],
                         capture_output=True, text=True, check=False).stdout
    return dict(line.split(" ", 1) for line in out.splitlines() if " " in line)


def usage_usec(cid):
    for directory in (f"{ROOT}/system.slice/docker-{cid}.scope", f"{ROOT}/docker/{cid}"):
        try:
            with open(f"{directory}/cpu.stat", encoding="utf-8") as handle:
                for line in handle:
                    key, _, value = line.partition(" ")
                    if key == "usage_usec":
                        return int(value)
        except OSError:
            continue
    return None


def host_busy():
    with open("/proc/stat", encoding="utf-8") as handle:
        fields = [int(x) for x in handle.readline().split()[1:]]
    idle = fields[3] + fields[4]
    return sum(fields) - idle, sum(fields)


def sample(path):
    stop = False

    def on_term(*_):
        nonlocal stop
        stop = True

    signal.signal(signal.SIGTERM, on_term)
    previous, prev_host, prev_t = {}, host_busy(), time.monotonic()
    with open(path, "w", encoding="utf-8") as out:
        out.write("t,name,cores\n")
        while not stop:
            time.sleep(INTERVAL)
            now = time.monotonic()
            span = now - prev_t
            current = {}
            for cid, name in containers().items():
                value = usage_usec(cid)
                if value is None:
                    continue
                current[cid] = (name, value)
                if cid in previous:
                    cores = (value - previous[cid][1]) / 1e6 / span
                    out.write(f"{time.time():.1f},{name},{cores:.3f}\n")
            busy, total = host_busy()
            ticks = os.sysconf("SC_CLK_TCK")
            out.write(f"{time.time():.1f},(host busy),{(busy - prev_host[0]) / ticks / span:.3f}\n")
            out.flush()
            previous, prev_host, prev_t = current, (busy, total), now


def report(path, summary):
    lines_in = []
    with open(path, encoding="utf-8") as handle:
        next(handle)
        for line in handle:
            t, name, cores = line.strip().split(",")
            lines_in.append((float(t), name, float(cores)))
    # Only the intervals where k6 ran: the window where the k6 container is present.
    k6 = [t for t, name, _ in lines_in if "k6" in name]
    start, end = (min(k6), max(k6)) if k6 else (float("-inf"), float("inf"))
    series = {}
    for t, name, cores in lines_in:
        if start <= t <= end:
            series.setdefault(name, []).append(cores)
    rows = []
    for name, values in series.items():
        ordered = sorted(values)
        p95 = ordered[min(len(ordered) - 1, int(0.95 * len(ordered)))]
        rows.append((name, sum(values) / len(values), p95, max(values), len(values)))
    rows.sort(key=lambda r: -r[1])
    lines = [f"### CPU per container ({os.cpu_count()} CPUs on the runner)", "",
             "| Container | mean (cores) | p95 (cores) | max (cores) | samples |", "| --- | --- | --- | --- | --- |"]
    lines += [f"| {n} | {m:.2f} | {p:.2f} | {x:.2f} | {c} |" for n, m, p, x, c in rows]
    text = "\n".join(lines) + "\n"
    print(text)
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(text)
    with open(path + ".json", "w", encoding="utf-8") as handle:
        json.dump(rows, handle)


if __name__ == "__main__":
    if sys.argv[1] == "sample":
        sample(sys.argv[2])
    else:
        report(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "")
