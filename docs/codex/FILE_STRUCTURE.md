# Signboard File Structure (Annotated)

Electron is pinned to 45.2.1 (Chromium 156.0.8078.75). Development requires Node.js 22.12 or later; packaged macOS apps require macOS 13 or later. The isolated Linux test runner installs the Electron binary before marking its dependency cache ready.

This map focuses on source and operational files. Large generated/vendor folders are summarized.

## Top level

- `main.js` - Electron main process window + IPC handlers + trusted board-root/path validation + last-known open-board state persistence for MCP/CLI discovery + board and Omarchy theme filesystem watchers + system-resume forwarding for local-day refresh + opt-in localhost External Published Calendar server + native menu/accelerators + optional Quick Add global shortcut registration + Smart Card Action/Ollama model-list IPC + renderer context menus + archive/board/Obsidian/deep-link operations. Also owns GitHub-release auto-update flow, safe Pacman installation routing, and release-note formatting before native dialogs.
- `CODEX.md` - Canonical Codex-specific repo instructions and maintenance rules.
- `AGENTS.md` - Cross-tool compatibility entrypoint that points agents to `CODEX.md`.
- `DESIGN.md` - Design.md-compatible default theme tokens and visual rationale for Signboard's UI.
- `MCP_README.md` - Dedicated setup guide for Signboard MCP server mode (`--mcp-server`).
- `preload.js` - Thin renderer bridge (`window.board`, `window.chooser`, `window.electronAPI`) that forwards allowed operations to main-process IPC and main-process-triggered renderer events, including board switcher/view/settings/Quick Add/signboard-card-link/signboard-board-link/Omarchy-theme/system-resume events, clipboard text copy, Smart Card Actions, Ollama model inspection, archive browse/read/restore, board snapshot reads, board duplication, Obsidian actions, dropped-file path extraction for linked objects, and transactional card/list reorder plus top-of-list card move calls.
- `index.html` - App shell, header board tab strip/search/filter/Card controls, bottom Planner/Kanban/Table workspace dock, Planner overlay markup, fixed dismissible Sponsor pill, board-menu archive/switcher modal markup (including `#workspaceViewDock`, `#modalKeyboardShortcuts`, `#modalBoardSwitcher`, `#modalArchiveBrowser`, and `#modalObsidianVaultRequired`), and deferred script/style includes.
- `readme.md` - Human-facing project README.
- `docs/release-template.md` - Curated GitHub release-body template for public download links.
- `package.json` - Runtime/build scripts and dependencies.
- `package-lock.json` - NPM lockfile.
- `.gitignore` - Ignores `node_modules`, `dist`, `.env`, etc.
- `buildjs.sh` - Concatenate shared renderer schema and renderer modules into `app/signboard.js`.
- `electron-builder.json` - Build targets/artifact settings, including packaged `signboard://` URL-scheme registration plus the `bin/**` and `shared/**` runtime source roots used by CLI/MCP and the desktop main process.
- `.github/workflows/release-linux.yml` - Native x64 and ARM64 Linux release-package builds, including updater metadata and downloadable workflow artifacts.
- Linux build targets include native Arch/Omarchy `.pacman` packages in addition to AppImage, deb, and optional rpm artifacts.
- `LICENSE` - MIT license.
- `obsidian-plugin/` - Optional desktop-only Obsidian companion plugin source (`manifest.json`, self-contained `main.js`, helper/tested conversion/link/delete-cleanup utilities, styles, and plugin README) for opening/copying Signboard links, attaching active notes, asking before removing links to deleted notes, creating Signboard boards from folders, and handling `obsidian://signboard?...`.
- `skills/signboard-mcp/SKILL.md` - Optional agent skill instructions for safe/consistent Signboard MCP tool usage.
- `skills/signboard-mcp/agents/openai.yaml` - UI metadata for clients that support skill lists/chips.

## Renderer source (`app/`)

