// MAIR-1483: an agent who uses any page of the application is online for their contacts.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messageClient } from "@/modules/messages/clients/messageClient";
import { HIDDEN_TAKEOVER_MS, usePresenceSocket } from "./use-presence-socket";

const sockets: FakeSocket[] = [];
class FakeSocket {
  onopen: unknown = null;
  onmessage: unknown = null;
  onerror: unknown = null;
  onclose: ((event: { code: number }) => void) | null = null;
  closed = false;
  constructor(public url: string) { sockets.push(this); }
  close(code = 1000) { this.closed = true; this.onclose?.({ code }); }
}

const setVisibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
};
const openSockets = () => sockets.filter((socket) => !socket.closed);

describe("usePresenceSocket", () => {
  beforeEach(() => { sockets.length = 0; vi.stubGlobal("WebSocket", FakeSocket); });
  afterEach(() => { setVisibility("visible"); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("opens the socket on any other page, and closes it when the frame goes away", () => {
    const { unmount } = renderHook(() => usePresenceSocket(true, "/projets"));
    expect(openSockets()).toHaveLength(1);
    expect(openSockets()[0].url).toMatch(/\/ws$/);
    unmount();
    expect(openSockets()).toHaveLength(0);
  });

  it("keeps one socket from a page to the next, and leaves the visible messaging page to its own", () => {
    const { rerender } = renderHook(({ path }) => usePresenceSocket(true, path), { initialProps: { path: "/" } });
    rerender({ path: "/calendrier" });
    expect(sockets).toHaveLength(1);
    rerender({ path: "/messagerie" });
    expect(openSockets()).toHaveLength(0);
  });

  it("takes over on the messaging page once the tab has stayed hidden", () => {
    vi.useFakeTimers();
    renderHook(() => usePresenceSocket(true, "/messagerie"));
    expect(openSockets()).toHaveLength(0);
    setVisibility("hidden");
    act(() => { vi.advanceTimersByTime(HIDDEN_TAKEOVER_MS - 1); });
    expect(openSockets()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(openSockets()).toHaveLength(1);
    setVisibility("visible");
    expect(openSockets()).toHaveLength(0);
  });

  it("renews the session when it ends, then reconnects", async () => {
    vi.useFakeTimers();
    const read = vi.spyOn(messageClient, "getCurrentUser").mockResolvedValue({} as never);
    renderHook(() => usePresenceSocket(true, "/projets"));
    await act(async () => { sockets[0].close(4001); await vi.advanceTimersByTimeAsync(2_000); });
    expect(read).toHaveBeenCalledTimes(1);
    expect(openSockets()).toHaveLength(1);
  });

  it("opens nothing without a session, and does not reconnect once evicted", async () => {
    renderHook(() => usePresenceSocket(false, "/projets"));
    expect(sockets).toHaveLength(0);
    const { rerender } = renderHook(({ path }) => usePresenceSocket(true, path), { initialProps: { path: "/projets" } });
    await act(async () => { sockets[0].close(4008); await Promise.resolve(); });
    expect(sockets).toHaveLength(1);
    // Leaving and coming back to a page that wants the socket does not evict another connection again.
    rerender({ path: "/messagerie" });
    rerender({ path: "/calendrier" });
    expect(sockets).toHaveLength(1);
  });
});
