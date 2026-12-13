#!/bin/sh
set -e

echo "[docker-entrypoint] Syncing Prisma schema..."
cd /app/packages/database
npx prisma db push

echo "[docker-entrypoint] Seeding catalog (idempotent)..."
npm run db:seed

if [ "${DEPLOY_COMMANDS_ON_START:-true}" = "true" ]; then
  echo "[docker-entrypoint] Deploying slash commands..."
  cd /app/apps/bot
  npm run deploy
fi

echo "[docker-entrypoint] Starting The Turtle bot..."
cd /app/apps/bot
exec node dist/index.js