- `app/signboard.js` - Generated concatenated renderer file loaded by `index.html`.
- `app/utilities/santizeFileName.js` - Filename sanitization + random suffix helper.
- `app/utilities/taskList.js` - Task checklist parser, start/due marker helpers, all/open task date sets, task-summary counters, and task progress badge creation.
- `app/utilities/dueNotifications.js` - Due-notification collection + message formatting for card due dates and incomplete task due markers, skipping completed workflow lists.
- `app/utilities/accessibility.js` - Shared renderer accessibility helpers for modal focus restoration/trapping, background inert state, live status announcements, stable DOM IDs, reduced-motion checks, and deferring DOM mutations until native menu/select popup tracking settles on macOS.
- `app/utilities/cardDragTilt.js` - Shared card Sortable fallback options, frame-coalesced drag tilt, reduced-motion handling, and drag text-selection lock used by Kanban and temporal card drag/drop.
- `app/utilities/featherIcons.js` - Replaces `feather.replace()` with a version that parses each icon once and clones it.
- `app/utilities/cardTimestamps.js` - Renderer card timestamp formatting helpers for editor metadata and Table age columns.
- `app/utilities/linkedObjects.js` - Shared renderer helpers for counting structured `linked_objects` and legacy `related` links, plus paperclip count badge creation for Kanban/Table.
- `app/appSettings.js` - Renderer app-settings state, app-wide General/Notifications/Smart Actions controls, drag-reorderable accordion Smart Card Action prompt/target rows, tooltip/notification/Quick Add global shortcut/AI assistance/External Published Calendar persistence scheduling, and one-time migration from legacy board settings; shared defaults/normalizers come from `shared/appSettingsSchema.js`.
- `app/board/boardLabels.js` - Board-label state, completed-list workflow settings, shared shortcut-label helpers, header filter UI (`Today` / `Overdue` / next-range date filters + label filters, with date filters ignoring completed task date markers and completed workflow lists), keyboard-operable card label popovers with inline label creation and Labels settings shortcut, new-card label selection helpers, Settings modal app/current-board panel nav, General board rename/move/duplicate controls, Obsidian Base generation controls, and Trello/Obsidian import panel wiring + summary rendering.
- `app/board/boardPan.js` - Click-and-drag horizontal panning from the empty board surface, using mouse pointer capture so a drag keeps scrolling after the cursor leaves the board.
- `app/board/boardSearch.js` - Title/body filtering, focus alignment for off-screen cards and keyboard navigation across Table batches supplied by `app/board/tableView.js`.
- `tests/playwright/large-board.spec.js` - Off-screen search and incremental Table rendering, selection, sorting, row counts and keyboard navigation on a 400-card board.
- `app/board/boardSnapshot.js` - Renderer adapter for batched `readBoardSnapshot` results, with fallback to legacy per-list/per-card reads for tests or older bridges.
- `app/board/boardViews.js` - Shared Kanban/Planner temporal helpers, bottom Planner/Kanban/Table workspace dock state, direct workspace view transitions, Kanban/Table board view state, Calendar/This Week layout helpers, temporal card placement by card start/due and open task start/due markers, and source-list/source-board pills on temporal cards.
- `app/board/tableView.js` - Board-scoped Table view rendering, dense row metadata including Start/Due, Created/Updated age columns, and linked-object counts, board filter/search reuse, Table list filter and sort controls, checkbox/shift-range bulk selection, bulk archive/move/label/date actions, and list-column card moves through the top-of-list move IPC path.
- `app/board/plannerView.js` - Workspace-level Planner overlay with Calendar, This Week, Day, and Agenda views across currently open boards, all/current/custom board scope controls, Planner-local search/date/completed-card/board/active-board-label filters, local-day cursor reconciliation that preserves browsed periods, keyboard navigation for Planner search/filter controls, bottom-dock open/close behavior, and temporary Planner card-editor context that preserves the selected Kanban/Table board, filters, persisted selection, and Planner palette.
- `app/board/archiveBrowser.js` - Dedicated Archive modal UI, search-first archived card/list browsing with keyboard result navigation, detail-pane rendering, incremental result loading, and restore flows.
- `app/board/boardTabs.js` - Open-board tab session state (restore/add/close/reorder), last-known open/active board snapshot sync to main process, keyboard navigation/close behavior for visible tabs, responsive `N more` overflow for unbounded open boards, plus the shared safe board-switch helper used by tab clicks and the switcher.
- `app/board/boardSwitcher.js` - Quick board switcher overlay for `Cmd/Ctrl + K`, filtering and closing currently open boards and delegating selected board changes to the shared switch helper.
- `app/cards/createCardElement.js` - Card DOM rendering, compact start/due date metadata popover, task progress and linked-object badge display, list-item/card-title button semantics, and click behavior.
- `app/cards/processAddNewCard.js` - New card creation flow, including open-board targeting and optional create-and-open behavior.
- `app/cards/processAddNewList.js` - New list creation flow.
- `app/lists/listActionsPopover.js` - List action popover rendering for adding cards/lists, moving lists left/right, confirmed one-time due-date ordering, archiving cards/lists, keyboard option navigation, shortcut hints, and status announcements.
- `app/lists/createListElement.js` - List DOM rendering with labelled section/list semantics, sanitized rename, card DnD handling, returned-path in-place updates, and cross-list move lifecycle logging.
- `app/board/renderBoard.js` - Whole-board render using batched board snapshots, active Kanban/Table view dispatch, and Kanban list DnD handling through main-process transactional reorder.
- `app/board/openBoard.js` - Board open/init logic and starter content.
- `app/modals/closeAllModals.js` - Modal close logic + editor cleanup + conditional rerender + board interaction lock/unlock.
- `app/modals/toggleAddCardModal.js` - Add-card modal position/toggle.
- `app/modals/toggleAddListModal.js` - Add-list modal position/toggle.
- `app/modals/toggleAddCardToListModal.js` - Cross-list add-card modal toggle.
- `app/modals/toggleEditCardModal.js` - Card editor open/save/archive/duplicate logic, compact calendar-based card start/due metadata control, Created/Updated timestamp display, active-card top-of-list moves from the dropdown/directional controls, debounced + serialized saves, clean-editor reloads after external/MCP card edits, fresh duplicate lifecycle metadata, raw body URL detection/open controls, linked-object paperclip controls including inline URL/app-link entry, anchored Smart Card Action previews for title/summary/task-list/auto-label/smart-paste/due-date/attachment/custom/Quick output and read-only Question the Card answers plus a Smart Actions settings shortcut, Obsidian rename reconciliation between `linked_objects` and `related` wikilinks, missing-note status rendering with recreate/relink/remove actions, drag/drop local-file linking, Open With/Obsidian actions, and one task-line calendar control for start/due dates aligned from measured line coordinates.
- `app/listeners/window.js` - Keyboard shortcuts, menu/global-command listeners, Quick Add card modal wiring with board/list selection across open boards, workspace view switching, Planner toggle/view shortcut handling including all-open-board and current-board date-view scopes, Settings fallback handling, quick board switcher shortcut handling, color cycling, active-card move/archive shortcuts, active-editor closing for workspace-level shortcuts, and the `Cmd/Ctrl + /` helper modal behavior; keep `#modalKeyboardShortcuts` list in sync when adding/changing shortcuts.
- `app/init.js` - App bootstrap, folder picker handling, top-level event wiring, Obsidian-vault-required info modal controls, sponsorship modal triggers, external board-change auto-refresh sync, and the DST-safe local-day rollover lifecycle across midnight/focus/visibility/system-resume, including safe deferred board renders and open-editor date-status refreshes.
- `app/ui/colorSchemePicker.js` - Searchable, keyboard-accessible scheme combobox with explicit selection, live result counts, and dismissal without changing colors.
- `app/ui/theme.js` - App-wide Light/Dark/Auto preference, accessible clickable previews, live operating-system appearance following, legacy choice migration, keyboard toggle, OverType integration, and opt-in Omarchy palette handling.
- `app/ui/tooltips.js` - Lightweight custom tooltip engine (event delegation + mutation observer) using existing element label attributes.

