FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS dependencies
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/finance/package.json packages/finance/
COPY packages/database/package.json packages/database/
COPY packages/ai/package.json packages/ai/
RUN --mount=type=secret,id=ca \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi && \
    npm install -g "$(node -p 'require("./package.json").packageManager')" --no-audit --no-fund && \
    pnpm install --frozen-lockfile --ignore-scripts

FROM dependencies AS build
COPY . .
RUN pnpm db:generate && pnpm --filter @finlad/web build

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
COPY --from=build --chown=node:node /app/ /app/
ENV NODE_ENV=production FINLAD_WEB_DIST=/app/apps/web/dist
USER node
EXPOSE 3100
CMD ["sh", "-ec", "cd /app/packages/database && node scripts/migrate.mjs && cd /app/apps/api && exec node --import tsx src/main.ts"]
