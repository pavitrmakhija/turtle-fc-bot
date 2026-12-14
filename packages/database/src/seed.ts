import "dotenv/config";
import { createPrismaClient, SEED_MANAGERS, SEED_PLAYERS } from "./index.js";

async function main() {
  const { prisma, pool } = createPrismaClient();
  try {
    const forceOverwrite = process.env["SEED_FORCE_OVERWRITE"] === "true";

    if (forceOverwrite) {
      const validPlayerIds = SEED_PLAYERS.map((p) => p.id);
      for (const player of SEED_PLAYERS) {
        await prisma.player.upsert({
          where: { id: player.id },
          update: {
            slug: player.slug,
            name: player.name,
            shortName: player.shortName,
            aliases: player.aliases,
            rarity: player.rarity,
            playStyle: player.playStyle,
            trait: player.trait,
            position: player.position,
            exactPos: player.exactPos,
            altPositions: player.altPositions,
            club: player.club,
            nation: player.nation,
            overall: player.overall,
            pac: player.pac,
            sho: player.sho,
            pas: player.pas,
            dri: player.dri,
            def: player.def,
            phy: player.phy,
          },
          create: player,
        });
      }
      await prisma.player.deleteMany({ where: { id: { notIn: validPlayerIds } } });

      const validMgrIds = SEED_MANAGERS.map((m) => m.id);
      for (const mgr of SEED_MANAGERS) {
        await prisma.manager.upsert({
          where: { id: mgr.id },
          update: {
            slug: mgr.slug,
            name: mgr.name,
            shortName: mgr.shortName,
            club: mgr.club,
            nation: mgr.nation,
            rarity: mgr.rarity,
            preferredFormation: mgr.preferredFormation,
            mentality: mgr.mentality,
            tacticName: mgr.tacticName,
            chemistryBoost: mgr.chemistryBoost,
            overall: mgr.overall,
          },
          create: mgr,
        });
      }
      await prisma.manager.deleteMany({ where: { id: { notIn: validMgrIds } } });
    } else {
      // Preserve live edits made through the Turtle FC Dashboard by inserting only new IDs.
      await prisma.player.createMany({ data: SEED_PLAYERS, skipDuplicates: true });
      await prisma.manager.createMany({ data: SEED_MANAGERS, skipDuplicates: true });
    }

    const [playerCount, managerCount] = await Promise.all([
      prisma.player.count(),
      prisma.manager.count(),
    ]);
    console.log(`Catalog ready: ${playerCount} players and ${managerCount} managers.`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to seed database:", err);
  process.exit(1);
});
