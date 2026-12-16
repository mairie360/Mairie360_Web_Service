# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# MAIR-436 / #82: align the exact Node release with CI and development.
ARG NODE_VERSION=24.22.1
FROM node:${NODE_VERSION}-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor/ ./vendor/
# The credential and tracked npm policy exist only during install.
RUN --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN,required=true \
    --mount=type=bind,source=.npmrc,target=/app/.npmrc \
    npm ci

FROM dependencies AS builder
COPY . .
RUN npm run build

# The standalone app needs Node and curl, not global package managers.
FROM node:${NODE_VERSION}-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS runtime-base
WORKDIR /app

# Sécurité & Healthcheck
# Refresh the vulnerable base packages through signed Debian repositories (apt: CVE-2026-109518, libpam: CVE-2025-6020, libzstd1: CVE-2026-124851, zlib1g: CVE-2026-85091, util-linux: CVE-2026-53613, glibc: CVE-2026-136270, login/passwd: CVE-2026-150246).
RUN apt-get -o Acquire::Retries=0 update && apt-get -o Acquire::Retries=0 install -y --no-install-recommends curl libpcre2-8-0 perl-base apt \
       libpam0g libpam-modules libpam-modules-bin libpam-runtime libzstd1 zlib1g \
       bsdutils libblkid1 libmount1 libsmartcols1 libuuid1 mount util-linux util-linux-extra libc6 libc-bin login passwd \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpcre2-8-0)" ge '10.42-1+deb12u2' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' perl-base)" ge '5.36.0-7+deb12u4' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' apt)" ge '2.6.2' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpam-modules)" ge '1.5.2-6+deb12u3' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libzstd1)" ge '1.5.4+dfsg2-5+deb12u1' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' zlib1g)" ge '1:1.2.13.dfsg-1+deb12u1' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libmount1)" ge '2.38.1-5+deb12u4' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libc6)" ge '2.36-9+deb12u15' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' login)" ge '1:4.13.1+dfsg1-0+deb12u1' \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' passwd)" ge '1:4.13.1+dfsg1-0+deb12u1' \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v1.22.22 \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    && groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 nextjs

FROM runtime-base AS runner
# On copie le dossier standalone qui contient déjà son propre node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# Node server around Next: it relays the messaging WebSocket /ws, which a route handler cannot upgrade.
# The standalone trace does not include it, so it comes with its only dependency (ws) and the contract it reads.
COPY --from=builder --chown=nextjs:nodejs /app/server.cjs ./server.cjs
COPY --from=builder --chown=nextjs:nodejs /app/server ./server
COPY --from=builder --chown=nextjs:nodejs /app/contracts/contract-paths.json ./contracts/contract-paths.json
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/ws ./node_modules/ws

USER nextjs
ENV NODE_ENV=production
ENV HOSTNAME="0.0.0.0"
ENV PORT=5000
# The front runs under 256 MiB (pod limit, k6 memory gate). Node does not size the V8 heap from that limit:
# on the CI runner the young generation alone grows to 128 MiB under the dashboard reads and the container is
# OOM-killed within 30 s. Explicit heap sizes keep the heap near 80 MiB in use, and two glibc malloc arenas
# stop the fragmented per-thread arenas from growing the rest; together the RSS stays flat near 230 MiB.
# NODE_OPTIONS can be overridden by the deployment.
ENV NODE_OPTIONS="--max-old-space-size=128 --max-semi-space-size=4"
ENV MALLOC_ARENA_MAX=2

CMD ["node", "server.cjs"]
