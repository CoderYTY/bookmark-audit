import test from "node:test";
import assert from "node:assert/strict";

import {
  applyFilters,
  cloneFilterState,
  createBookmarkItem,
  sortItems,
  summarizeStats
} from "../lib/bookmark-core.js";

const NOW = new Date("2026-03-29T08:00:00.000Z").valueOf();

function makeItem(id, daysAgo) {
  const lastAccessAt = daysAgo === null ? null : NOW - daysAgo * 24 * 60 * 60 * 1000;

  return createBookmarkItem(
    {
      id,
      title: `Bookmark ${id}`,
      url: `https://example.com/${id}`,
      dateAdded: NOW - 5 * 24 * 60 * 60 * 1000
    },
    "Root / Samples",
    lastAccessAt,
    NOW
  );
}

test("applyFilters includes stale and never-opened items by default", () => {
  const items = [makeItem("a", 10), makeItem("b", 200), makeItem("c", null)];
  const filtered = applyFilters(items, cloneFilterState({ bucket: "6m", includeNeverOpened: true }), NOW);

  assert.deepEqual(
    filtered.map((item) => item.id),
    ["b", "c"]
  );
});

test("applyFilters can exclude never-opened bookmarks", () => {
  const items = [makeItem("a", 400), makeItem("b", null)];
  const filtered = applyFilters(items, cloneFilterState({ bucket: "12m", includeNeverOpened: false }), NOW);

  assert.deepEqual(
    filtered.map((item) => item.id),
    ["a"]
  );
});

test("applyFilters hides never-opened items from all-results view when toggled off", () => {
  const items = [makeItem("a", 3), makeItem("b", null)];
  const filtered = applyFilters(items, cloneFilterState({ bucket: "all", includeNeverOpened: false }), NOW);

  assert.deepEqual(
    filtered.map((item) => item.id),
    ["a"]
  );
});

test("sortItems places never-opened entries first for stalest-first", () => {
  const items = [makeItem("a", 100), makeItem("b", null), makeItem("c", 300)];
  const sorted = sortItems(items, "stalest-first");

  assert.deepEqual(
    sorted.map((item) => item.id),
    ["b", "c", "a"]
  );
});

test("summarizeStats counts threshold buckets correctly", () => {
  const items = [makeItem("a", 120), makeItem("b", 210), makeItem("c", 420), makeItem("d", null)];
  const summary = summarizeStats(items, NOW);

  assert.deepEqual(summary, {
    total: 4,
    stale3Months: 3,
    stale6Months: 2,
    stale12Months: 1,
    neverOpened: 1
  });
});
