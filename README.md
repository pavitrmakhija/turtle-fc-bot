# 🐢 The Turtle

A modular multi-mode Discord bot featuring **Football (DraftDex Mode — Phase 1)**, **Dyno-style Server Moderation**, and **Owner-Only Admin Tools**.

## Architecture

- `apps/bot` — TypeScript + `discord.js` v14 modular bot platform (`core`, `football`, `moderation`, `admin` modules)
- `services/match-engine` — Go HTTP microservice (`POST /simulate`, `GET /health`) simulating 11v11 duels
- `packages/database` — Prisma + PostgreSQL schema, client (`@turtle/database`), and 67-player seed catalog
- `services/card-renderer` / `apps/web` — Reserved for future visual card rendering & web companion

## Implemented Commands

### ⚽ Football Mode (Phase 1)
- **Chat Spawns**: Active text channels spawn mystery players every 14 messages (3m cooldown); click **Catch Player!** to guess and claim.
- `/daily` — Open a 3-player pack (24h reset)
- `/weekly` — Open a 5-player pack with 1 guaranteed Gold+ (7d reset)
- `/inventory [user] [rarity] [position]` — Browse collected players
- `/player <name>` — Inspect any footballer's full stats
- `/trade @user` — FootDex-style interactive multi-card trade with dual confirmation
- `/draft` — Build/equip your 11-player Draft Squad (`4-3-3`, `4-4-2`, `3-5-2`, `4-2-3-1` + Auto-Fill Best XI)
- `/duel @opponent` — Challenge another user's equipped 11-player squad in the Go match engine

### 🛡️ Basic Moderation (Dyno-Style)
- `/kick`, `/ban`, `/unban`, `/timeout`, `/untimeout`, `/nick`, `/purge`, `/warn`, `/warnings`, `/clearwarns`, `/modlog`
- Includes Discord permission flags, role hierarchy checks, and PostgreSQL audit case logging (`ModerationCase` + `Warning`).

### 👑 Owner Admin (`OWNER_ID` locked)
- `/admin give <user> <player>` — Grant any player directly
- `/admin reset-cooldown <user> <daily|weekly|all>` — Reset pack timers
- `/admin spawn` — Force a mystery spawn in the current channel
- `/admin stats` — Inspect bot & database totals

## Local Setup

1. Copy `.env.example` to `.env` and fill in your Discord bot token, Client ID, `OWNER_ID`, and `DATABASE_URL` (PostgreSQL).
2. Push schema and seed players:
   ```bash
   cd packages/database
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```
3. Start the Go match engine:
   ```bash
   cd services/match-engine
   go run .
   ```
4. Deploy slash commands & start the bot:
   ```bash
   cd apps/bot
   npm run deploy
   npm run dev
   ```

For provider selection in voice, mount your authorized audio catalog on the bot host and set MUSIC_CATALOG_PATH to its JSON index. Each row identifies a recording by provider, title, and absolute mounted file path, for example [{"provider":"Deezer","title":"My original track","file":"/catalog/my-track.ogg"}]. Provider labels identify catalog entries. A listener types t!play followed by a title and chooses a matching recording. The bot plays the mounted file.
