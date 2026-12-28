/**
 * Provides the authoritative Football Club Universe PlayerTemplate catalog
 * backed by Season 01 (223 templates / 203 distinct footballers), plus OVR/stat
 * progression helpers.
 */

import { clamp } from "./rng.js";
import { getSeason01Catalog } from "./season01-catalog.js";
import type { EffectiveStats, PlayerTemplateData } from "./types.js";

/** Returns the validated Season 01 player template catalog (223 cards, 203 distinct footballers). */
export function getTemplateCatalog(): PlayerTemplateData[] {
  return getSeason01Catalog();
}

/** Looks up a single player template by ID. */
export function getTemplateById(id: string): PlayerTemplateData | undefined {
  return getTemplateCatalog().find((t) => t.id === id);
}

/** Maps a specific exact position (ST, CB, CAM, GK...) to its coarse RoleGroup. */
export function posToRoleGroup(exactPos: string): "GK" | "DEF" | "MID" | "FWD" {
  const p = exactPos.toUpperCase();
  if (p === "GK") return "GK";
  if (["CB", "LB", "RB", "LWB", "RWB"].includes(p)) return "DEF";
  if (["CDM", "CM", "CAM", "LM", "RM"].includes(p)) return "MID";
  return "FWD";
}

/**
 * Computes a template's effective stats and OVR with rank (+0..+5, capped at 100)
 * and training bonuses applied, keeping inapplicable attributes as null.
 */
export function computeEffectiveCard(
  template: PlayerTemplateData,
  card: {
    rank: number;
    trainedPac: number;
    trainedSho: number;
    trainedPas: number;
    trainedDri: number;
    trainedDef: number;
    trainedPhy: number;
    trainedGk: number;
  },
): { effectiveOvr: number; effectiveStats: EffectiveStats } {
  const statCap = 105;
  const rankBoost = clamp(card.rank, 0, 5); // Rank 1-5 add +1..+5 OVR
  const isGk = template.primaryPos === "GK";

  const addIfApplicable = (base: number | null, trained: number) =>
    base === null ? null : clamp(base + trained + rankBoost, 1, statCap);

  const effectiveStats: EffectiveStats = isGk
    ? {
        pac: null,
        sho: null,
        pas: null,
        dri: null,
        def: null,
        phy: null,
        gkReflexes: addIfApplicable(template.gkReflexes, card.trainedGk),
        gkPositioning: addIfApplicable(template.gkPositioning, card.trainedGk),
        gkHandling: addIfApplicable(template.gkHandling, card.trainedGk),
        gkDiving: addIfApplicable(template.gkDiving, card.trainedGk),
        gkDistribution: addIfApplicable(template.gkDistribution, Math.round(card.trainedGk * 0.7)),
      }
    : {
        pac: addIfApplicable(template.pac, card.trainedPac),
        sho: addIfApplicable(template.sho, card.trainedSho),
        pas: addIfApplicable(template.pas, card.trainedPas),
        dri: addIfApplicable(template.dri, card.trainedDri),
        def: addIfApplicable(template.def, card.trainedDef),
        phy: addIfApplicable(template.phy, card.trainedPhy),
        gkReflexes: null,
        gkPositioning: null,
        gkHandling: null,
        gkDiving: null,
        gkDistribution: null,
      };

  const trainTotal =
    card.trainedPac +
    card.trainedSho +
    card.trainedPas +
    card.trainedDri +
    card.trainedDef +
    card.trainedPhy +
    card.trainedGk;
  const trainOvrGain = Math.floor(trainTotal / 12);
  const effectiveOvr = clamp(template.baseOvr + rankBoost + trainOvrGain, 55, 100);
  return { effectiveOvr, effectiveStats };
}
