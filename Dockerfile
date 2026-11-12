FROM node:22-alpine@sha256:ce8d97f7cfc7c5386421eb932df20a29df99b1a7f469f6157d5c9956702ffadc AS patched-base
# Refresh supported Alpine security packages in every final stage;
# a locally cached Node tag must not retain known patched SSL vulnerabilities.
RUN apk upgrade --no-cache musl musl-utils libcrypto3 libssl3 zlib

FROM patched-base AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev --no-fund --no-audit

FROM dependencies AS builder
COPY . .
ENV BASE_PATH=/rosharan-palanaeum
RUN npm run build && node scripts/build-import-worker.mjs

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev --no-fund --no-audit

FROM patched-base AS node-runtime
# Final containers execute Node directly. Package managers (and their bundled
# dependency trees) are unnecessary here; builders retain npm above.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    /usr/local/bin/corepack /usr/local/lib/node_modules/corepack

# Explicit one-shot deployment tooling; absent from the application image.
FROM node-runtime AS migration
WORKDIR /app
RUN apk add --no-cache postgresql16-client
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node scripts/deployment-*.mjs ./scripts/
ENV NODE_ENV=production
USER node
CMD ["node", "scripts/deployment-migrate.mjs"]

FROM node-runtime AS runtime
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node scripts/deployment-config.mjs scripts/deployment-start.mjs scripts/deployment-db-role.mjs scripts/deployment-healthcheck.mjs ./scripts/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 BASE_PATH=/rosharan-palanaeum
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 CMD ["node", "scripts/deployment-healthcheck.mjs"]
CMD ["node", "scripts/deployment-start.mjs"]
