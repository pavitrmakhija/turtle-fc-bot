import assert from "node:assert/strict";
import test from "node:test";
import { MemoryStore } from "../src/core/store.js";

test("MemoryStore supports set, get, del, and incrWithTtl", async () => {
  const store = new MemoryStore();
  await store.set("k1", "v1", 60);
  assert.equal(await store.get("k1"), "v1");

  assert.equal(await store.incrWithTtl("counter", 60), 1);
  assert.equal(await store.incrWithTtl("counter", 60), 2);

  await store.del("k1");
  assert.equal(await store.get("k1"), null);
  await store.close();
});