## Shared/library code

- `shared/appSettingsSchema.js` - Pure app-settings defaults and normalizers shared by the main process and renderer bundle; the single source for appearance source, built-in Smart Card Action prompts, targets, and saved action order normalization.
- `shared/localDate.js` - Main/renderer shared local calendar-date formatting, strict local ISO-date parsing, and DST-safe next-local-midnight delay helpers.
- `lib/atomicFile.js` - Shared durable write helper that writes to a same-directory temp file, fsyncs, renames into place, and best-effort fsyncs the containing directory.
- `lib/boardSnapshot.js` - Main-process batched board reader used by renderer Kanban/Table/Planner views; returns list/card records, opt-in timestamps/task metadata/board settings, and per-card/list read errors.
- `lib/cardFrontmatter.js` - Card parse/normalize/read/write/update with legacy support, including `start` and `due` date normalization.
- `lib/cardLifecycle.js` - Shared card lifecycle metadata helper for `createdAt`, compact `activity` trails, archive frontmatter state, and moved/restored transitions.
- `lib/cardTimestamps.js` - Shared timestamp resolver for desktop reads, CLI card records/JSON output, and MCP card responses, preferring frontmatter/activity creation data and filesystem modification data.
- `lib/updateReleaseNotes.js` - Pure GitHub release-note extraction and HTML/Markdown-to-plain-text normalization for native updater dialogs, including entity decoding, link/markup removal, Downloads-section stripping, and post-normalization truncation.
- `lib/updateErrors.js` - Testable updater-error classification and native-dialog copy, including package-specific Ubuntu and Arch/Omarchy failures and invalid-download recovery.
- `lib/linuxPackageInstaller.js` - Safe Arch package validation/installation helper using `pacman -Qp` then `pkexec pacman -U`, deliberately without `pacman -Sy` fallback.
- `lib/omarchyTheme.js` - Canonical Omarchy active-theme path resolution, restricted TOML palette parsing, contrast-safe token derivation, and read status.
- `lib/releaseArtifactValidation.js` - Debian/ar and Pacman archive recognition, minimum release-artifact sizing, and SHA-512 helpers shared by runtime download checks and release validation.
- `lib/cardOrdering.js` - Shared transactional ordering helpers used by main-process/MCP restore and move flows to insert a card at the top, reorder cards in a list, perform stable due-date ordering, and reorder list directories while staging only changed entries and rolling back on failures.
- `lib/archive.js` - Atomic cross-list move activity plus destination metadata, archive/archive-list filesystem operations plus archive listing/detail/restore helpers and legacy archive fallback handling.
- `lib/boardLabels.js` - Board-level label/theme/workflow/External Published Calendar inclusion settings read/write/defaults/filter helpers (`board-settings.md`) plus legacy app-setting extraction for migration.
- `lib/boardDuplication.js` - Board folder duplication helper used by desktop Settings; copies board contents, assigns fresh copied-card IDs, refreshes copied Signboard metadata, rewrites internal `signboard://open-card` references, rewrites copied local linked-object paths, and resets copied managed Base state.
- `lib/appSettings.js` - App-wide tooltip/notification/appearance-source/Quick Add global shortcut/AI assistance and External Published Calendar JSON persistence under Electron `userData`, delegating defaults and normalization to `shared/appSettingsSchema.js`.
- `lib/aiTaskSuggestions.js` - Ollama `/api/tags` model-list inspection, chat request construction, response parsing, Smart Card Action output parsing including label references, due dates, linked-object attachment suggestions, read-only card-question answers, checklist task cleanup, and card-context prompt helpers for Card Editor Smart Card Actions.
- `lib/externalPublishedCalendar.js` - External Published Calendar event collection and iCalendar feed generation for card due dates and incomplete task due markers.
- `lib/obsidianIntegration.js` - Obsidian URI and Signboard deep-link helpers, flat card property normalization, Obsidian vault discovery, managed generated `Signboard Board.base` files with hash-based user-edit protection, linked-note creation/recreation, and linked-note wikilink resolution.
- `lib/importers/index.js` - Export surface for board importers.
- `lib/importers/shared.js` - Shared importer helpers for list/card creation, label reuse/creation, metadata section building, and markdown source discovery.
- `lib/importers/trello.js` - Trello JSON importer.
- `lib/importers/obsidian.js` - Obsidian importer covering `obsidian-kanban`, generic task scopes, and CardBoard snapshot imports.
- `lib/cardBodyEdits.js` - Shared Markdown body-edit helpers for replacing heading sections, inserting text below headings, and appending timestamped note list items.
- `lib/boardCreation.js` - Shared default board scaffolding for MCP and CLI-created boards, including default list folders and a starter card with normalized flat Signboard/Obsidian metadata.
- `lib/boardDiscovery.js` - Shared known-board discovery for MCP and CLI, including desktop trusted-root reads, last-known desktop open-board state reads, board-looking folder detection, and bounded allowed-root scans.
- `lib/mcpServer.js` - Headless MCP stdio server for agent access to board/list/card/settings/archive operations inside configured or desktop-trusted roots, safe board discovery/creation, archive browse/read/restore tools, Trello/Obsidian/Tasks.md imports, dry-run card writes, and timestamp/task metadata on card tools.
- `lib/cliApp.js` - CLI command parsing/output for `use`, `boards`, `lists`, `cards`, `archive`, `settings`, and path-based `import` commands, including board discovery/creation, card duplicate/template commands, `--start` writes, section/note card edits, dry-run previews, JSON timestamp/date output, and `--task-status open|any` for card due filtering.
- `lib/cliBoard.js` - CLI list/card filesystem operations, record loading, card duplication/template creation, section/note body edits, explicit label clearing, flat Signboard/Obsidian metadata normalization on create/edit/move writes, due/search/label filtering, start/task-date metadata output, and created/updated age sorting; overdue task filtering defaults to incomplete/open task markers unless callers pass `--task-status any`.
- `lib/cliInstall.js` - User-level CLI shim + shell profile installation; packaged shims run `app.asar/bin/signboard.js` under `ELECTRON_RUN_AS_NODE` instead of launching the desktop lifecycle.

