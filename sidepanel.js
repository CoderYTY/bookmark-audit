import {
  DEFAULT_FILTER_STATE,
  applyFilters,
  cloneFilterState,
  formatAgeLabel,
  formatDateTime,
  sortItems
} from "./lib/bookmark-core.js";

const STORAGE_KEY = "clearweb-filter-state";

const state = {
  items: [],
  filteredItems: [],
  stats: null,
  filterState: cloneFilterState(DEFAULT_FILTER_STATE),
  selectedIds: new Set(),
  historyEnabled: false,
  pendingDeleteIds: []
};

const dom = {
  syncStatus: document.querySelector("#sync-status"),
  permissionBanner: document.querySelector("#permission-banner"),
  grantHistoryButton: document.querySelector("#grant-history-button"),
  statTotal: document.querySelector("#stat-total"),
  stat12m: document.querySelector("#stat-12m"),
  statNever: document.querySelector("#stat-never"),
  bucketRow: document.querySelector("#bucket-row"),
  searchInput: document.querySelector("#search-input"),
  sortOrder: document.querySelector("#sort-order"),
  customDaysField: document.querySelector("#custom-days-field"),
  customDaysInput: document.querySelector("#custom-days-input"),
  includeNeverOpened: document.querySelector("#include-never-opened"),
  refreshButton: document.querySelector("#refresh-button"),
  resultsCount: document.querySelector("#results-count"),
  resultsCaption: document.querySelector("#results-caption"),
  selectFilteredButton: document.querySelector("#select-filtered-button"),
  loadingState: document.querySelector("#loading-state"),
  emptyState: document.querySelector("#empty-state"),
  bookmarkList: document.querySelector("#bookmark-list"),
  template: document.querySelector("#bookmark-item-template"),
  selectedCount: document.querySelector("#selected-count"),
  selectionCaption: document.querySelector("#selection-caption"),
  clearSelectionButton: document.querySelector("#clear-selection-button"),
  deleteSelectedButton: document.querySelector("#delete-selected-button"),
  confirmDialog: document.querySelector("#confirm-dialog"),
  confirmText: document.querySelector("#confirm-text")
};

async function initialize() {
  bindEvents();
  await restoreFilterState();
  syncFilterControls();
  await loadData();
}

function bindEvents() {
  dom.bucketRow.addEventListener("click", (event) => {
    const button = event.target.closest("[data-bucket]");

    if (!button) {
      return;
    }

    state.filterState.bucket = button.dataset.bucket;
    void saveFilterState();
    syncFilterControls();
    render();
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.filterState.searchText = event.target.value;
    void saveFilterState();
    render();
  });

  dom.sortOrder.addEventListener("change", (event) => {
    state.filterState.sortOrder = event.target.value;
    void saveFilterState();
    render();
  });

  dom.customDaysInput.addEventListener("input", (event) => {
    state.filterState.customDays = Math.max(1, Number(event.target.value) || DEFAULT_FILTER_STATE.customDays);
    void saveFilterState();
    render();
  });

  dom.includeNeverOpened.addEventListener("change", (event) => {
    state.filterState.includeNeverOpened = event.target.checked;
    void saveFilterState();
    render();
  });

  dom.refreshButton.addEventListener("click", () => {
    void loadData(true);
  });

  dom.selectFilteredButton.addEventListener("click", () => {
    for (const item of state.filteredItems) {
      state.selectedIds.add(item.id);
    }

    renderSelectionState();
    renderList();
  });

  dom.clearSelectionButton.addEventListener("click", () => {
    state.selectedIds.clear();
    renderSelectionState();
    renderList();
  });

  dom.deleteSelectedButton.addEventListener("click", () => {
    const ids = [...state.selectedIds];

    if (!ids.length) {
      return;
    }

    state.pendingDeleteIds = ids;
    dom.confirmText.textContent = `将删除 ${ids.length} 个书签。此操作不会删除浏览历史，但会把这些收藏从 Edge 中移除。`;
    dom.confirmDialog.showModal();
  });

  dom.confirmDialog.addEventListener("close", () => {
    if (dom.confirmDialog.returnValue === "confirm") {
      void deleteSelected(state.pendingDeleteIds);
    }

    state.pendingDeleteIds = [];
  });

  dom.grantHistoryButton.addEventListener("click", () => {
    void requestHistoryPermission();
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "DATA_DIRTY") {
      dom.syncStatus.textContent = "发现书签或访问记录有变更，正在刷新…";
      void loadData(true);
      return;
    }

    if (message.type === "DATA_UPDATED" && message.items && message.stats) {
      state.items = message.items;
      state.stats = message.stats;
      state.historyEnabled = Boolean(message.meta?.historyEnabled);
      updateSyncStatus(message.meta?.lastSyncedAt);
      render();
    }
  });
}

