#!/usr/bin/env bash
# Deploys Artifacts to the DigitalOcean droplet that serves tryartifacts.com: sends the working tree,
# builds the image there from the Dockerfile, then swaps the running container for the new one.
#
#   ./deploy.sh
#
# On the droplet: Caddy serves HTTPS for tryartifacts.com (www redirects) and passes everything to the
# container on localhost:8080. The data (database, files, session secret) is /srv/artifacts/data and
# the secrets are /opt/artifacts/artifacts.env; a deploy touches neither. The old container keeps
# serving while the new image builds, so the site is down only for the swap.
set -euo pipefail

HOST=root@159.65.173.134
SSH=(ssh -o BatchMode=yes -o ServerAliveInterval=30)
cd "$(dirname "$0")"

echo "== dates =="
# Each file's last commit date, for the sitemap's <lastmod> (web/scripts/lastmod.mjs): the image is
# built without .git, so the dates travel as web/.lastmod.json.
node web/scripts/lastmod.mjs

echo "== send =="
# What the image does not need, as in .dockerignore (the engines' Rust sources and builds, the test
# agents, local data and keys).
rsync -az --delete \
  --exclude node_modules --exclude /web/dist --exclude /word --exclude /deck --exclude /grid --exclude /crafts \
  --exclude /artifact-agent --exclude /design-agent --exclude /server/data --exclude .git \
  --exclude '.env*' --exclude .DS_Store --exclude '*.log' --exclude target --exclude .tools \
  -e "${SSH[*]}" ./ "$HOST:/opt/artifacts/app/"

echo "== build and swap (droplet) =="
"${SSH[@]}" "$HOST" bash -s <<'REMOTE'
set -euo pipefail
cd /opt/artifacts/app
# The classic builder: Ubuntu's docker.io has no buildx.
DOCKER_BUILDKIT=0 docker build -q -t artifacts:latest . >/dev/null
# docker stop sends SIGTERM and waits, so the app saves open documents, sheets and decks on the way out.
docker stop -t 20 artifacts >/dev/null 2>&1 || true
docker rm artifacts >/dev/null 2>&1 || true
docker run -d --name artifacts --restart unless-stopped \
  --env-file /opt/artifacts/artifacts.env -p 127.0.0.1:8080:8080 --shm-size=1g \
  -v /srv/artifacts/data:/app/server/data artifacts:latest >/dev/null
for i in $(seq 1 90); do curl -fsS -m 2 http://127.0.0.1:8080/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS -m 5 http://127.0.0.1:8080/health >/dev/null || { docker logs --tail 30 artifacts; exit 1; }
# Each build leaves the previous image behind; a few of them fill the disk.
docker image prune -f >/dev/null
REMOTE

curl -fsS -m 15 https://tryartifacts.com/health >/dev/null && echo "live: https://tryartifacts.com"