## Scripts (`scripts/`)

- `scripts/test-frontmatter.js` - Node assertions for frontmatter behavior.
- `scripts/test-card-ordering.js` - Node assertions for transactional card/list reordering, stable due-date ordering, task-date fallback, rollback, and unchanged-entry avoidance.
- `scripts/test-board-labels.js` - Node assertions for board label settings defaults/migration/filter logic.
- `scripts/test-board-snapshot.js` - Node assertions for batched board snapshot list/card reads, task metadata, timestamps, board settings, and archive inclusion behavior.
- `scripts/test-board-duplication.js` - Node assertions for board folder duplication, copied-card ID refresh, internal Signboard link rewrites, linked-object path rewrites, and copied managed Base reset behavior.
- `scripts/test-app-settings.js` - Node assertions for app-wide settings persistence, including appearance/Omarchy source and AI settings, and one-time board-settings migration.
- `scripts/test-ai-task-suggestions.js` - Node assertions for Ollama model-list/chat request construction, Smart Card Action output parsing including label references, due dates, attachments, answers, and AI checklist suggestion cleanup without live network calls.
- `scripts/test-board-card-metadata.js` - Board card metadata rendering assertions (compact start/due ranges, labels, task badge behavior).
- `scripts/test-board-views.js` - Kanban/Table/Planner rendering and filter helper assertions.
- `scripts/test-card-timestamps.js` - Card timestamp normalization assertions for frontmatter, activity, and filesystem fallback behavior.
- `scripts/test-local-date.js` - Shared local-date parsing/formatting and ordinary/spring-forward/fall-back rollover timing assertions.
- `scripts/test-update-release-notes.js` - Windows-style GitHub HTML, Markdown, encoded markup, entity decoding, Downloads stripping, custom-tag/script removal, array metadata, fallback, and truncation coverage for updater dialog notes.
- `scripts/test-update-errors.js` - Linux package-manager and generic updater error presentation assertions.
- `scripts/test-linux-package-installer.js` - Pacman query/install command assertions, including protection against `pacman -Sy` fallback.
- `scripts/test-omarchy-theme.js` - Omarchy path, palette parsing, malformed input, platform no-op, and active-theme replacement assertions.
- `scripts/test-release-artifact-validation.js` - Valid, malformed, incomplete, and file-backed Debian/Pacman archive inspection assertions.
- `scripts/test-packaging-config.js` - Required electron-builder runtime-source glob validation, including `bin/**` and `shared/**`.
- `scripts/test-packaged-app-launch.js` - Isolated packaged-app smoke test that requires the packaged main process and renderer bridge to load before macOS distribution builds succeed.
- `scripts/test-archive.js` - Single-write move metadata, failed-write preservation, archive metadata, archive-browser data, restore flow, empty archived-list cleanup, and legacy archive fallback assertions.
- `scripts/test-due-notifications.js` - Due-notification assertions for task due item collection and notification body formatting.
- `scripts/test-external-published-calendar.js` - External Published Calendar assertions for ICS generation, completed-list skipping, checked-task skipping, and board opt-out.
- `scripts/test-import-trello.js` - Trello importer assertions for order, label reuse, archive routing, and metadata preservation.
- `scripts/test-import-obsidian.js` - Obsidian importer assertions for kanban/task/CardBoard cases, due conversion, and source-prefix naming.
- `scripts/test-obsidian-integration.js` - Obsidian outbound integration assertions for URI/deep-link helpers, flat card properties, managed generated Bases YAML, linked notes, and linked-note resolution.
- `scripts/test-obsidian-plugin.js` - Pure helper assertions for the optional Obsidian companion plugin.
- `scripts/test-task-list-parser.js` - Task checklist parser assertions (`completed/total` and task start/due date extraction).
- `scripts/migrate-legacy-cards.js` - Bulk migration to YAML frontmatter format.
- `scripts/notarize.js` - electron-builder `afterSign` notarization hook.
- `scripts/verify-release-assets.js` - Release checklist validator for updater metadata/assets across macOS/Windows/Linux, including artifact size, Debian/Pacman structure, packaged protocol registration, metadata size/SHA-512 integrity, and curated public-download guidance.
- `scripts/test-mcp-server.js` - MCP protocol smoke test across header + ndjson stdio transports, including board discovery, trusted-root config/resolution coverage, archive tool coverage, card task metadata assertions, import-tool coverage, and MCP documentation inventory parity.
- `scripts/test-cli.js` - Node CLI smoke test covering board discovery, list/card/archive flows, duplicate/template card commands, Signboard/Obsidian metadata normalization and legacy-card repair, section/note edits, dry-run previews, plus Trello/Obsidian imports.
- `scripts/test-desktop-cli.js` - Packaged-shim-style Electron Node-mode CLI smoke test, including board creation and import command routing.

