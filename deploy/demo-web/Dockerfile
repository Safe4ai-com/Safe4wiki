# syntax=docker/dockerfile:1.7
# Hosted partner-demo container for Safe4wiki (connected to Safe4AI Inference Core).
# Never expose port 4317 directly; front it with Caddy TLS on a dedicated subdomain.

FROM node:22-bookworm-slim AS builder

WORKDIR /src
COPY package.json package-lock.json ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 10001 -s /bin/bash demo

WORKDIR /opt/safe4wiki
COPY --from=builder /src/package.json ./
COPY --from=builder /src/dist ./dist
COPY --from=builder /src/server ./server
COPY --from=builder /src/public/brand ./public/brand
COPY --from=builder /src/node_modules/marked ./node_modules/marked
COPY deploy/demo-web/entrypoint.sh /usr/local/bin/safe4wiki-demo-entrypoint

RUN mkdir -p /var/lib/safe4wiki \
    && chmod 755 /usr/local/bin/safe4wiki-demo-entrypoint \
    && chown -R demo:demo /opt/safe4wiki /var/lib/safe4wiki

USER demo
ENV NODE_ENV=production \
    PORT=4317 \
    REPOWIKI_HOME=/var/lib/safe4wiki \
    REPOWIKI_NO_OPEN=1 \
    SAFE4WIKI_DEMO_HOSTED=1 \
    SAFE4WIKI_DEMO_CORE_URL=http://core:8000/v1

EXPOSE 4317

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:4317/api/health >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/safe4wiki-demo-entrypoint"]
