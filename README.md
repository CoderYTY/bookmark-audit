# Bookmark Audit

Bookmark Audit is a Microsoft Edge extension for reviewing, sorting, and cleaning bookmarks by last visit time.

It helps you surface stale bookmarks, identify links you have never opened, and remove clutter in batches without touching your browsing history.

## Highlights

- Sort bookmarks by last access time
- Detect bookmarks that have never been opened
- Filter by 3, 6, or 12 months, or use a custom threshold
- Search by title, URL, or folder path
- Select and delete bookmarks in bulk with confirmation
- Keep the list updated when bookmarks or history change

## Why It Exists

Most bookmark managers are good at storing links, but not at helping you decide what is still worth keeping.

Bookmark Audit focuses on one practical question:

Which bookmarks have been sitting untouched for months?

By combining bookmark metadata with optional browsing history, the extension gives you a cleaner way to audit old saves and maintain a useful collection over time.

## How It Works

1. The extension reads your bookmark tree with the Edge bookmarks API.
2. It prefers each bookmark's built-in `dateLastUsed` value when available.
3. If you grant the optional `history` permission, it falls back to `history.getVisits()` for more accurate last-visit data.
4. It groups and sorts results so you can review stale bookmarks before deleting them.

## Features

- Full-page management UI optimized for review and bulk actions
- Last-visit-based sorting with stale-first review flow
- Filters for `3 months+`, `6 months+`, `12 months+`, and custom day counts
- Optional inclusion of never-opened bookmarks
- Live refresh when bookmarks are changed or when matching URLs are visited again
- Safe delete flow with confirmation before removal

## Install Locally

1. Open `edge://extensions/` in Microsoft Edge.
2. Turn on `Developer mode`.
3. Click `Load unpacked`.
4. Select this project folder.
5. Click the extension icon to open Bookmark Audit.
6. Optionally enable the `history` permission inside the app for more accurate last-visit auditing.

## Permissions

- `bookmarks`
  Required to read and remove bookmarks.
- `storage`
  Required to persist local filter preferences.
- `history` (optional)
  Used only to improve last-visit accuracy when bookmark metadata is incomplete.

## Privacy

Bookmark Audit does not require any external backend or cloud service.

- No bookmark data is sent to a remote server
- No browsing history is uploaded anywhere
- All processing happens locally inside the extension

## Development

### Requirements

- Microsoft Edge
- Node.js 22+ for running local tests

### Run tests

```bash
node --test
```

If your PowerShell configuration allows `npm.ps1`, you can also run:

```bash
npm test
```

## Project Structure

```text
manifest.json
service-worker.js
sidepanel.html
sidepanel.css
sidepanel.js
lib/bookmark-core.js
tests/bookmark-core.test.js
```

## Roadmap Ideas

- Folder-based grouping and review
- Export-before-delete workflow
- Additional UI localization
- Optional archive folder mode instead of permanent removal

## License

MIT