## Playwright tests (`tests/playwright/`)

- `tests/playwright/signboard-smoke.spec.js` - Electron UI smoke tests for board rendering, shortcuts, drag/drop behavior, modals, board switching, Planner overlay behavior, archive, settings, and imports. Use the isolated Linux runner by default; local GUI runs require explicit permission and `npm run test:playwright:local`.
- `tests/playwright/helpers/fixtureBoard.js` - Temporary board fixture builder used by the Playwright smoke suite.

## Static assets (`static/`)

- `static/styles.css` - App styling, layout, theme tokens, modal/editor styles, keyboard-only focus affordances, reduced-motion/forced-colors rules, and card drag placeholder visuals.
- `static/vendor/*.js|*.css` - Vendored third-party libs:
  - SortableJS
  - Feather Icons
  - OverType
  - FDatepicker

## Build and packaging support

- `build/entitlements.mac.plist` - macOS hardened runtime entitlements.
- `dist/` - Build outputs and unpacked platform artifacts (generated).
- `board-settings.md` (runtime, per board folder) - Board settings frontmatter file for labels/color scheme/workflow/External Published Calendar inclusion data; legacy tooltip/notification fields are migrated to app settings and removed on rewrite.
- `app-settings.json` (runtime, Electron `userData`) - App-wide tooltip, notification, Quick Add global shortcut, AI assistance, and External Published Calendar preferences.

