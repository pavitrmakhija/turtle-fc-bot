FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  ffmpeg fontconfig \
  fonts-dejavu-core \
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

# 2. Build @turtle/card-renderer
COPY services/card-renderer/package*.json ./services/card-renderer/
RUN cd services/card-renderer && npm install
COPY services/card-renderer/tsconfig.json ./services/card-renderer/tsconfig.json
COPY services/card-renderer/src ./services/card-renderer/src
RUN cd services/card-renderer && npm run build

# 3. Build @turtle/bot
COPY apps/bot/package*.json ./apps/bot/
RUN cd apps/bot && npm install
COPY apps/bot/tsconfig.json ./apps/bot/tsconfig.json
COPY apps/bot/src ./apps/bot/src
RUN cd apps/bot && npm run build

COPY apps/bot/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && chmod +x /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