async function restoreFilterState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);

  if (stored[STORAGE_KEY]) {
    state.filterState = cloneFilterState(stored[STORAGE_KEY]);
  }
}

function saveFilterState() {
  return chrome.storage.local.set({ [STORAGE_KEY]: state.filterState });
}

function syncFilterControls() {
  for (const button of dom.bucketRow.querySelectorAll("[data-bucket]")) {
    button.classList.toggle("active", button.dataset.bucket === state.filterState.bucket);
  }

  dom.searchInput.value = state.filterState.searchText;
  dom.sortOrder.value = state.filterState.sortOrder;
  dom.customDaysInput.value = String(state.filterState.customDays);
  dom.includeNeverOpened.checked = state.filterState.includeNeverOpened;
  dom.customDaysField.classList.toggle("hidden", state.filterState.bucket !== "custom");
}

async function loadData(forceRefresh = false) {
  setLoading(true);

  try {
    const response = await sendMessage({
      type: "GET_APP_STATE",
      forceRefresh
    });

    state.items = response.items;
    state.stats = response.stats;
    state.historyEnabled = Boolean(response.meta?.historyEnabled);
    pruneSelection();
    updateSyncStatus(response.meta?.lastSyncedAt);
    render();
  } catch (error) {
    dom.syncStatus.textContent = "读取书签失败，请尝试重新扫描。";
    dom.loadingState.textContent = error instanceof Error ? error.message : "未知错误";
    dom.loadingState.classList.remove("hidden");
    dom.emptyState.classList.add("hidden");
    dom.bookmarkList.classList.add("hidden");
  } finally {
    setLoading(false);
  }
}

function setLoading(isLoading) {
  dom.loadingState.classList.toggle("hidden", !isLoading);

  if (isLoading) {
    dom.emptyState.classList.add("hidden");
    dom.bookmarkList.classList.add("hidden");
  }
}

async function requestHistoryPermission() {
  const granted = await chrome.permissions.request({ permissions: ["history"] });

  if (granted) {
    dom.syncStatus.textContent = "历史权限已启用，正在重新计算访问时间…";
    await loadData(true);
    return;
  }

  dom.syncStatus.textContent = "未启用历史权限，当前仅使用书签自带的访问时间。";
}

function render() {
  const filtered = applyFilters(state.items, state.filterState);
  state.filteredItems = sortItems(filtered, state.filterState.sortOrder);
  pruneSelection();
  renderPermissionBanner();
  renderStats();
  renderSelectionState();
  renderList();
}

function renderPermissionBanner() {
  dom.permissionBanner.classList.toggle("hidden", state.historyEnabled);
}

function renderStats() {
  const stats = state.stats || { total: 0, stale12Months: 0, neverOpened: 0 };
  dom.statTotal.textContent = String(stats.total || 0);
  dom.stat12m.textContent = String(stats.stale12Months || 0);
  dom.statNever.textContent = String(stats.neverOpened || 0);
  dom.resultsCount.textContent = String(state.filteredItems.length);
  dom.resultsCaption.textContent = buildResultsCaption();
  dom.selectFilteredButton.textContent =
    state.filteredItems.length > 0 ? `全选当前结果 (${state.filteredItems.length})` : "当前没有可全选的结果";
  dom.selectFilteredButton.disabled = state.filteredItems.length === 0;
}

function renderSelectionState() {
  const selectedCount = state.selectedIds.size;

  dom.selectedCount.textContent = String(selectedCount);
  dom.clearSelectionButton.disabled = selectedCount === 0;
  dom.deleteSelectedButton.disabled = selectedCount === 0;
  dom.deleteSelectedButton.textContent = selectedCount > 0 ? `删除 ${selectedCount} 项` : "删除已选书签";
  dom.selectionCaption.textContent =
    selectedCount > 0 ? "确认前会再次提示，以降低误删风险。" : "选中后可批量整理，删除前会再次确认";
}

