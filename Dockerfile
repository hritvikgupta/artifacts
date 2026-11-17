# Artifacts, in one container: the API (with MCP, the collaboration socket and the built-in agent)
# serving the built web app on one port.
#
# The document, deck and sheet engines are WebAssembly built already (server/vendor and
# web/src/vendor), so their Rust sources (word/, deck/, grid/) are not needed here. better-sqlite3
# is native and compiles on install; Chromium draws the pictures agents check their work with.
# ecCodes (ECMWF's GRIB tools) reads the weather maps' forecast grids, which ECMWF compresses in a
# way only ecCodes reads. Node 24.22.3 or newer: the Agent's harness packages (AgentRun's) refuse an older one.

FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 build-essential ca-certificates libeccodes-tools \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# The workspaces' package files first, so installing is cached until a dependency changes.
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci

# Chromium and the system libraries it needs, at the version playwright-core expects.
RUN npx playwright-core install --with-deps chromium

COPY . .
RUN npm run build -w web

# server/data is the Fly volume: the database, uploaded files, rendered cards and the session secret.
RUN mkdir -p /app/server/data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["npm", "start", "-w", "server"]