## Usually ignored for code tasks

- `.local/` and `output/` - Local research, QA reports, and agent handoff notes. Never commit or upload these records.
- `node_modules/` - Installed dependencies.
- `dist/` - Generated binaries/installers.
- `static/vendor/` - External vendored source (edit only when updating vendored libs).

## Codex doc maintenance rule

- When behavior, architecture, or tooling changes, update agent docs in the same change set:
  - `CODEX.md`
  - `AGENTS.md`
  - `docs/codex/PROJECT_CONTEXT.md`
  - `docs/codex/FILE_STRUCTURE.md`

- When user-facing behavior, setup, or CLI flows change, update release-facing docs in the same change set:
  - `readme.md`
  - `docs/README.md`
  - `docs/using-signboard.md`
  - `docs/signboard-cli.md`
  - `MCP_README.md` (when MCP setup or behavior changes)

## 1.7.3 maintenance support

- `lib/fileReadQueue.js` — shared bounded card/directory-read budget across simultaneous snapshots and CLI reads.
- `lib/allowedPaths.js` — canonical allowed-root and nested symlink validation for MCP/discovery.
- `lib/directoryRename.js` — explicit list/board rename reconciliation, workflow reference updates, and failure rollback.
- `lib/mcpLaunch.js`, `bin/signboard-mcp.js`, `bin/signboard-mcp-config.js` — standalone headless MCP runtime/configuration.
- `app/board/boardPan.js` — empty-background mouse panning with pointer and window-blur cleanup.
- `scripts/test-maintenance.js` — targeted storage, resource-limit, metadata, permissions, numbering, lookup, and MCP boundary regressions.
- `scripts/benchmark-maintenance.js` — paired source-operation measurements on pristine synthetic 100/1,000/5,000-card fixtures; six samples per operation/channel, with the first separated.
- `scripts/soak-maintenance.js` — bounded Linux packaged desktop/CLI reliability sessions using new disposable boards/profiles and resource/integrity reporting.
- `docs/codex/TESTING.md` — isolated validation, benchmark, build freshness, and soak rules; machine-specific instructions live in ignored `.local/codex/`.

