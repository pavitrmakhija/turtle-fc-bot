import assert from "node:assert/strict";
import test from "node:test";
import { parseBassboostLevel, parseSpeedValue } from "../src/modules/music/commands-extras.js";
import { parseMusicPrefixCommand } from "../src/modules/music/index.js";
import {
  buildFfmpegFilterChain,
  buildProgressBar,
  defaultFilters,
  formatDurationClock,
} from "../src/modules/music/types.js";

test("parseMusicPrefixCommand parses Jockie-style t! commands and spaced aliases", () => {
  assert.deepEqual(parseMusicPrefixCommand("t!play Shape of You"), { cmd: "play", args: "Shape of You" });
  assert.deepEqual(parseMusicPrefixCommand("t!bass boost high"), { cmd: "bassboost", args: "high" });
  assert.deepEqual(parseMusicPrefixCommand("t!clear filters"), { cmd: "clearfilters", args: "" });
  assert.deepEqual(parseMusicPrefixCommand("t!24/7"), { cmd: "24/7", args: "" });
  assert.equal(parseMusicPrefixCommand("t bal"), null);
});

test("music filter builders construct valid FFmpeg filter graphs", () => {
  const f = defaultFilters();
  assert.equal(buildFfmpegFilterChain(f), null);
  f.bassboost = 10;
  f.eightD = true;
  f.nightcore = true;
  f.speed = 1.25;
  const chain = buildFfmpegFilterChain(f)!;
  assert.ok(chain.includes("bass=g=10"));
  assert.ok(chain.includes("apulsator=hz=0.125"));
  assert.ok(chain.includes("asetrate=48000*1.2"));
  assert.ok(chain.includes("atempo=1.25"));
});

test("music parsers validate speed and bassboost ranges cleanly", () => {
  assert.equal(parseSpeedValue("125%"), 1.25);
  assert.equal(parseSpeedValue("1.5"), 1.5);
  assert.equal(parseSpeedValue("reset"), 1);
  assert.equal(parseSpeedValue("4.0"), null);

  assert.equal(parseBassboostLevel("low"), 5);
  assert.equal(parseBassboostLevel("medium"), 10);
  assert.equal(parseBassboostLevel("high"), 16);
  assert.equal(parseBassboostLevel("off"), 0);
  assert.equal(parseBassboostLevel("99"), null);
});

test("formatDurationClock and buildProgressBar format track timers properly", () => {
  assert.equal(formatDurationClock(222), "3:42");
  assert.equal(formatDurationClock(3725), "1:02:05");
  const bar = buildProgressBar(60, 120);
  assert.ok(bar.includes("`1:00`"));
  assert.ok(bar.includes("`2:00`"));
  assert.ok(bar.includes("🔘"));
});
