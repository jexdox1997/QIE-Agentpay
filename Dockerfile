FROM node:24-bookworm-slim AS api
WORKDIR /build/apps/api
COPY apps/api/package*.json ./
RUN npm ci
COPY apps/api/tsconfig*.json ./
COPY apps/api/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS bot
WORKDIR /build/apps/bot
COPY apps/bot/package*.json ./
RUN npm ci
COPY apps/bot/tsconfig*.json ./
COPY apps/bot/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS web
WORKDIR /build/apps/web
COPY --from=api /build/apps/api/src /build/apps/api/src
COPY --from=api /build/apps/api/node_modules /build/apps/api/node_modules
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web/ ./
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api /build/apps/api/dist ./apps/api/dist
COPY --from=api /build/apps/api/node_modules ./apps/api/node_modules
COPY --from=api /build/apps/api/package.json ./apps/api/package.json
COPY --from=bot /build/apps/bot/dist ./apps/bot/dist
COPY --from=bot /build/apps/bot/node_modules ./apps/bot/node_modules
COPY --from=bot /build/apps/bot/package.json ./apps/bot/package.json
COPY --from=web /build/apps/web/dist ./apps/web/dist
COPY apps/contracts/deployments/mainnet.json ./apps/contracts/deployments/mainnet.json
COPY deploy/railway ./deploy/railway
STOPSIGNAL SIGTERM
CMD ["node", "--max-old-space-size=32", "deploy/railway/start.mjs"]
