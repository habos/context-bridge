# One Dockerfile, two images:
#   docker build --target web -t context-bridge-web .
#   docker build --target mcp -t context-bridge-mcp .
# Both run on plain Node.js on any container host; config comes from environment variables.

FROM node:25-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370 AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/mcp/package.json apps/mcp/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/mail/package.json packages/mail/
COPY packages/testing/package.json packages/testing/
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @context-bridge/web build && pnpm --filter @context-bridge/mcp build
RUN pnpm --filter @context-bridge/mcp deploy --prod --legacy /out/mcp

FROM node:25-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370 AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

FROM node:25-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370 AS mcp
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build /out/mcp ./
COPY --from=build /repo/apps/mcp/dist ./dist
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]

# Runs database migrations as an explicit step: docker run --rm -e DATABASE_URL=... <image> 
FROM build AS migrate
CMD ["pnpm", "db:migrate"]
