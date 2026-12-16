import test from "node:test";
import assert from "node:assert/strict";
import { createSeededRng, seededRandRange, seededShuffle } from "./seededRandom.js";

test("createSeededRng produces identical sequence for identical seeds", () => {
  const r1 = createSeededRng(123456);
  const r2 = createSeededRng(123456);
  const seq1 = Array.from({ length: 10 }, () => r1());
  const seq2 = Array.from({ length: 10 }, () => r2());
  assert.deepEqual(seq1, seq2);
});

test("seededShuffle and seededRandRange stay deterministic and bounded", () => {
  const input = [1, 2, 3, 4, 5, 6];
  const s1 = seededShuffle(input, createSeededRng(98765));
  const s2 = seededShuffle(input, createSeededRng(98765));
  assert.deepEqual(s1, s2);
  assert.equal(s1.length, input.length);

  const val = seededRandRange(createSeededRng(42), -100, 100);
  assert.ok(val >= -100 && val <= 100);
});
