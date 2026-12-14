import type { Position, PrismaClient } from "@turtle/database";
import { Router, type Request, type Response } from "express";

const VALID_POSITIONS = new Set<Position>(["GK", "DEF", "MID", "FWD"]);

/** Clamps a numeric attribute into [min, max] if valid. */
export function clampStat(val: unknown, min = 1, max = 99): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.round(val)));
}

/** Normalizes comma-separated strings or string arrays cleanly. */
export function normalizeStringList(val: unknown): string[] | undefined {
  if (Array.isArray(val)) {
    return val.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof val === "string") {
    return val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

/** Sanitizes incoming player edit fields before writing to PostgreSQL. */
export function buildPlayerUpdatePayload(body: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  const strFields = ["name", "shortName", "club", "nation", "exactPos", "playStyle", "trait"] as const;
  for (const key of strFields) {
    if (typeof body[key] === "string" && body[key].trim()) {
      data[key] = body[key].trim();
    }
  }
  if (typeof body.position === "string" && VALID_POSITIONS.has(body.position as Position)) {
    data.position = body.position;
  }
  for (const numKey of ["overall", "pac", "sho", "pas", "dri", "def", "phy"] as const) {
    const clamped = clampStat(body[numKey], 1, 99);
    if (clamped !== undefined) data[numKey] = clamped;
  }
  const alts = normalizeStringList(body.altPositions);
  if (alts !== undefined) data.altPositions = alts;
  const aliases = normalizeStringList(body.aliases);
  if (aliases !== undefined) data.aliases = aliases;
  return data;
}

/** Escapes one CSV field cleanly per RFC 4180. */
function csvCell(value: unknown): string {
  const s = String(value ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Creates the /api Express router backed by Prisma. */
export function createApiRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get("/overview", async (_req: Request, res: Response) => {
    const [playerCount, managerCount, userCount, duelCount, clubCount, users, clubs] =
      await Promise.all([
        prisma.player.count(),
        prisma.manager.count(),
        prisma.user.count(),
        prisma.duelMatch.count(),
        prisma.proClub.count(),
        prisma.user.findMany({
          orderBy: [{ coins: "desc" }, { wins: "desc" }],
          take: 25,
          select: {
            id: true,
            username: true,
            coins: true,
            wins: true,
            losses: true,
            draws: true,
            tacticsRating: true,
            dailyClaimedAt: true,
            weeklyClaimedAt: true,
          },
        }),
        prisma.proClub.findMany({
          orderBy: [{ division: "asc" }, { points: "desc" }, { goalsFor: "desc" }],
          take: 20,
          include: { _count: { select: { members: true } } },
        }),
      ]);

    res.json({
      counts: { playerCount, managerCount, userCount, duelCount, clubCount },
      users,
      clubs,
    });
  });

  router.get("/players", async (_req: Request, res: Response) => {
    const players = await prisma.player.findMany({ orderBy: [{ overall: "desc" }, { id: "asc" }] });
    res.json({ players });
  });

  router.patch("/players/:id", async (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid player ID" });
      return;
    }
    const data = buildPlayerUpdatePayload((req.body ?? {}) as Record<string, unknown>);
    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: "No valid fields to update" });
      return;
    }
    const updated = await prisma.player.update({ where: { id }, data });
    res.json({ player: updated });
  });

  router.post("/players", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const exactPos = typeof body.exactPos === "string" ? body.exactPos.trim().toUpperCase() : "ST";
    const position = (
      typeof body.position === "string" && VALID_POSITIONS.has(body.position as Position)
        ? body.position
        : "FWD"
    ) as Position;

    if (!name) {
      res.status(400).json({ error: "Player name is required" });
      return;
    }

    const maxRow = await prisma.player.aggregate({ _max: { id: true } });
    const nextId = (maxRow._max.id ?? 500) + 1;
    const baseSlug = name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const created = await prisma.player.create({
      data: {
        id: nextId,
        slug: `${baseSlug}-${nextId}`,
        name,
        shortName: typeof body.shortName === "string" && body.shortName.trim() ? body.shortName.trim() : name,
        aliases: normalizeStringList(body.aliases) ?? [name.toLowerCase()],
        rarity: "GOLD",
        playStyle: typeof body.playStyle === "string" && body.playStyle.trim() ? body.playStyle.trim() : "Quick Step",
        trait: typeof body.trait === "string" && body.trait.trim() ? body.trait.trim() : "Flair",
        position,
        exactPos,
        altPositions: normalizeStringList(body.altPositions) ?? [],
        club: typeof body.club === "string" && body.club.trim() ? body.club.trim() : "Free Agent",
        nation: typeof body.nation === "string" && body.nation.trim() ? body.nation.trim() : "International",
        overall: clampStat(body.overall) ?? 80,
        pac: clampStat(body.pac) ?? 80,
        sho: clampStat(body.sho) ?? 80,
        pas: clampStat(body.pas) ?? 80,
        dri: clampStat(body.dri) ?? 80,
        def: clampStat(body.def) ?? 65,
        phy: clampStat(body.phy) ?? 75,
      },
    });
    res.status(201).json({ player: created });
  });

  router.get("/managers", async (_req: Request, res: Response) => {
    const managers = await prisma.manager.findMany({ orderBy: [{ overall: "desc" }, { id: "asc" }] });
    res.json({ managers });
  });

  router.patch("/managers/:id", async (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid manager ID" });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    for (const k of ["name", "shortName", "club", "nation", "preferredFormation", "mentality", "tacticName"] as const) {
      if (typeof body[k] === "string" && body[k].trim()) data[k] = body[k].trim();
    }
    const chem = clampStat(body.chemistryBoost, 0, 25);
    if (chem !== undefined) data.chemistryBoost = chem;
    const ovr = clampStat(body.overall, 1, 99);
    if (ovr !== undefined) data.overall = ovr;

    const updated = await prisma.manager.update({ where: { id }, data });
    res.json({ manager: updated });
  });

  router.post("/users/:id/coins", async (req: Request, res: Response) => {
    const userId = String(req.params.id);
    const delta = clampStat((req.body as { delta?: number })?.delta, -1000000, 1000000);
    if (delta === undefined || delta === 0) {
      res.status(400).json({ error: "Non-zero integer delta is required" });
      return;
    }
    const user = await prisma.user.update({
      where: { id: userId },
      data: { coins: { increment: delta } },
    });
    res.json({ user });
  });

  router.post("/users/:id/reset-cooldowns", async (req: Request, res: Response) => {
    const userId = String(req.params.id);
    const user = await prisma.user.update({
      where: { id: userId },
      data: { dailyClaimedAt: null, weeklyClaimedAt: null },
    });
    res.json({ user });
  });

  router.get("/export/players.csv", async (_req: Request, res: Response) => {
    const players = await prisma.player.findMany({ orderBy: { id: "asc" } });
    const header = [
      "id", "slug", "name", "shortName", "club", "nation", "position", "exactPos",
      "altPositions", "overall", "pac", "sho", "pas", "dri", "def", "phy", "playStyle", "trait", "aliases",
    ].join(",");
    const rows = players.map((p) =>
      [
        p.id, p.slug, p.name, p.shortName, p.club, p.nation, p.position, p.exactPos,
        p.altPositions.join("; "), p.overall, p.pac, p.sho, p.pas, p.dri, p.def, p.phy,
        p.playStyle, p.trait, p.aliases.join("; "),
      ]
        .map(csvCell)
        .join(","),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="turtle-fc-players.csv"');
    res.send([header, ...rows].join("\n"));
  });

  return router;
}
