export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_FILTER_STATE = Object.freeze({
  bucket: "all",
  customDays: 180,
  includeNeverOpened: true,
  searchText: "",
  sortOrder: "stalest-first"
});

export const BUCKET_THRESHOLDS = Object.freeze({
  "3m": 90,
  "6m": 180,
  "12m": 365
});

export function cloneFilterState(raw = {}) {
  const customDays = Number(raw.customDays);

  return {
    bucket: ["all", "3m", "6m", "12m", "custom"].includes(raw.bucket) ? raw.bucket : DEFAULT_FILTER_STATE.bucket,
    customDays: Number.isFinite(customDays) && customDays > 0 ? Math.round(customDays) : DEFAULT_FILTER_STATE.customDays,
    includeNeverOpened:
      typeof raw.includeNeverOpened === "boolean" ? raw.includeNeverOpened : DEFAULT_FILTER_STATE.includeNeverOpened,
    searchText: typeof raw.searchText === "string" ? raw.searchText : DEFAULT_FILTER_STATE.searchText,
    sortOrder: ["stalest-first", "recent-first", "date-added"].includes(raw.sortOrder)
      ? raw.sortOrder
      : DEFAULT_FILTER_STATE.sortOrder
  };
}

export function normalizeText(value) {
  return (value || "").toString().trim().toLowerCase();
}

export function computeDaysSince(timestamp, now = Date.now()) {
  if (!timestamp) {
    return null;
  }

  return Math.max(0, Math.floor((now - timestamp) / MS_PER_DAY));
}

export function getStaleBucket(lastAccessAt, now = Date.now()) {
  const daysSince = computeDaysSince(lastAccessAt, now);

  if (daysSince === null) {
    return "never";
  }

  if (daysSince >= BUCKET_THRESHOLDS["12m"]) {
    return "12m+";
  }

  if (daysSince >= BUCKET_THRESHOLDS["6m"]) {
    return "6m+";
  }

  if (daysSince >= BUCKET_THRESHOLDS["3m"]) {
    return "3m+";
  }

  return "recent";
}

export function createBookmarkItem(node, parentPath, lastAccessAt, now = Date.now()) {
  const safeTitle = node.title?.trim() || "(Untitled bookmark)";

  return {
    id: node.id,
    title: safeTitle,
    url: node.url,
    parentPath,
    dateAdded: node.dateAdded || null,
    lastAccessAt: lastAccessAt || null,
    isNeverOpened: !lastAccessAt,
    staleBucket: getStaleBucket(lastAccessAt, now)
  };
}

export function matchesBucket(item, bucket, customDays, now = Date.now()) {
  if (bucket === "all") {
    return true;
  }

  if (item.isNeverOpened) {
    return false;
  }

  const daysSince = computeDaysSince(item.lastAccessAt, now);

  if (daysSince === null) {
    return false;
  }

  if (bucket === "custom") {
    return daysSince >= customDays;
  }

  const threshold = BUCKET_THRESHOLDS[bucket];
  return typeof threshold === "number" ? daysSince >= threshold : true;
}

export function matchesSearch(item, searchText) {
  if (!searchText) {
    return true;
  }

  const query = normalizeText(searchText);
  const haystacks = [item.title, item.url, item.parentPath];
  return haystacks.some((value) => normalizeText(value).includes(query));
}

export function applyFilters(items, filterState, now = Date.now()) {
  const state = cloneFilterState(filterState);

  return items.filter((item) => {
    if (item.isNeverOpened) {
      return state.includeNeverOpened && matchesSearch(item, state.searchText);
    }

    return matchesBucket(item, state.bucket, state.customDays, now) && matchesSearch(item, state.searchText);
  });
}

export function sortItems(items, sortOrder = DEFAULT_FILTER_STATE.sortOrder) {
  const sorted = [...items];

  sorted.sort((left, right) => {
    if (sortOrder === "date-added") {
      return (right.dateAdded || 0) - (left.dateAdded || 0);
    }

    const leftValue = left.lastAccessAt || 0;
    const rightValue = right.lastAccessAt || 0;

    if (sortOrder === "recent-first") {
      if (rightValue !== leftValue) {
        return rightValue - leftValue;
      }
    } else if (leftValue !== rightValue) {
      return leftValue - rightValue;
    }

    return left.title.localeCompare(right.title, "zh-Hans-CN");
  });

  return sorted;
}

export function summarizeStats(items, now = Date.now()) {
  return items.reduce(
    (stats, item) => {
      stats.total += 1;

      if (item.isNeverOpened) {
        stats.neverOpened += 1;
        return stats;
      }

      const daysSince = computeDaysSince(item.lastAccessAt, now);

      if (daysSince >= BUCKET_THRESHOLDS["12m"]) {
        stats.stale12Months += 1;
      }

      if (daysSince >= BUCKET_THRESHOLDS["6m"]) {
        stats.stale6Months += 1;
      }

      if (daysSince >= BUCKET_THRESHOLDS["3m"]) {
        stats.stale3Months += 1;
      }

      return stats;
    },
    {
      total: 0,
      stale3Months: 0,
      stale6Months: 0,
      stale12Months: 0,
      neverOpened: 0
    }
  );
}

export function formatDateTime(value, locale = "zh-CN") {
  if (!value) {
    return "从未打开";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(value);
}

export function formatAgeLabel(item, now = Date.now()) {
  if (item.isNeverOpened) {
    return "从未打开";
  }

  const daysSince = computeDaysSince(item.lastAccessAt, now);

  if (daysSince < 1) {
    return "今天访问";
  }

  if (daysSince < 30) {
    return `${daysSince} 天前`;
  }

  const months = Math.floor(daysSince / 30);
  return `${months} 个月前`;
}

export function updateBookmarkAccess(item, lastAccessAt, now = Date.now()) {
  return {
    ...item,
    lastAccessAt,
    isNeverOpened: !lastAccessAt,
    staleBucket: getStaleBucket(lastAccessAt, now)
  };
}
