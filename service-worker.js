import { createBookmarkItem, summarizeStats, updateBookmarkAccess } from "./lib/bookmark-core.js";

const MESSAGE_TYPES = {
  GET_APP_STATE: "GET_APP_STATE",
  DELETE_BOOKMARKS: "DELETE_BOOKMARKS",
  DATA_DIRTY: "DATA_DIRTY",
  DATA_UPDATED: "DATA_UPDATED"
};

const APP_PAGE = "sidepanel.html";

const cache = {
  items: [],
  stats: null,
  dirty: true,
  historyEnabled: false,
  lastSyncedAt: null,
  pendingPromise: null
};

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({
    url: chrome.runtime.getURL(APP_PAGE)
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void handleMessage(message)
    .then((payload) => sendResponse({ ok: true, ...payload }))
    .catch((error) => {
      console.error("Service worker message failed.", error);
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });

  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case MESSAGE_TYPES.GET_APP_STATE:
      return getAppState(Boolean(message.forceRefresh));
    case MESSAGE_TYPES.DELETE_BOOKMARKS:
      return deleteBookmarks(message.ids || []);
    case MESSAGE_TYPES.DATA_DIRTY:
    case MESSAGE_TYPES.DATA_UPDATED:
      return {};
    default:
      throw new Error(`Unsupported message type: ${message?.type || "unknown"}`);
  }
}

async function getAppState(forceRefresh = false) {
  const historyEnabled = await hasHistoryPermission();

  if (!forceRefresh && !cache.dirty && cache.items.length && cache.historyEnabled === historyEnabled) {
    return {
      items: cache.items,
      stats: cache.stats,
      meta: {
        historyEnabled,
        lastSyncedAt: cache.lastSyncedAt
      }
    };
  }

  if (!forceRefresh && cache.pendingPromise) {
    return cache.pendingPromise;
  }

  cache.pendingPromise = loadAllBookmarks(historyEnabled)
    .then((items) => {
      const now = Date.now();
      cache.items = items;
      cache.stats = summarizeStats(items, now);
      cache.historyEnabled = historyEnabled;
      cache.lastSyncedAt = now;
      cache.dirty = false;

      return {
        items: cache.items,
        stats: cache.stats,
        meta: {
          historyEnabled,
          lastSyncedAt: cache.lastSyncedAt
        }
      };
    })
    .finally(() => {
      cache.pendingPromise = null;
    });

  return cache.pendingPromise;
}

async function deleteBookmarks(ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  const successIds = [];
  const failedItems = [];

  for (const id of uniqueIds) {
    try {
      await chrome.bookmarks.remove(id);
      successIds.push(id);
    } catch (error) {
      failedItems.push({
        id,
        reason: error instanceof Error ? error.message : String(error)
      });
    }
  }

  if (successIds.length > 0) {
    cache.items = cache.items.filter((item) => !successIds.includes(item.id));
    cache.stats = summarizeStats(cache.items, Date.now());
    cache.lastSyncedAt = Date.now();
    cache.dirty = true;
    notifyClients(MESSAGE_TYPES.DATA_DIRTY, { reason: "bookmark-deleted" });
  }

  return { deleteResult: { successIds, failedItems } };
}

async function hasHistoryPermission() {
  return chrome.permissions.contains({ permissions: ["history"] });
}

async function loadAllBookmarks(historyEnabled) {
  const tree = await chrome.bookmarks.getTree();
  const leaves = [];

  for (const rootNode of tree) {
    collectLeafBookmarks(rootNode, [], leaves);
  }

  const historyLookups = historyEnabled ? new Map() : null;
  const now = Date.now();
  const results = await mapWithConcurrency(leaves, 10, async ({ node, parentPath }) => {
    if (!node.url) {
      return null;
    }

    let lastAccessAt = node.dateLastUsed || null;

    if (!lastAccessAt && historyEnabled) {
      if (!historyLookups.has(node.url)) {
        historyLookups.set(node.url, getLastVisitForUrl(node.url));
      }

      lastAccessAt = await historyLookups.get(node.url);
    }

    return createBookmarkItem(node, parentPath, lastAccessAt, now);
  });

  return results.filter(Boolean);
}

function collectLeafBookmarks(node, parentSegments, leaves) {
  if (node.url) {
    leaves.push({
      node,
      parentPath: parentSegments.join(" / ") || "根目录"
    });
    return;
  }

  const nextSegments = node.title ? [...parentSegments, node.title] : parentSegments;

  for (const child of node.children || []) {
    collectLeafBookmarks(child, nextSegments, leaves);
  }
}

async function getLastVisitForUrl(url) {
  try {
    const visits = await chrome.history.getVisits({ url });

    if (!visits.length) {
      return null;
    }

    return visits.reduce((latest, visit) => Math.max(latest, visit.visitTime || 0), 0) || null;
  } catch (error) {
    console.warn(`Unable to read history for ${url}.`, error);
    return null;
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await mapper(items[index], index);
    }
  });

  await Promise.all(workers);
  return results;
}

function notifyClients(type, detail = {}) {
  chrome.runtime.sendMessage({ type, ...detail }).catch(() => {
    // No active page listener is a normal state.
  });
}

function markDirty(reason) {
  cache.dirty = true;
  notifyClients(MESSAGE_TYPES.DATA_DIRTY, { reason });
}

chrome.bookmarks.onCreated.addListener(() => markDirty("bookmark-created"));
chrome.bookmarks.onRemoved.addListener(() => markDirty("bookmark-removed"));
chrome.bookmarks.onChanged.addListener(() => markDirty("bookmark-changed"));
chrome.bookmarks.onMoved.addListener(() => markDirty("bookmark-moved"));
chrome.bookmarks.onImportEnded.addListener(() => markDirty("bookmark-imported"));

chrome.history?.onVisited?.addListener((historyItem) => {
  if (!historyItem.url) {
    return;
  }

  if (!cache.items.length) {
    markDirty("history-visited");
    return;
  }

  const now = Date.now();
  let changed = false;

  cache.items = cache.items.map((item) => {
    if (item.url !== historyItem.url) {
      return item;
    }

    changed = true;
    return updateBookmarkAccess(item, historyItem.lastVisitTime || historyItem.visitTime || now, now);
  });

  if (!changed) {
    return;
  }

  cache.stats = summarizeStats(cache.items, now);
  cache.lastSyncedAt = now;
  notifyClients(MESSAGE_TYPES.DATA_UPDATED, {
    reason: "history-visited",
    items: cache.items,
    stats: cache.stats,
    meta: {
      historyEnabled: true,
      lastSyncedAt: cache.lastSyncedAt
    }
  });
});
