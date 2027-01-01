# The API's image. This Dockerfile and the web app's share one
# chassis: turbo prune carves out the app's workspaces with a pruned
# lockfile, bun installs and builds them, and the runtime stage is a clean
# node:24-alpine (no bun, no build tools) running as its built-in `node`
# user (uid 1000).

# ============================================================================
# Base: node, bun (package.json "packageManager") and turbo (the lockfile's)
# ============================================================================
FROM node:24-alpine AS base
RUN npm install -g bun@1.3.10 turbo@2.11.13

# ============================================================================
# Pruner: @project/api's workspaces, their manifests apart (out/json, with
# the pruned bun.lock) so the install layer caches until a manifest moves.
# bun takes the workspace members from the globs, so an install with members
# missing fails --frozen-lockfile against the full lockfile; the pruned one
# matches.
# ============================================================================
FROM base AS pruner
WORKDIR /app
COPY . .
RUN turbo prune @project/api --docker

# ============================================================================
# Deps: every dependency of the pruned workspaces, for the build
# ============================================================================
FROM base AS deps
WORKDIR /app
COPY --from=pruner /app/out/json/ ./
# --ignore-scripts: no husky or skill links inside an image
RUN bun install --frozen-lockfile --ignore-scripts

# ============================================================================
# Builder: the API and the workspace packages it needs, in turbo's order
# (@project/db's build runs db:generate first)
# ============================================================================
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/ ./
COPY --from=pruner /app/out/full/ ./
# The root tsconfig: the packages' extend it (turbo prune leaves it out)
COPY tsconfig.json ./
RUN turbo run build --filter=@project/api

# ============================================================================
# Production dependencies: the runtime's node_modules, without dev tools
# ============================================================================
FROM base AS prod-deps
WORKDIR /app
COPY --from=pruner /app/out/json/ ./
RUN bun install --production --frozen-lockfile --ignore-scripts

# ============================================================================
# Runner: node and the built API, nothing else
# ============================================================================
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# The deploy's commit (deploy.yml passes the sha), answered by GET /api
ARG BUILD_VERSION=0.0.1
ENV BUILD_VERSION=$BUILD_VERSION

COPY --from=prod-deps --chown=node:node /app/ ./
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=builder --chown=node:node /app/packages/db/prisma ./packages/db/prisma
COPY --from=builder --chown=node:node /app/packages/shared/dist ./packages/shared/dist

USER node

# The API listens on BACKEND_PORT, else PORT, and Cloud Run sets its own PORT (8080)
ENV PORT=4000
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "const port = process.env.BACKEND_PORT || process.env.PORT; require('http').get('http://localhost:' + port + '/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "apps/api/dist/index.js"]
