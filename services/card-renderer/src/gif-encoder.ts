import { Resvg } from "@resvg/resvg-js";
import gifenc from "gifenc";

const { GIFEncoder, applyPalette, quantize } = gifenc;

export interface SvgFrame {
  svg: string;
  delayMs: number;
}

export interface CardPlayerInput {
  name: string;
  shortName: string;
  rarity: "BRONZE" | "SILVER" | "GOLD" | "HERO" | "SPECIAL" | "ICON";
  playStyle?: string;
  position: "GK" | "DEF" | "MID" | "FWD";
  exactPos: string;
  club: string;
  nation: string;
  overall: number;
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
}

export const RARITY_COLORS: Record<
  CardPlayerInput["rarity"],
  { primary: string; bgDark: string; badge: string }
> = {
  BRONZE: { primary: "#cd7f32", bgDark: "#24160d", badge: "BRONZE" },
  SILVER: { primary: "#cbd5e1", bgDark: "#1a202c", badge: "SILVER" },
  GOLD: { primary: "#facc15", bgDark: "#261f08", badge: "GOLD" },
  HERO: { primary: "#f97316", bgDark: "#2b1207", badge: "HERO" },
  SPECIAL: { primary: "#38bdf8", bgDark: "#0b2239", badge: "SPECIAL" },
  ICON: { primary: "#fef3c7", bgDark: "#2a2314", badge: "ICON" },
};

/** Escapes XML/SVG entities cleanly. */
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Encodes an ordered list of SVG frames into a looping animated GIF buffer. */
export function encodeSvgFramesToGif(frames: SvgFrame[]): Buffer {
  const encoder = GIFEncoder();

  frames.forEach((frame, idx) => {
    const resvg = new Resvg(frame.svg, {
      font: {
        loadSystemFonts: true,
        defaultFontFamily: "Helvetica",
      },
    });
    const rendered = resvg.render();
    const rgba = new Uint8Array(rendered.pixels);
    const palette = quantize(rgba, 256);
    const indexed = applyPalette(rgba, palette);

    encoder.writeFrame(indexed, rendered.width, rendered.height, {
      palette,
      delay: frame.delayMs,
      ...(idx === 0 ? { repeat: 0 } : {}),
    });
  });

  encoder.finish();
  return Buffer.from(encoder.bytes());
}