- `docs/release-notes-1.7.3.md`: published 1.7.3 release notes and download links.

- `.github/workflows/release-windows.yml`: native Windows combined x64/ARM64 installer build, packaged desktop/CLI/MCP gate, and updater artifacts.

- `.github/workflows/release-linux.yml`: native x64/ARM64 packages plus isolated packaged desktop/CLI/MCP launch checks under Xvfb before artifact upload.
- `scripts/run-playwright.js`, `scripts/playwright-linux-worker.js`, and `scripts/playwright-safety.js` — isolated Linux test transport, private Xvfb execution, source manifests, and local-GUI opt-in guards. Linux dependency installation uses bundled Sharp/libvips rather than compiling against host libraries.
- `docs/codex/PLAYWRIGHT_TESTING.md` — remote Electron testing and explicit native Mac validation procedure.

- `scripts/test-board-theme-palettes.js`: validates the 42 contributed schemes, unique IDs, complete tokens, and 4.5:1 text/link/button contrast in Light and Dark.

- `lib/buildInfo.js`, `config/build-info.json`, and `scripts/{buildIdentity,stamp-build,verify-build-identity,test-build-info}.js` — shared build identity, atomic/locked stamping (`lib/fileTransaction.js`), cross-platform packaging validation, About/CLI reporting, and regressions.

- `docs/file-format.md` — public board/card format, managed metadata, backups, restore, and sync guidance.
- `docs/codex/README.md` — contributor documentation entry point and local/public scope.

## 1.7.5 maintenance coverage

- `scripts/test-cli.js` — protocol URL versus CLI argument classification, including direct Windows-style launches.
- `tests/playwright/signboard-smoke.spec.js` — filtered same-list/cross-list dragging, hidden-card order and content, completed-list visibility, and cold/second-instance protocol delivery.
- `.github/workflows/maintenance-tests.yml` — Linux Node/full Electron regressions on Xvfb plus focused native Windows protocol/drag regressions.
- `docs/releases/1.7.5.md` — 1.7.5 release notes.

## CLI/MCP parity

- `lib/cliBoard.js` — shared reference matchers let bulk ordering reuse one inventory; exact filenames/IDs require no card body reads.
- `lib/automation.js` — shared validation and operations for board relocation/duplication, complete-order requests, and CLI settings patches.
- `lib/cardOrdering.js` — transactional card/list reordering, with completed-list settings remapped before a successful list-order commit and directory rollback if that write fails.
- `scripts/test-automation-parity.js` — end-to-end CLI/MCP archive/restore, search/pagination, settings, rename/move, duplication/link identity, ordering, read-only, and allowed-root workflows on disposable boards.
- `docs/automation.md` — public capability matrix, CLI examples, MCP query/ordering contracts, and settings patch semantics.

## List ordering recovery

- `lib/listOrderRecovery.js` — list-order locking, bounded rename retries, and validation and archival of settled recovery records. The list action tests cover failed cleanup and conflicts. The Electron suite checks inserting and moving a list on an affected board.
- `scripts/test-list-actions.js` — real-filesystem renderer action regressions for insertion and left/right moves, staging/final failures, retries, card/settings preservation, and incomplete recovery. Run with `npm run test:list-actions`.

