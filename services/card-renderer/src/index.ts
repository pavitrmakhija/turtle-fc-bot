import { Resvg } from "@resvg/resvg-js";

export {
  type CardPlayerInput,
  RARITY_COLORS,
  encodeSvgFramesToGif,
} from "./gif-encoder.js";
export { maskPlayerName, renderSpawnGif } from "./spawn-gif.js";
export { renderPackGif } from "./pack-gif.js";
export { renderTacticsPitchPng, type TacticsPitchInput } from "./tactics-pitch.js";
export {
  renderFormationPitchPng,
  type FormationPitchInput,
  type FormationPitchSlot,
} from "./formation-pitch.js";

/** Renders any SVG markup string into a crisp PNG buffer via Resvg. */
export function renderSvgToPng(svg: string): Buffer {
  return Buffer.from(new Resvg(svg).render().asPng());
}
