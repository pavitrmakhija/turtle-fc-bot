FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 1. Build @turtle/database
COPY packages/database/package*.json ./packages/database/
RUN cd packages/database && npm install
COPY packages/database/prisma ./packages/database/prisma
COPY packages/database/prisma.config.ts ./packages/database/prisma.config.ts
COPY packages/database/tsconfig.json ./packages/database/tsconfig.json
COPY packages/database/src ./packages/database/src
RUN cd packages/database && npx prisma generate && npm run build

# 2. Build @turtle/web (React UI + Express API)
COPY apps/web/package*.json ./apps/web/
RUN cd apps/web && npm install
COPY apps/web/tsconfig.json apps/web/tsconfig.server.json apps/web/vite.config.ts apps/web/index.html ./apps/web/
COPY apps/web/src ./apps/web/src
RUN cd apps/web && npm run build

ENV WEB_PORT=3000
EXPOSE 3000

WORKDIR /app/apps/web
CMD ["node", "dist/server/index.js"]