## Windows editor path coverage

- `app/modals/toggleEditCardModal.js` — separator-aware list lookup for editor moves and UNC/drive-root-preserving linked-note picker parents.
- `scripts/test-editor-paths.js` — actual renderer handlers exercised with POSIX, Windows, mixed-separator, and UNC paths, including repeat moves, boundary no-ops, failures, and picker roots.
- `tests/playwright/signboard-smoke.spec.js` — native editor dropdown/arrow/shortcut moves and saving after repeated moves; included in Windows maintenance CI alongside Table list moves.
- `app/init.js` — defers external board refresh during Table bulk-menu edits; refresh resumes through the existing pending-watch lifecycle after the menu closes.
- `scripts/test-board-refresh.js` — token IPC/drop races, pending external refresh preservation, bulk-menu guards, and overlapping/failed drop cleanup.

Windows maintenance CI runs the full Electron suite plus storage, archive, board duplication, import, Obsidian, CLI/MCP, and updater helper regressions on a disposable native Windows runner. Keep coverage aligned with Linux instead of restricting Windows to selected test titles.

The renderer filename sanitizer also creates list folders. Sanitize the entire input before separating an extension so punctuation after a period cannot create Windows-invalid paths. `test:list-actions` loads the real sanitizer; the Electron suite covers dotted list names.

`lib/directoryRename.js` allows case-only renames only when filesystem entry identities match; keep unrelated-destination rejection and metadata rollback intact. CLI list renames share that check. Planner filter menus constrain their height on open, content changes, and resize, with scrolling for all labels and Clear filters. Maintenance/Electron regressions cover both behaviors.

Linux CI installs only the required Xvfb/Openbox dependencies, with bounded network retries and timeouts.

Editor archive actions share one pending promise through final modal cleanup. Other modal transitions wait for it; archive cleanup bypasses its own wait. Preserve failure cleanup, duplicate-request handling, and the delayed-archive Electron regression.

App settings save responses reconcile against the submitted snapshot: preserve newer renderer edits while accepting server-generated values for unchanged fields. Keep the deferred-save regression in `test:app-settings` and Smart Actions Electron coverage aligned.

## 1.7.9 speed and reliability coverage

- `lib/fileTransaction.js` handles exclusive writes and recovery. `test:speed-reliability` simulates sharing violations, replacement locks, contention and recovery after persistent cleanup failures.
- `scripts/test-filesystem-reliability.js` covers saves overlapping card and list moves, multiple processes, stale paths, replacement locks, interrupted writes and archive cleanup.

- `scripts/test-speed-reliability.js` (`npm run test:speed-reliability`) — focused regressions for dot-entry exclusion, BOM/parse-error protection, `fileTransaction` stale `.reap` recovery, Linux zero-birthtime fallback, `insertCardFileAtTop` unchanged-entry skipping, `.DS_Store` archive cleanup & `--as` validation, duplication whitespace/lock filtering, CLI card-ID fast lookup & boolean flags, MCP split-chunk framing/EOF drain/Windows path body preservation, Obsidian Kanban settings stripping, UTF-8 ICS line folding, async Arch Pacman installation, and Linux direct-`exec` CLI shims.
- `scripts/test-snapshot-reuse.js` (`npm run test:snapshot-reuse`) - Board snapshots re-read new, same-size, replaced, renamed and unreadable cards, and skip lists the caller already holds.
- `lib/yamlFrontmatter.js` matches the first closing fence for cards, board settings, list ordering, and directory renames. See `test:frontmatter` and `test:board-labels`.
- `test:speed-reliability` covers missing sources, invalid combined edits and rollback after save failures. `test:archive` checks failed restores and `test:mcp` checks that updates acquire the card lock.
- `lib/cardOrdering.js` exports `listCardFiles` and `isCardFileEntry` for CLI and MCP inventory. `test:automation-parity` checks sidecars and rename counts across both interfaces. `test:cli-install` covers linked profiles and wrappers. `test:speed-reliability` checks discovery depth and overlap, user `.tmp` files and mixed MCP line breaks.
- `app/modals/toggleEditCardModal.js` configures OverType inline code escaping at load time. `static/styles.css` controls emphasis in edit mode. The Electron editor regressions cover typing, safe display and reopening saved notes.
