# 🐢 The Turtle — Technical Spec & Expansion Roadmap

## 1. Phase 1 Finalized Formulas & Mechanics (Implemented)

### Player Acquisition Odds
- **Chat Spawns** (every 14 messages, 180s channel cooldown, 300s claim window):
  - `BRONZE`: 48% | `SILVER`: 32% | `GOLD`: 16% | `SPECIAL`: 3.5% | `ICON`: 0.5%
- **`/daily` (3 cards, 24h cooldown)**:
  - `BRONZE`: 40% | `SILVER`: 36% | `GOLD`: 19% | `SPECIAL`: 4.2% | `ICON`: 0.8%
- **`/weekly` (5 cards, 7d cooldown)**:
  - Slot 1 (Guaranteed Gold+): `GOLD`: 78% | `SPECIAL`: 18% | `ICON`: 4%
  - Slots 2–5: `BRONZE`: 15% | `SILVER`: 35% | `GOLD`: 38% | `SPECIAL`: 10% | `ICON`: 2%

### Go Match Engine (`services/match-engine`)
- **Position Fit Multiplier**:
  - Natural role (`GK→GK`, `DEF→DEF`, `MID→MID`, `FWD→FWD`): `1.00`
  - Adjacent outfield (`DEF↔MID`, `MID↔FWD`): `0.91`
  - Distant outfield (`DEF↔FWD`): `0.80`
  - Outfield in `GK` or `GK` outfield: `0.62`
- **Chemistry (`0–100`)**:
  - Base `fit * 92` averaged across 11 slots + up to `+8` from shared club (`+1.5` per extra teammate) and shared nation (`+1.2` per extra compatriot).
  - Scales line ratings via `0.94 + (chemistry / 100) * 0.08`.
- **Line Ratings**:
  - `FWD`: `0.38*SHO + 0.27*PAC + 0.23*DRI + 0.12*PAS`
  - `MID`: `0.34*PAS + 0.26*DRI + 0.16*SHO + 0.14*DEF + 0.10*PHY`
  - `DEF`: `0.44*DEF + 0.28*PHY + 0.16*PAC + 0.12*PAS`
  - `GK`: `0.45*OVR + 0.30*DEF + 0.25*PHY`
- **Match Simulation**: 12 tactical phases (~7.5 min each), possession derived from Midfield ratio clamped `[32%, 68%]`, per-chance xG clamped `[0.05, 0.58]`, weighted scorer/assister/GK save resolution, and MOTM scoring.

---

## 2. Phase 2 & Phase 3 Ideation (Next Modes & Progression)

Because `apps/bot` uses a `ModuleRegistry` (`src/core/module-registry.ts`), each major feature plugs in cleanly as an independent mode:

### Phase 2 — Economy, Visual Cards & Competitive Loops
1. **Visual Card & Pitch Renderer (`services/card-renderer`)**:
   - Activate `satori` + `@resvg/resvg-js` to render FUT-style player cards and 11-player pitch graphics for `/player`, `/draft`, and `/duel`.
2. **Duplicate Quicksell & Coins Economy (`User.coins` already in schema)**:
   - `/quicksell` duplicate cards for Coins (scaled by rarity) + `/shop` rotating promo packs (83+ Pack, Nation Pack, Icon Lottery).
   - **Squad Building Challenges (SBCs)**: Submit 11 bronze/silver cards matching a club/nation/rating requirement to unlock untradeable `SPECIAL` or `ICON` cards — solving duplicate bloat cleanly.
3. **Ranked Seasons & Elo (`/ranked`)**:
   - Matchmaking queue + seasonal ELO divisions (Bronze → Elite) with end-of-season pack rewards and `/leaderboard`.
4. **Dyno Moderation Phase 2**:
   - Auto-mod toggles (anti-spam / invite link filter), `/slowmode`, `/lock`, `/unlock`, and `/role` self-assign panels.

### Phase 3 — New Bot Modes & Live Companion (`apps/web`)
1. **Bot Mode System (`/mode` per guild)**:
   - Let server admins toggle which Turtle modes are active (`football`, `moderation`, plus future modes like **Trivia / Guess the Club**, **Server Economy / Minigames**, or **League Pick'em**).
2. **Server Leagues & Knockout Tournaments (`/league`, `/tournament`)**:
   - 8-team / 16-team server brackets simulated automatically by the Go match engine with round-by-round embeds.
3. **Transfer Market & Auctions (`/market`)**:
   - List cards for Coins with 24h buy-now or bidding wars.
4. **Web Companion (`apps/web` — Next.js)**:
   - Discord OAuth club viewer, drag-and-drop 11-player squad builder, and live server leaderboard.