function renderList() {
  dom.bookmarkList.textContent = "";

  if (!state.filteredItems.length) {
    dom.emptyState.classList.remove("hidden");
    dom.bookmarkList.classList.add("hidden");
    return;
  }

  dom.emptyState.classList.add("hidden");
  dom.bookmarkList.classList.remove("hidden");

  const fragment = document.createDocumentFragment();

  for (const item of state.filteredItems) {
    fragment.appendChild(createBookmarkNode(item));
  }

  dom.bookmarkList.appendChild(fragment);
}

function createBookmarkNode(item) {
  const fragment = dom.template.content.cloneNode(true);
  const row = fragment.querySelector(".bookmark-item");
  const checkbox = fragment.querySelector(".bookmark-checkbox");
  const title = fragment.querySelector(".bookmark-title");
  const link = fragment.querySelector(".bookmark-url");
  const pill = fragment.querySelector(".bucket-pill");
  const metaPath = fragment.querySelector(".meta-path");
  const metaAdded = fragment.querySelector(".meta-added");
  const metaLast = fragment.querySelector(".meta-last");

  const syncSelectedUI = () => {
    const checked = state.selectedIds.has(item.id);
    checkbox.checked = checked;
    row.classList.toggle("is-selected", checked);
  };

  checkbox.addEventListener("change", () => {
    updateSelection(item.id, checkbox.checked);
  });

  row.addEventListener("click", (event) => {
    if (event.target.closest("a, input, label")) {
      return;
    }

    updateSelection(item.id, !state.selectedIds.has(item.id));
  });

  title.textContent = item.title;
  link.textContent = item.url;
  link.href = item.url;
  pill.textContent = formatAgeLabel(item);
  pill.classList.toggle("danger", item.isNeverOpened || item.staleBucket === "12m+");

  metaPath.textContent = `文件夹 · ${item.parentPath}`;
  metaAdded.textContent = `收藏于 · ${formatDateTime(item.dateAdded)}`;
  metaLast.textContent = `上次打开 · ${formatDateTime(item.lastAccessAt)}`;

  syncSelectedUI();
  return fragment;
}

function updateSelection(id, checked) {
  if (checked) {
    state.selectedIds.add(id);
  } else {
    state.selectedIds.delete(id);
  }

  renderSelectionState();
  renderList();
}

function pruneSelection() {
  const idSet = new Set(state.items.map((item) => item.id));

  for (const id of state.selectedIds) {
    if (!idSet.has(id)) {
      state.selectedIds.delete(id);
    }
  }
}

async function deleteSelected(ids) {
  const response = await sendMessage({
    type: "DELETE_BOOKMARKS",
    ids
  });

  const { successIds, failedItems } = response.deleteResult;

  for (const id of successIds) {
    state.selectedIds.delete(id);
  }

  if (failedItems.length) {
    dom.syncStatus.textContent = `已删除 ${successIds.length} 个书签，${failedItems.length} 个删除失败。`;
  } else {
    dom.syncStatus.textContent = `已删除 ${successIds.length} 个书签。`;
  }

  await loadData(true);
}

function buildResultsCaption() {
  const parts = [];

  if (state.filterState.bucket === "all") {
    parts.push("当前展示全部书签范围");
  } else if (state.filterState.bucket === "custom") {
    parts.push(`当前展示超过 ${state.filterState.customDays} 天未访问的书签`);
  } else {
    const labels = {
      "3m": "当前展示 3 个月以上未访问的书签",
      "6m": "当前展示 6 个月以上未访问的书签",
      "12m": "当前展示 12 个月以上未访问的书签"
    };
    parts.push(labels[state.filterState.bucket]);
  }

  parts.push(state.filterState.includeNeverOpened ? "包含从未打开的收藏" : "不包含从未打开的收藏");
  parts.push(state.historyEnabled ? "已结合历史访问记录完成排序" : "当前仅使用书签自带访问时间");

  return `${parts.join("，")}。`;
}

function updateSyncStatus(lastSyncedAt) {
  if (!lastSyncedAt) {
    dom.syncStatus.textContent = "准备扫描书签…";
    return;
  }

  dom.syncStatus.textContent = `上次同步 ${formatDateTime(lastSyncedAt)}`;
}

async function sendMessage(message) {
  const response = await chrome.runtime.sendMessage(message);

  if (!response?.ok) {
    throw new Error(response?.error || "Unknown extension error.");
  }

  return response;
}

void initialize();
