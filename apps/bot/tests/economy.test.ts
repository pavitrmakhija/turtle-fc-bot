import assert from "node:assert/strict";
import test from "node:test";
import { dailyCommand, weeklyCommand } from "../src/modules/football/packs.js";
import { SHOP_PACKS, getQuicksellValue, buyCommand } from "../src/modules/football/shop.js";
import {
  TASK_DEFS,
  getDailyPeriodKey,
  getWeeklyPeriodKey,
} from "../src/modules/football/tasks.js";

test("SHOP_PACKS includes silver, gold, rare, and ultra_rare with increased ascending prices", () => {
  assert.equal(SHOP_PACKS.silver.price, 750);
  assert.equal(SHOP_PACKS.gold.price, 1800);
  assert.equal(SHOP_PACKS.rare.price, 3500);
  assert.equal(SHOP_PACKS.ultra_rare.price, 7500);
  assert.ok(SHOP_PACKS.silver.price < SHOP_PACKS.gold.price);
  assert.ok(SHOP_PACKS.gold.price < SHOP_PACKS.rare.price);
  assert.ok(SHOP_PACKS.rare.price < SHOP_PACKS.ultra_rare.price);
  assert.equal(SHOP_PACKS.ultra_rare.managerChance, 1.0);

  const buyJson = buyCommand.toJSON();
  const choices = (buyJson.options?.[0] as { choices?: Array<{ name: string }> })?.choices ?? [];
  assert.ok(choices.some((c) => c.name.includes("7,500 Coins")));
  assert.match(dailyCommand.description, /1 footballer/);
  assert.match(weeklyCommand.description, /1 guaranteed Gold\+ footballer/);
});

test("getQuicksellValue scales by player overall rating", () => {
  assert.equal(getQuicksellValue(95), 500);
  assert.equal(getQuicksellValue(90), 300);
  assert.equal(getQuicksellValue(86), 180);
  assert.equal(getQuicksellValue(81), 100);
  assert.equal(getQuicksellValue(74), 50);
});

test("task period keys and definitions cover daily and weekly tasks", () => {
  const sample = new Date("2026-12-14T12:00:00Z");
  assert.equal(getDailyPeriodKey(sample), "2026-12-14");
  assert.match(getWeeklyPeriodKey(sample), /^2026-W\d{2}$/);
  assert.equal(TASK_DEFS.filter((t) => t.cadence === "DAILY").length, 4);
  assert.equal(TASK_DEFS.filter((t) => t.cadence === "WEEKLY").length, 4);
});
