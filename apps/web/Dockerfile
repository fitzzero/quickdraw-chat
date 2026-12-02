# The quickdraw-chat web image (Next.js standalone), on the same chassis as
# apps/api/Dockerfile: turbo prune, bun to install and build, and a clean
# node:24-alpine runtime as its built-in `node` user (uid 1000).

# ============================================================================
# Base: node, bun (package.json "packageManager") and turbo (the lockfile's)
# ============================================================================
FROM node:24-alpine AS base
RUN npm install -g bun@1.3.10 turbo@2.11.13

# ============================================================================
# Pruner: @project/web's workspaces (its tests' @project/db among them),
# manifests apart with the pruned bun.lock
# ============================================================================
FROM base AS pruner
WORKDIR /app
COPY . .
RUN turbo prune @project/web --docker

# ============================================================================
# Deps: every dependency of the pruned workspaces, for the build
# ============================================================================
FROM base AS deps
WORKDIR /app
COPY --from=pruner /app/out/json/ ./
# --ignore-scripts: no husky or skill links inside an image
RUN bun install --frozen-lockfile --ignore-scripts

# ============================================================================
# Builder: the web app and the workspace packages it needs, in turbo's order
# ============================================================================
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/ ./
COPY --from=pruner /app/out/full/ ./
# The root tsconfig: the packages' extend it (turbo prune leaves it out)
COPY tsconfig.json ./

# NEXT_PUBLIC_* values are baked into the bundle at build time. The API's
# URL is required: without it the bundle would call http://localhost:4000
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_VAPID_PUBLIC_KEY=$NEXT_PUBLIC_VAPID_PUBLIC_KEY
# ── quickdraw-game:start ──
ARG NEXT_PUBLIC_DISCORD_CLIENT_ID
ARG NEXT_PUBLIC_ENABLE_BENCH
ENV NEXT_PUBLIC_DISCORD_CLIENT_ID=$NEXT_PUBLIC_DISCORD_CLIENT_ID
ENV NEXT_PUBLIC_ENABLE_BENCH=$NEXT_PUBLIC_ENABLE_BENCH
# ── quickdraw-game:end ──

RUN test -n "$NEXT_PUBLIC_API_URL" || { \
      echo "NEXT_PUBLIC_API_URL is required: --build-arg NEXT_PUBLIC_API_URL=https://api.your-domain.com" >&2; \
      exit 1; \
    }
RUN turbo run build --filter=@project/web

# ============================================================================
# Runner: node and the standalone server, nothing else
# ============================================================================
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public

USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 3000) + '/', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "apps/web/server.js"]
