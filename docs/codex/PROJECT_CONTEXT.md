# Signboard Project Context

Electron is pinned to 45.2.1 (Chromium 156.0.8078.75). Development requires Node.js 22.12 or later; packaged macOS apps require macOS 13 or later. The isolated Linux test runner installs the Electron binary before marking its dependency cache ready.

## What this app is
Signboard is a local-first board app built with Electron and plain JavaScript. Boards render as Kanban by default and can switch to a board-scoped Table view; Calendar, This Week, Day, and Agenda dated workflows live in the workspace-level Planner overlay.

- A board is a folder on disk.
- Lists are subdirectories inside that board folder.
- Cards are Markdown files in each list directory.
- Board-level settings are stored in `board-settings.md` at the board root, including labels, color scheme data, completed-list workflow rules, and whether the board participates in External Published Calendar.
- App-level tooltip, notification, appearance source, Quick Add global shortcut, AI assistance/Ollama, and External Published Calendar settings are stored in `app-settings.json` under Electron `userData`.
- Obsidian integration is outbound and file-native: boards can live inside a vault, cards gain flat Obsidian-friendly properties on create/write/move, managed `Signboard Board.base` files are auto-created/updated for boards inside detected vaults unless the user customizes them, and board activation may ensure that Base without rewriting card Markdown; full metadata reconciliation is reserved for imports, board moves, and explicit Base actions. Vault-only card actions can write linked notes in the board root, non-vault linked-note/Base actions show an info modal, legacy `related` Obsidian wikilinks remain readable, structured `linked_objects` render as removable chips for notes/files/folders/URLs/app links/Signboard links, Obsidian-note chips prefer the current `related` wikilink name/open/status/recreate target when Obsidian renames notes, missing Obsidian notes remain linked until the user recreates, relinks, or removes them, Kanban/Table views show linked-object counts, local files can be linked by dragging them onto the card editor, `signboard://open-card?id=...` deep links resolve only through trusted board roots, and `signboard://open-board?path=...` opens validated vault-contained board folders after user confirmation.
- The optional Obsidian companion plugin source lives in `obsidian-plugin/`; it can open/copy Signboard links, attach active notes to cards, ask before removing links to deleted notes, handle `obsidian://signboard?...`, and convert a non-root Obsidian folder into a Signboard board after warning the user.
- Card metadata is stored in YAML frontmatter (with legacy parser support).
- Desktop card reads, CLI JSON card output, and MCP card tool responses expose normalized timestamps in addition to frontmatter/body. `timestamps.createdAt` prefers `createdAt` frontmatter, then a `created` activity entry, then filesystem birth/ctime/mtime for legacy cards; `timestamps.updatedAt` comes from filesystem modification time. CLI card listing also supports age-oriented sort keys for updated/created oldest/newest.
- Task checklist lines in card bodies can store task due markers with `(due: YYYY-MM-DD)`.

## Local development records

Research notes, QA reports, machine-specific release records, and agent handoff instructions belong in ignored `.local/` or `output/` paths on the developer’s computer. Do not commit or upload them. Keep public documentation focused on the product and reusable development workflows.

## Runtime Architecture

### Main Process
File: `main.js`

- Creates a single `BrowserWindow` and loads `index.html`.
- Supports a headless MCP server mode when launched with `--mcp-server` (no window created).
- Supports `--mcp-config` mode to print MCP client config JSON and exit.
- MCP board-scoped tools use the union of `SIGNBOARD_MCP_ALLOWED_ROOTS` and the desktop app's trusted board roots from `trusted-board-roots.json`; with neither source configured, only non-board config/listing tools are usable. `signboard_list_boards` is the preferred agent entrypoint for discovering usable board roots because it reports desktop-open/active state, desktop-trusted roots, and bounded allowed-root scan matches.
- MCP board-name resolution searches within allowed roots and also matches an allowed root directory itself, so a trusted board root can be either a parent folder or the board folder.
- Registers IPC handler `choose-directory` to open native folder picker.
- Registers IPC handler `pick-import-sources` to open native file/directory pickers for Trello JSON and Obsidian markdown/vault sources.
- Registers IPC handler `check-for-updates` for renderer-triggered manual update checks.
- Registers the `signboard://` protocol in desktop mode, resolves `open-card` links by scanning trusted board roots for matching card IDs, and resolves `open-board` links only for board-looking folders inside an Obsidian vault after prompting before adding a new trusted root.
- Packaged builds also declare the `signboard://` scheme in electron-builder configuration so Linux desktop entries and other installers register deep links outside the running app.
- Builds a native app menu with board view, Settings, theme, and `Check for Updates...` actions, and validates/rebuilds it on focus if required Signboard actions are missing.
- Registers the optional app-level Quick Add global shortcut with Electron `globalShortcut` while Signboard is running; the shortcut focuses the main window and opens the same renderer Quick Add card modal as `Cmd/Ctrl + N`.
- Handles opt-in Smart Card Actions by reading app-level Ollama settings and action prompts, verifying/listing local models through Ollama `/api/tags`, and calling the configured Ollama `/api/chat` endpoint through `lib/aiTaskSuggestions.js` for title, summary, task-list, auto-label, smart-paste, due-date, attachment, custom, one-off Quick Smart Actions, and read-only Question the Card answers.
- Supplies Smart Card Actions with the user's current local calendar date through `shared/localDate.js`, rather than deriving it from UTC.
- Runs the opt-in External Published Calendar HTTP server on `127.0.0.1:<port>` while enabled, protected by a stable per-install token in the subscription URL.
- Help menu includes `Copy MCP Config` to copy a ready-to-paste Signboard MCP JSON snippet.
- In unpackaged/dev mode, Help menu includes `Preview Update Available...` and `Preview Update Ready...` to test updater dialogs without downloading/installing.
- Uses `electron-updater` against GitHub Releases for automatic and manual update checks.
- Handles renderer freeze/crash resilience with an unresponsive recovery dialog and renderer crash auto-recreate.
- Shows native update dialogs with readable plain-text release notes, changelog links, remind-later, and install/relaunch actions. `lib/updateReleaseNotes.js` normalizes GitHub HTML or Markdown, decodes entities, removes markup/link targets and the Downloads section, then truncates the result for the native dialog.
- Before invoking a privileged Linux package installer, validates downloaded `.deb` files structurally and recognizes `.pacman` archives. Arch/Omarchy updates additionally pass `pacman -Qp` and install only through `pkexec pacman -U`; Signboard does not use electron-updater's unsafe `pacman -Sy` retry. Invalid downloads and package-manager failures leave the current app untouched, show package-specific recovery, and offer Downloads.
- On Linux, detects the canonical active Omarchy `current/theme/colors.toml` and sibling `current/theme.name`, watches their parent directory for atomic replacement, refreshes on focus, and sends validated palette changes to the renderer. Other platforms and Linux desktops without Omarchy remain no-ops.
- Persists remind-later per version in `update-preferences.json` under Electron `userData`.
- Uses `preload.js` as a thin renderer bridge into main-process IPC.
- Owns renderer right-click text editing context menus through the `webContents` `context-menu` event, covering editable fields such as the card title and OverType notes editor; context-menu popup creation is deferred one tick so AppKit can finish native menu tracking before window layout changes.
- Forwards Electron `powerMonitor` system-resume events to the renderer so date-dependent UI can catch up after sleep.
- Owns trusted board-root persistence, board path validation, and external board filesystem watchers.
- Owns batched board snapshot reads through `lib/boardSnapshot.js`, returning list/card records plus optional timestamps, task metadata, board settings, and per-entry read errors for renderer Kanban/Table/Planner views.
- Owns explicit board import operations for Trello, Obsidian, and Tasks.md; renderer code passes tokenized selections and the main process performs all external file reads and board writes.
- Owns outbound Obsidian operations through `lib/obsidianIntegration.js`: containing-vault detection, Obsidian URI construction, default-app opening, managed generated Bases files, linked note creation, inbox note appends, and Signboard deep-link copying/resolution.
- Owns archive browse/read/restore operations through `lib/archive.js`; renderer code never scans or restores archive contents directly.
- Owns adjacent-card top-of-list moves through `moveCardToTop`, backed by `lib/cardOrdering.js`.
- Owns transactional card/list drag reorder through `reorderCardsInList` and `reorderLists`, backed by `lib/cardOrdering.js` staging/rollback helpers instead of renderer-side multi-rename loops.
- Owns the confirmed list-menu one-time due-date reorder through `orderCardsByDueDate`, using the same transactional ordering helper. Card due dates take precedence, earliest incomplete task due dates are the fallback, and stable ordering keeps ties and undated cards in their prior relative order.
- Owns board duplication through `lib/boardDuplication.js`; renderer code supplies a tokenized destination folder selection and the main process copies the board, refreshes copied card IDs/metadata, resets copied managed Base state, and trusts the new board root.
- In MCP mode, starts `lib/mcpServer.js`, passes desktop trusted board roots plus the last synced desktop open-board state into it, and communicates over stdio using MCP JSON-RPC framing.
- MCP stdio transport supports both `Content-Length` framing and newline-delimited JSON-RPC for client compatibility.
- Source checkouts also expose a Node CLI at `bin/signboard.js` for direct terminal board/list/card/archive management.
- The packaged Electron executable still recognizes `boards ...`, `lists ...`, `cards ...`, `archive ...`, `settings ...`, and `import ...` CLI invocations through `main.js`, but installed CLI shims should use Electron Node mode instead of initializing the desktop lifecycle.
- Help menu includes `Install Signboard CLI` on macOS/Linux, which installs a per-user shim and PATH profile block; packaged shims run `app.asar/bin/signboard.js` under `ELECTRON_RUN_AS_NODE` so terminal CLI calls do not initialize the desktop app lifecycle.
- Security-related window settings are:
  - `contextIsolation: true`
  - `nodeIntegration: false`
  - `sandbox: true`

### Preload Bridge
File: `preload.js`

- Exposes `window.board`, `window.chooser`, and `window.electronAPI`.
- `window.electronAPI` includes external-link opening, clipboard text copying, manual update checks, app settings reads/writes, Smart Card Actions, Ollama model inspection, Quick Add global shortcut status, one-time migration from legacy board-level tooltip/notification settings, and main-process-triggered renderer events such as workspace view switching, Quick Add, Omarchy theme replacement, and system resume.
- `window.electronAPI.onOpenSignboardCardLink(...)` lets `main.js` hand resolved `signboard://open-card` links to the renderer, which switches to the board and opens the normal card editor. `window.electronAPI.onOpenSignboardBoardLink(...)` switches to a board opened through `signboard://open-board`.
- Proxies board operations to `main.js` over `ipcRenderer.invoke(...)`.
- Does not use Node filesystem APIs directly.
- Archive browsing uses preload bridge methods (`listArchiveEntries`, `readArchiveEntry`, `restoreArchivedCard`, `restoreArchivedList`) backed by the same trusted-board gate as normal board operations.
- Adjacent-card moves from renderer shortcuts use preload method `moveCardToTop`, which validates source/target paths in `main.js` and inserts the card at the top of the target list through `lib/cardOrdering.js`.
- `window.chooser.pickImportSources(...)` returns tokenized external file/directory selections for import flows, and `window.board.importTrello(...)` / `window.board.importObsidian(...)` / `window.board.importTasksMd(...)` invoke the main-process importers. Board duplication also uses tokenized directory selections through `window.board.duplicateBoard(...)`. `window.chooser.linkDroppedObjects(...)` extracts OS drag/drop file paths in preload using Electron `webUtils.getPathForFile` and forwards them to main-process linked-object validation.
- Still exposes board watch helpers (`startBoardWatch`, `stopBoardWatch`, `getBoardWatchToken`), but the watcher implementation now lives in `main.js`.

### Renderer
Files: `index.html`, `app/signboard.js` (generated), source modules in `app/**`, shared renderer schema in `shared/appSettingsSchema.js`

- UI is vanilla HTML/CSS/JS.
- `index.html` loads vendored libraries and `app/signboard.js` with `defer`.
- The bottom Planner/Kanban/Table workspace dock and Planner overlay markup live in `index.html`; Planner covers the board header/tabs while open and is hidden when no boards are open.
- `app/signboard.js` is concatenated from source modules and shared renderer schema by `buildjs.sh`.
- Settings groups app-level controls into General, Notifications, and Smart Actions panels. Appearance shows an opt-in `Follow Omarchy theme` source only when Omarchy is detected; it follows active palette replacements, while manual light/dark mode opts out and non-default board schemes remain overrides. The Smart Actions panel owns AI assistance, Ollama verification/model selection, disabled/setup state, and drag-reorderable accordion Smart Card Action customization; new custom actions appear at the top of the list and can be expanded to edit label, target, and prompt text. Custom targets are Title, Labels, Content, Due Dates, and Attachments; Content appends Markdown rather than replacing notes. Quick Smart Action is a reorderable built-in with no stored prompt and collects one-off prompt/target input in the card editor. Question the Card is a reorderable built-in with no stored prompt or target selector; it collects a one-off question, sends card context including a compact markdown-file snapshot, and renders a read-only answer with a fresh follow-up prompt without storing chat history. Generated task-list quantity is controlled by the task-list prompt text rather than a separate app setting. Shared app-settings defaults and normalizers, including appearance source, built-in Smart Card Action prompts, targets, and saved action order, live in `shared/appSettingsSchema.js` and are consumed by both `lib/appSettings.js` and `app/appSettings.js`. Current-board settings are ordered General, Labels, Appearance, Workflow, Obsidian, and Import; board General owns board rename/move/duplicate actions, with import summary/warning rendering in the existing settings modal.
- The shared Obsidian-vault-required info modal lives in `index.html` and is controlled from `app/init.js`; linked-note creation and Base generation use it when the active board is not inside a detected vault.
- The sponsorship modal is available from the Board menu "Sponsor" item, About modal, and a fixed bottom-right "Sponsor" pill that hides on compact windows so it does not cover lists and can be dismissed locally.
- The Board menu now opens a dedicated Archive browser modal; Archive remains hidden from normal board rendering and is not a fourth board view.
- The quick board switcher is a top-center renderer overlay opened with `Cmd/Ctrl + K`; it searches all currently open boards, supports closing boards, and switches through the same safe board transition helper as tab and overflow-tab clicks.

## Data Model and Naming Conventions

### Board
- `window.boardRoot` is the absolute board path with trailing slash.
- Open board tabs are persisted in `localStorage.openBoardPaths` without a hard count limit; active/open board state is also mirrored to `open-boards.json` under Electron `userData` for MCP/CLI board discovery, and the visible tab strip collapses excess tabs behind an `N more` control.
- Active board root is persisted in `localStorage.activeBoardPath` and mirrored in legacy `localStorage.boardPath` for backward compatibility.
- `board-settings.md` is auto-created with default label definitions when missing; legacy tooltip/notification keys are read for app-settings migration and removed on rewrite; board-level External Published Calendar inclusion defaults on and only serializes when disabled.
- Imports are additive only: they create new lists/cards in the current board and never modify external source files.

### List directories
- Pattern: `NNN-<list-name>-<suffix>`
- Default starter lists use suffix `-stock`.
- Archive list is always `XXX-Archive` and hidden from normal board rendering.
- Empty desktop-created and MCP-created boards seed the same `👋 Start Here` card, including current workflow hints and generated upcoming checklist due-date examples.

### Card files
- Pattern: `NNN-<slug>-<rand5>.md`
- File content format written by app:
  - YAML frontmatter (`title`, optional `start`/`due`, optional `labels`, unknown keys preserved)
  - Markdown body
- Card `labels` frontmatter stores board label ids (e.g. `labels: ["label-1"]`).
- Card writes add flat Obsidian-friendly properties for cards inside list directories: `title`, `status`, `signboard_id`, `signboard_board`, `signboard_list`, `signboard_uri`, optional legacy `related` links, and optional structured `linked_objects`. The card file suffix is preferred for `signboard_id` so duplicated cards do not inherit another card's deep-link identity.
- New cards created through current app flows now also carry:
  - `createdAt` (ISO timestamp)
  - `activity` (compact lifecycle entries only: `created`, `moved-list`, `archived`, `restored`)
- Archived cards temporarily carry an `archive` object in frontmatter while they remain archived:
  - `archivedAt`
  - `originalListDirectoryName`
  - `originalListDisplayName`
  - `archiveContainerType` (`standalone-card` or `archived-list`)

### Archived list metadata
- Archived list directories may contain a hidden sidecar file: `.signboard-archive.json`
- The sidecar stores only lightweight recovery metadata:
  - original list directory/display name
  - archived timestamp
  - compact list lifecycle activity
- Restored lists keep that sidecar so future archive/restore cycles retain lightweight history without a full event log.

### Task checklist lines (in card body markdown)

- Checkbox items are parsed from markdown list entries such as:
  - `- [ ]`
  - `- [x]`, `- [X]`
  - spaced variants like `- [x ]`, `- [ x]`, `- [ x ]`
- Task date markers are recognized at the start of task content:
  - `(start: YYYY-MM-DD)` or `(scheduled: YYYY-MM-DD)`
  - `(due: YYYY-MM-DD)`
- Task list summary is always computed as:
  - `completed/total` where `total` includes completed and incomplete checklist items.

## Core User Flows (Where the behavior lives)

### App init and board open
- `app/init.js`:
  - Initializes board tab controls in the header.
  - Restores previous board tab session from localStorage.
  - Re-authorizes restored boards through the main-process trusted-board gate before rendering.
  - Hooks global click handling and top-level modal triggers.
  - Initializes board label toolbar/settings controls.
  - Initializes board search input for live filtering.
  - Initializes app settings, including one-time migration from the left-most open board's legacy settings values.
  - Initializes Planner controls for the bottom workspace dock, overlay, Planner search/filter popover, and Planner view tabs.
  - Runs an external-change sync loop that watches active board files, re-renders after external updates (for example MCP card moves), and refreshes an unchanged open card editor after external/MCP card edits.
  - Runs a DST-safe local-day rollover timer and rechecks on focus, visibility, and system resume. A changed day refreshes Planner, active board date filters/styling and Table ages, open-editor date status, and due notifications without a renderer reload.
  - Calls directory chooser and `openBoard`.
- `app/board/boardTabs.js`:
  - Manages board tabs (add/open/close/reorder + active tab persistence) with responsive overflow into an `N more` switcher entry.
  - Supports keyboard movement across visible board tabs with arrows, `Home`, and `End`; focused board tabs close with `Delete` / `Backspace`.
  - Provides the shared safe board-switch helper used by both board tabs and the quick switcher.
- `app/board/openBoard.js`:
  - Creates starter lists/cards when board folder is empty.
  - Sets `window.boardRoot` and renders only the active board.
  - Uses `Open Board` for the folder picker label.
  - No longer performs any implicit Trello import during board open; imports are settings-driven only.

### Rendering board/lists/cards
- `app/board/renderBoard.js`:
  - Reads list metadata and renders the active board view.
  - Renders Kanban columns by default.
  - Kanban and Planner use estimated sizes for off-screen cards. Keyboard focus realigns the destination as nearby cards acquire their actual heights. Repeated Feather icons are cloned from parsed templates.
  - Renders the board-scoped Table view for dense card scanning and bulk management.
  - Enables list drag-and-drop reorder in Kanban.
  - Uses the batched `readBoardSnapshot` IPC path through `app/board/boardSnapshot.js` so normal rendering gets lists and parsed cards with one main-process operation; heavier fields such as timestamps, task item detail, and board settings are requested only by the views that need them.
  - Loads board label definitions and temporary filter state before rendering cards.
- `app/board/tableView.js`:
  - Renders active-board cards in board/list order as a dense table.
  - Loads rows in batches of 80 on scroll or forward keyboard navigation. Each batch moves the observer to the new last row. Last-row jumps and backward wraparound load the remaining rows. Counts, sorting and selection use the entire filtered result.
  - Shows `Start`, `Due`, `Updated`, `Created`, and linked-object count columns plus compact list-filter and sort controls.
  - Supports visible-row checkbox selection, shift-range selection after a row checkbox is selected, and bulk actions for archive, move-to-list, add/remove labels, set/clear start dates, and set/clear due dates.
  - Reuses board search, label filters, Today/Overdue/next-range date filters, task progress badges, linked-object counts, and completed-list workflow handling.
  - Moves a card to another list through the row list dropdown by calling the same top-of-list move IPC path as the card editor.
  - Defers row list dropdown DOM updates until macOS native menu tracking has settled.
- `app/board/archiveBrowser.js`:
  - Opens the dedicated Archive modal from the Board menu.
  - Lists archived cards and archived lists with search-first filtering, incremental result rendering, and a detail pane.
  - Lets keyboard users move from archive search into results, move between results with arrows, return to search with `Esc`, and clear archive search with `Esc` from the search field.
  - Reads archive entry detail lazily over preload IPC.
  - Restores cards through an explicit destination-list picker and restores archived lists back into the board root with rename-on-collision handling.
- `app/board/boardSwitcher.js`:
  - Opens the `Cmd/Ctrl + K` board switcher overlay.
  - Filters currently open boards by visible board name, highlights autocomplete results, closes open boards from result rows, and delegates switching to the shared board switch helper.
- `app/board/boardViews.js`:
  - Owns shared Kanban/Planner temporal helpers such as calendar math, week math, card collection, open task start/due date placement, and temporal card rendering.
  - Owns workspace-facing Planner/Kanban/Table dock state, direct view transitions, and board-facing Kanban/Table view state.
  - Shows task progress badges and source-list/source-board pills on temporal cards, tinting source-board pills from each board's color scheme when available.
- `app/board/plannerView.js`:
  - Owns the workspace Planner overlay opened from the bottom dock or `Cmd/Ctrl + Shift + P`.
  - Scopes Planner data to currently open board tabs only and defaults to all open boards.
  - Offers quick `All Boards` and `Current Board` scope controls plus custom board selection in the filter menu.
  - Renders Planner Calendar, This Week, Day, and Agenda views from card start/due dates and incomplete task-level start/due markers.
  - Uses Planner-local search plus `Today` / `Overdue` / next-range date filters, completed-card visibility, and open-board filters; label filters appear only when scoped to the active board.
  - Lets keyboard users move from Planner search into visible Planner cards, move between cards with arrows, return to search with `Esc`, and traverse the Planner filter popover with arrows.
  - Hides cards from completed workflow lists by default while preserving their due-date metadata; the Planner filter menu can show completed dated cards when needed.
  - Opens Planner cards through temporary board context for the normal editor; closing restores the original board and filters without changing the persisted selection.
  - Uses the selected Kanban/Table board palette in Planner, while tinting source pills from each card’s own board. Foreign-card editing preserves the original board, filters, and Planner palette.
  - Advances Calendar/This Week/Day cursors after a local-day rollover only when they represented the previously current month/week/day, preserving deliberately browsed historical or future periods.
- `app/lists/createListElement.js`:
  - Builds list UI, add-card button, list rename behavior, and labelled section/list semantics for assistive technology.
  - Enables card drag-and-drop reorder and cross-list move.
  - Uses shared Sortable card drag options from `app/utilities/cardDragTilt.js`; the visible ghost placeholder is an empty drop slot rather than a readable duplicate card.
  - Sanitizes list names before filesystem rename.
  - Builds card DOM for a list concurrently to reduce list render time.
  - Delegates card drag/drop filesystem ordering to main-process transactional reorder helpers, which record `moved-list` lifecycle events only for real cross-list card moves, not same-list reindexing.
- `app/lists/listActionsPopover.js`:
  - Renders native button actions for adding cards/lists, moving lists left/right, performing a confirmed one-time due-date reorder, and archiving cards/lists.
  - Keeps the popover labelled, focuses the first enabled action on open, supports arrow-key / `Home` / `End` / `Esc` option navigation, and announces completed list actions through the shared live status helper.
- `app/cards/createCardElement.js`:
  - Reads card frontmatter/body preview.
  - Computes task summary + task start/due dates from card body checklist lines.
  - Shows card-level start/due dates through one compact Dates metadata control and body-level popover.
  - Shows task progress badge on board cards.
  - Shows linked-object count badges on board cards.
  - Shows label chips and a tag-icon picker on each card.
  - Hides cards that do not match the active label filter or search query.
  - Renders each card as a list item with a native button title so cards can be opened by keyboard and announced with stable labels.
- `app/board/boardLabels.js`:
  - Owns board label state in the renderer.
  - Renders the header filter dropdown with mutually exclusive `Today` / `Overdue` / next-range date filters plus multi-select OR label filters.
  - Keeps the header filter popover, card label popover, and Settings section nav keyboard-operable with arrow keys, `Home`, `End`, and opener focus restoration on popover `Esc`.
  - Provides a card-label popover gear shortcut that opens the board's Labels settings panel.
  - Evaluates date filters from card start/due dates and incomplete task start/due markers, ignoring completed task date markers.
  - Combines date filters, label filters, and board search with AND logic when determining visibility.
  - Owns board workflow settings for completed-list auto-detection, ignored auto-detected lists, and manual completed-list selection.
  - Keeps filter state temporary only; opening or switching boards resets the active date + label filters.
  - Keeps the filter toolbar button icon-only and applies an accent-tinted active state when any filter is set; active summary text lives in tooltip/ARIA copy.
  - Handles card label popovers with inline label creation and a Labels settings shortcut, new-card label selection, Settings modal board panels, and the board import UI/actions.
  - Persists board labels through preload APIs.
- `app/board/boardPan.js`:
  - Pans the board horizontally when a primary mouse drag starts on the empty board surface.
  - Ignores drags that begin on a list or card so Sortable list/card reordering is unchanged.
  - Captures the pointer on the board, so a drag keeps scrolling after the cursor leaves the board area.
  - Marks the board with `board-panning` during the drag for the grabbing cursor and text-selection suppression.
- `app/board/boardSearch.js`:
  - Stores the current search query/tokens.
  - Debounces live search renders for title/body filtering.
  - Lets keyboard users move from the search field into visible card result buttons with `Enter` / arrow keys, move between results with arrows, return to search with `Esc`, and clear search with `Esc` from the search field.

### Add/edit card and list
- `app/cards/processAddNewCard.js` and `app/cards/processAddNewList.js`:
  - Generate numbered filenames/directories and create on disk.
  - Quick Add card submissions can target any currently open/trusted board, request opening the created card immediately with the notes field focused, and switch to the target board first when `Shift + Enter` creates a card outside the active board.
- `app/modals/toggleEditCardModal.js`:
  - Loads card into OverType editor.
  - Displays and edits card-level start/due dates from frontmatter with one compact calendar-based Dates control and shared two-field popover.
  - Displays quiet `Created` and `Updated` card timestamps from the normalized desktop read metadata.
  - Saves title/body/frontmatter through `window.board.writeCard`.
  - Debounces editor body writes and serializes save order to prevent stale overwrite races.
  - Tracks the clean on-disk editor state so external/MCP updates can reload an open card editor when the user has no local edits in progress.
  - Relies on the main-process renderer context menu for native right-click cut/copy/paste/select-all in editable title/body fields.
  - Detects raw `http(s)`/`www` URLs in the body without rewriting Markdown, visually marks them in the OverType preview, and opens them through `window.electronAPI.openExternal` from the inline open button or Cmd/Ctrl-click.
  - Moves active cards to selected/adjacent lists from the list dropdown, arrow action, and keyboard shortcuts by calling the main-process `moveCardToTop` IPC path, which inserts at the top of the destination list.
  - Defers list-dropdown moves until macOS native menu tracking has settled before disabling controls or refreshing editor state.
  - Renders one task-line calendar control at the start of each parsed checklist line for editing that task's start/due dates.
  - Uses measured textarea line-start coordinates for control placement so wrapped lines do not drift button positions.
  - Handles date pickers, labels picker, linked-object paperclip menu, local-file drag/drop linking, Smart Card Action previews for titles/summaries/task lists/auto-label/smart-paste/due-date/attachment/custom/Quick output, read-only Question the Card answers, the Smart Actions settings shortcut, the anchored Smart Actions popover, duplicate, archive, and Open With actions.
  - The Open With menu covers default-app file actions and copied Signboard links for every board; Obsidian open/URI actions are shown only when the card is inside a detected vault.
  - Card duplication now resets archive/lifecycle fields and seeds a fresh `created` event.
- `app/utilities/taskList.js`:
  - Parses checklist items from card markdown body.
  - Computes task summary (`total`, `completed`, `remaining`) and task start/due date sets.
  - Creates task progress badge elements and updates task-line start/due markers by line index.
- `app/utilities/dueNotifications.js`:
  - Collects due items from both card-level due dates and incomplete task-level due markers, skipping cards in completed workflow lists.
  - Builds notification body text that includes board/card title and task summary text for task due items.
- `app/utilities/accessibility.js`:
  - Owns shared modal show/hide accessibility behavior, including `aria-hidden`, focus restoration, focus trapping, and temporary background inert state.
  - Body-level popovers that belong to an active modal use `data-sb-modal-layer` so they remain interactive while the rest of the background is inert.
  - Provides the global polite status region used for nonvisual confirmations after card/list/view actions.
  - Provides stable DOM ID helpers and reduced-motion checks used by card/list rendering and drag behavior.
- `app/utilities/cardDragTilt.js`:
  - Centralizes card Sortable fallback options, drag tilt, reduced-motion checks, and text-selection locking for Kanban and temporal card drag/drop.
  - Pairs with `static/styles.css` ghost styles so drag placeholders show an empty insertion slot while the dragged fallback clone remains the only readable card.
- `app/modals/*.js` and `app/modals/closeAllModals.js`:
  - Modal open/close, accessible visibility state, cleanup, and board rerender.
  - Disables board interaction (click/drag/select) while edit modal is open.
  - Re-renders board only when needed (instead of every modal close).
  - Editor focus uses subtle `:focus-visible` styling for keyboard users rather than always-visible outlines for pointer users.

### Keyboard shortcuts
- `app/listeners/window.js`:
  - `Cmd/Ctrl + /`: open the keyboard shortcuts helper modal.
  - `Cmd/Ctrl + N`: open Quick Add card with board and list selectors for currently open boards.
  - `Cmd/Ctrl + K`: open/toggle the quick board switcher from any screen.
  - `Esc`: close modals.
  - `Cmd/Ctrl + Shift + N`: add list.
  - `Cmd/Ctrl + 1`: return to Kanban and close Planner if it is open.
  - `Cmd/Ctrl + Option/Alt + 1`: switch to Table and close Planner if it is open.
  - `Cmd/Ctrl + 2`: open Planner Calendar from the board, or switch to Calendar inside Planner, scoped to all open boards.
  - `Cmd/Ctrl + 3`: open Planner This Week from the board, or switch to This Week inside Planner, scoped to all open boards.
  - `Cmd/Ctrl + 4`: open Planner Day from the board, or switch to Day inside Planner, scoped to all open boards.
  - `Cmd/Ctrl + 5`: open Planner Agenda from the board, or switch to Agenda inside Planner, scoped to all open boards.
  - `Cmd/Ctrl + Option/Alt + 2/3/4/5`: open or switch to the matching Planner date view scoped to the current board.
  - `Cmd/Ctrl + Shift + P`: open/close Planner.
  - `Cmd/Ctrl + ,`: open Settings from renderer key handling and the native menu accelerator.
  - `Cmd/Ctrl + Shift + T`: open Appearance with color-scheme search focused.
  - `Cmd/Ctrl + Shift + D`: toggle light/dark mode through the native menu accelerator.
  - `Cmd + Control + Shift + C` on macOS / `Ctrl + Alt + Shift + C` elsewhere: cycle board color schemes without closing the active screen.
  - `Cmd/Ctrl + Shift + [` and `Cmd/Ctrl + Shift + ]`: move the open card to the previous/next list, no-op at board edges.
  - `Cmd/Ctrl + Option/Alt + Shift + Backspace`: archive the open card.
  - `Cmd/Ctrl + Shift + A`: open the Archive browser modal.
  - The optional global Quick Add shortcut is configured in App Settings and handled in `main.js`; when registered, it focuses Signboard and sends the same Quick Add command.
  - Workspace-level shortcuts close the active card editor before changing context; editor-scoped move/archive shortcuts keep acting on the open card.
  - Any shortcut changes must update the helper list in `index.html` (`#modalKeyboardShortcuts`) in the same change.
- View-switcher rows and list-action rows surface the same shortcut hints in subtle monospace text so the app teaches the keyboard path inline.
- Search surfaces, board tabs, list actions, label/filter popovers, and Settings sections are expected to keep keyboard navigation behavior in sync with user-facing docs.
- Date filtering and Planner date views treat only card due dates and incomplete task due markers as actionable work: completed task due markers and completed-list cards do not keep a card visible by default, but card-level due dates still do on actionable lists.

### Theme support
- `app/ui/theme.js`:
  - Toggles `document.documentElement.dataset.theme`.
  - Persists Light/Dark/Auto in app settings and retains the effective mode in legacy localStorage.
  - Updates OverType theme to match app theme.
  - Owns accessible Appearance preview choices, live system-mode changes, and the existing native menu/keyboard toggle.
  - Applies the validated Omarchy palette to default boards while following is selected and responds to main-process palette events. Planner inherits the selected board scheme. Choosing Light, Dark, or Auto opts out of Omarchy following.
- `DESIGN.md` documents the default Signboard theme as Design.md-compatible tokens plus rationale; consult it before changing default palette, typography, spacing, shape, elevation, or core component styling.
- `app/ui/tooltips.js`:
  - Provides custom app-styled tooltips for primary controls without third-party dependencies.
  - Sources tooltip text from existing control labels (`title`, `aria-label`, `alt`) and keeps styling aligned with board palette CSS variables.
  - Uses delegated listeners + a MutationObserver so dynamic controls receive tooltips automatically.

## Frontmatter System
File: `lib/cardFrontmatter.js`

- Supports parsing:
  - YAML frontmatter cards (`---` blocks)
  - Legacy delimiter format (`**********`)
  - Legacy heading-only format (`# Title` first line)
- Normalizes metadata:
  - `Title` -> `title`
  - `scheduled` / `startDate` / `scheduledDate` / `Start-date` / `Start` / `Scheduled` -> `start`
  - `Due-date` -> `due`
  - `Labels` -> `labels`
- Standardizes start and due dates to `YYYY-MM-DD` when possible.
- Ensures deterministic write order:
  1) `title`
  2) optional `start`
  3) optional `due`
  4) optional `labels` (non-empty only)
  5) other keys sorted alphabetically

File: `lib/cardLifecycle.js`

- Shared lifecycle helper for:
  - `createdAt` seeding on new cards
  - compact `activity` entry creation
  - temporary archive frontmatter state
  - `moved-list` / `archived` / `restored` card metadata transitions

File: `lib/cardTimestamps.js`

- Shared timestamp resolver for desktop reads, CLI JSON output/sorting, and MCP card responses.
- Normalizes `createdAt` from frontmatter/activity or legacy filesystem fallback and `updatedAt` from filesystem modification time.

File: `lib/cardBodyEdits.js`

- Shared card-body helper for Markdown section replacement, insertion below headings, and timestamped note list items used by CLI and MCP card writes.

File: `lib/atomicFile.js`

- Shared durable write helper for Signboard-managed card/settings/sidecar/state files and Obsidian-managed files. Writes go to a same-directory temp file, fsync, atomic rename into place, and best-effort directory fsync.

File: `lib/boardSnapshot.js`

- Batches board list/card reads for renderer view rendering and returns per-entry errors so one unreadable card does not need to fail the whole board.
- Includes normalized card frontmatter/body plus opt-in timestamps, task metadata, board settings, and Archive-list inclusion.

File: `lib/archive.js`

- Owns archive/archive-list filesystem operations plus archive browsing and restore.
- Lists both standalone archived cards and cards nested inside archived lists.
- Restores archived cards to the top of an explicit destination list.
- Restores whole archived lists back into the board root and updates each card's archive lifecycle metadata.
- Cleans up empty archived-list containers automatically when the last card is extracted.
- Falls back gracefully for legacy archived cards/lists that predate archive metadata.

File: `lib/boardLabels.js`

- Reads/writes board label definitions in `board-settings.md`.
- Creates default labels when settings are missing.
- Migrates legacy `labels.md` reads into `board-settings.md`.
- Normalizes completed-list workflow settings under `workflow`, defaulting auto-detection on for common list names while preserving manual completed and ignored-list overrides.
- Normalizes board-level External Published Calendar inclusion under `externalPublishedCalendar`.
- Exposes OR-based label filtering helper logic.

File: `lib/externalPublishedCalendar.js`

- Collects External Published Calendar events from trusted board roots that have not opted out.
- Emits iCalendar all-day events for card due dates and incomplete task due markers.
- Skips completed-list cards and checked task due markers so the feed matches actionable Planner/date-filter behavior.

File: `lib/obsidianIntegration.js`

- Builds Obsidian `obsidian://open?path=...` URIs and Signboard `signboard://open-card?id=...` links.
- Normalizes card frontmatter with flat properties that work in Obsidian Properties and Bases.
- Finds the containing Obsidian vault by walking upward for `.obsidian`, without requiring the board root itself to be the vault root.
- Generates and hash-tracks managed `Signboard Board.base` files in the board root for Obsidian Bases, including the card `title` property as the primary readable column.
- Creates minimal linked Obsidian notes named `Linked Signboard Note.md` in the board root, using numeric suffixes on collisions, so Signboard does not write outside the trusted board. Other linked objects store local file/folder paths, web URLs, app deep links, or Signboard links in `linked_objects`; linked local files stay in their original locations, can be added by picker or editor drop, and shared renderer helpers count them for Kanban/Table badges.

## Importers
Files: `lib/importers/*`

- `lib/importers/trello.js` imports Trello board JSON into Signboard lists/cards, preserving labels, checklists, comments, attachments, start/due dates, and archive routing for closed Trello content.
- `lib/importers/obsidian.js` imports:
  - markdown-backed `obsidian-kanban` boards
  - generic task-based Obsidian markdown scopes
  - CardBoard vault snapshots when `.obsidian/plugins/card-board/data.json` is available
- `lib/importers/shared.js` owns list/card creation helpers, label reconciliation, import summaries, markdown metadata sections, and recursive markdown file discovery.

## Tooling, Build, and Test

### Run locally
- `npm start`

### Run CLI locally
- `npm run cli -- <command>`
- `node bin/signboard.js <command>`
- `ELECTRON_RUN_AS_NODE=1 electron ./bin/signboard.js <command>` mirrors the installed packaged CLI shim without initializing the desktop app lifecycle.
- `electron . <command>` still routes through the desktop executable dispatch path, but installed CLI shims should prefer Electron Node mode.
- CLI board discovery starts with `signboard boards list --json`, which reports the current CLI board plus desktop-open/trusted boards when available.
- CLI board selection is stateful: `signboard use /path/to/board`, then `signboard lists`, `signboard cards`, `signboard archive ...`, `signboard settings`, or `signboard import ...`.
- Board creation command: `signboard boards create /path/to/new-board [--use] [--no-welcome] [--json]` or `signboard boards create --parent /path/to --name "New Board" [--json]`.
- Import commands:
  - `signboard import trello --file /absolute/or/relative/export.json [--board <path>] [--json]`
  - `signboard import obsidian --source /path/to/file-or-dir [--source /another/path] [--board <path>] [--json]`
  - `signboard import tasksmd --source /path/to/tasks-project [--board <path>] [--json]`
- Archive commands:
  - `signboard archive cards [--search <query>] [--board <path>] [--json]`
  - `signboard archive lists [--search <query>] [--board <path>] [--json]`
  - `signboard archive read --kind card|list --entry <ref> [--board <path>] [--json]`
  - `signboard archive restore-card --card <ref> --to-list <list-ref> [--board <path>] [--json]`
  - `signboard archive restore-list --list <ref> [--as <directory-name>] [--board <path>] [--json]`
- Card write helpers:
  - `signboard cards duplicate --card <ref> [--list <target-list>] [--dry-run] [--json]`
  - `signboard cards create --from-card <ref> --list <target-list> [--title <title>] [--json]`
  - `signboard cards edit --card <ref> --replace-section <heading> --body-file <path>`
  - `signboard cards edit --card <ref> --insert-after-heading <heading> --text <text>`
  - `signboard cards notes add --card <ref> --text <text> [--timestamp]`

### Run MCP server locally
- `npm run mcp:server`

### Print MCP config locally
- `npm run mcp:config`

### Rebuild renderer bundle after module edits
- `./buildjs.sh`
- Concatenates module files into `app/signboard.js` in strict order.

### CLI internals
- `lib/boardDiscovery.js` owns shared known-board discovery for CLI and MCP, including desktop trusted/open state reads, board-looking folder detection, and bounded allowed-root scans.
- `lib/boardCreation.js` owns shared default board scaffolding for MCP and CLI-created boards and normalizes the starter card's flat Signboard/Obsidian metadata.
- `lib/cliBoard.js` owns CLI list/card filesystem operations, including due filtering with `--due-source any|card|task`, `--task-status open|any`, `--start` card writes, card duplication/template creation, targeted Markdown section edits, timestamped notes, explicit label clearing, and card write dry-run payloads. CLI create, duplicate/template, edit, note, and move writes normalize flat Signboard/Obsidian metadata through `lib/obsidianIntegration.js`, using the destination list after a move.
- `lib/taskList.js` exposes shared task parsing and start/due date helpers for CLI filtering and JSON metadata.
- `lib/cliApp.js` owns shared command parsing/output used by both the Node shim and Electron executable, including board creation, archive listing/read/restore flows, card write previews, and path-based Trello/Obsidian/Tasks.md imports.
- `lib/cliInstall.js` owns user-level CLI shim + shell profile installation, including the packaged-app Node-mode wrapper.
- `lib/cliState.js` persists the currently selected board for subsequent CLI commands.

CLI overdue behavior:
- `signboard cards --due overdue` now defaults task-derived matches to open/incomplete tasks only, aligning with the desktop overdue filter.
- Pass `--task-status any` to include completed task due markers again.

### Frontmatter tests
- `npm run test:frontmatter`
- Script: `scripts/test-frontmatter.js`

### Card ordering tests
- `npm run test:card-ordering`
- Script: `scripts/test-card-ordering.js`
- Covers transactional card/list ordering, stable due-date sorting with incomplete-task fallback, rollback, and zero-rename no-op behavior.

### Board label tests
- `npm run test:board-labels`
- Script: `scripts/test-board-labels.js`

### Importer tests
- `npm run test:import-trello`
- `npm run test:import-obsidian`
- Scripts: `scripts/test-import-trello.js`, `scripts/test-import-obsidian.js`

### Obsidian integration tests
- `npm run test:obsidian-integration`
- Covers Obsidian URI/link generation, flat card properties, generated Bases YAML, vault-relative linked-note links, and linked-note resolution.
- `npm run test:obsidian-plugin` covers pure helper behavior for the optional Obsidian companion plugin.

### MCP smoke test
- `npm run test:mcp`
- Script: `scripts/test-mcp-server.js`
- Asserts card tool outputs include `taskSummary` + task date metadata, verifies trusted/open board discovery, trusted-root config, and board-name resolution, verifies archive browse/read/restore tools, covers Trello/Obsidian/Tasks.md import tools, and requires every advertised tool to remain listed in both MCP documents.

### CLI smoke test
- `npm run test:cli`
- Script: `scripts/test-cli.js`
- Covers list creation/rename, card create/edit/read/filter flows, duplicate/template card writes, Signboard/Obsidian metadata normalization and legacy-card repair, section edits, timestamped notes, dry-run previews, archive list/read/restore flows, and Trello/Obsidian/Tasks.md imports.

### Archive tests
- `node scripts/test-archive.js`
- Covers archive metadata, archive-browser listing data, restore flows, empty archived-list cleanup, and legacy archive fallbacks.

### Desktop CLI smoke test
- `npm run test:desktop-cli`
- Script: `scripts/test-desktop-cli.js`
- Verifies Electron executable CLI dispatch without opening the UI, including import command routing.

### CLI installer test
- `npm run test:cli-install`
- Script: `scripts/test-cli-install.js`
- Verifies shim creation plus shell profile PATH updates for zsh/fish installs.

### Task list parser tests
- `npm run test:task-list`
- Script: `scripts/test-task-list-parser.js`
- Covers checklist completion variants and task start/due date extraction.

### Due notification tests
- `npm run test:due-notifications`
- Script: `scripts/test-due-notifications.js`
- Covers task due-date notification collection and card/task notification body formatting.

### Local day rollover tests
- `npm run test:local-date`
- Script: `scripts/test-local-date.js`
- Covers local ISO-date parsing/formatting and ordinary, spring-forward, and fall-back next-midnight timing. Planner cursor reconciliation is covered in `scripts/test-board-views.js`, and the end-to-end refresh/pinned-navigation path is covered in Playwright.

### App settings tests
- `npm run test:app-settings`
- Script: `scripts/test-app-settings.js`
- Covers app-wide tooltip/notification/Quick Add shortcut/AI assistance/External Published Calendar settings persistence and one-time migration from legacy board settings.

### Board duplication tests
- `npm run test:board-duplication`
- Script: `scripts/test-board-duplication.js`
- Covers board folder copying, copied-card ID refresh, internal `signboard://open-card` rewrites, local linked-object path rewrites, and managed Base reset behavior.

### Board snapshot tests
- `npm run test:board-snapshot`
- Script: `scripts/test-board-snapshot.js`
- Covers batched board snapshot reads, task metadata, timestamps, board settings, and archive inclusion behavior.

### AI task suggestion tests
- `npm run test:ai-task-suggestions`
- Script: `scripts/test-ai-task-suggestions.js`
- Covers Ollama `/api/tags` model-list request construction, chat request construction, Smart Card Action response parsing, label-reference parsing, due-date parsing, attachment parsing, answer parsing, checklist cleanup, and duplicate removal without requiring a running Ollama instance.

### External Published Calendar tests
- `npm run test:external-calendar`
- Script: `scripts/test-external-published-calendar.js`
- Covers iCalendar generation, incomplete-task filtering, completed-list filtering, and board-level opt-out behavior.

### Legacy migration
- `npm run migrate:legacy-cards -- <board-root> [--dry-run] [--include-plain]`
- Script: `scripts/migrate-legacy-cards.js`

### Packaging
- Electron Builder config in `package.json` and `electron-builder.json`.
- Successful card drag/drop applies the main-process returned path mapping to existing card elements, reads live list-action card counts, and acknowledges delayed filesystem-watch events through a bounded quiet period, avoiding an immediate whole-board disk reread; failures still rerender for recovery. Drag tilt DOM writes are frame-coalesced.
- Transactional card/list ordering stages and renames only entries whose numbered paths actually change, including a zero-rename fast path for unchanged drops.
- Standard Linux packaging includes AppImage, deb, and native Arch/Omarchy pacman artifacts for x64 and ARM64; the native package supplies desktop integration without requiring FUSE.
- macOS notarization hook: `scripts/notarize.js` (env vars from `.env`).
- Release validation script: `scripts/verify-release-assets.js` (`npm run release:verify`) checks required packaged source roots, cross-platform updater assets, minimum sizes, Debian/Pacman recognition, electron-builder protocol registration, metadata naming, metadata sizes, and SHA-512 integrity. Every macOS `dist` command then launches its packaged app with isolated user data and requires the renderer-ready smoke-test marker before succeeding. A Linux package that fails must be rebuilt in a Linux environment rather than published.
- Standard public releases should promote macOS universal, a single Windows installer, and Linux `x64`/`ARM64` AppImage, deb, and Arch/Omarchy downloads; use `docs/release-template.md` for the curated GitHub release body. electron-builder names Pacman architectures `x64` and `aarch64`.
- The in-app update dialog reads GitHub release notes through `lib/updateReleaseNotes.js`, converts HTML or Markdown into readable plain text, decodes entities, removes link targets, strips the `## Downloads` section, and truncates only after normalization. The dev updater preview intentionally uses representative GitHub HTML.
- Update release-note normalization tests: `npm run test:update-release-notes` (`scripts/test-update-release-notes.js`).
- Updater error presentation tests: `npm run test:update-errors` (`scripts/test-update-errors.js`).
- Release-artifact tests: `npm run test:release-artifacts` (`scripts/test-release-artifact-validation.js`).
- Packaging configuration test: `npm run test:packaging-config` (`scripts/test-packaging-config.js`).
- Packaged macOS app launch test: `npm run test:packaged-app-launch -- --app dist/mac-universal/Signboard.app` (also runs automatically after macOS distribution builds).
- End-to-end release prep: `npm run release:prepare` (build all + verify release assets).
- MCP instructions for packaged and source installs: `MCP_README.md`.
- Optional reusable agent skill for MCP workflows: `skills/signboard-mcp/SKILL.md`.
- Optional skill UI metadata for supported clients: `skills/signboard-mcp/agents/openai.yaml`.

## Practical Editing Rules for Future Codex Runs

- Prefer editing `app/**` source modules and shared renderer modules such as `shared/appSettingsSchema.js`, not `app/signboard.js` directly.
- Rebuild with `./buildjs.sh` whenever `app/**` or renderer-included `shared/**` module files change.
- Always update agent docs (`CODEX.md`, `AGENTS.md`, `docs/codex/PROJECT_CONTEXT.md`, `docs/codex/FILE_STRUCTURE.md`) when behavior/architecture/tooling changes.
- Always update release-facing docs (`readme.md`, `docs/README.md`, `docs/using-signboard.md`, `docs/signboard-cli.md`, and `MCP_README.md` when relevant) when user behavior, CLI behavior, or setup flows change.
- Keep list/card filename conventions intact; drag/drop logic depends on numeric prefixes.
- Avoid refactoring path concatenation casually; many flows assume trailing `/`.
- For content/parsing changes, update both `lib/cardFrontmatter.js` and `scripts/test-frontmatter.js`.
- For board label settings behavior, update both `lib/boardLabels.js` and `scripts/test-board-labels.js`.
- For task checklist parsing or badge behavior, update `app/utilities/taskList.js` tests (`scripts/test-task-list-parser.js`) and MCP smoke assertions (`scripts/test-mcp-server.js`) when applicable.
- For due notification behavior, update `app/utilities/dueNotifications.js` tests (`scripts/test-due-notifications.js`).

## Fast Context Exclusions
Ignore these unless task explicitly requires them:

- `dist/` (build artifacts)
- `node_modules/` (dependencies)
- `static/vendor/` (vendored third-party libraries)
- `package-lock.json` (unless dependency updates are requested)

## 1.7.3 maintenance invariants

- Card reads share the bounded queue in `lib/fileReadQueue.js`; preserve ordering and partial-read errors, and keep Kanban/Table/Planner warnings visible when snapshots are incomplete.
- Exact CLI filenames scoped to a list avoid reading unrelated cards. Keep case-insensitive ambiguity handling and one-pass task metadata aligned with fallback lookups.
- `lib/allowedPaths.js` enforces canonical MCP roots for existing paths, new destinations, and nested bulk-operation paths. Validate legacy settings and archive paths too; explicitly allowed symlink roots must still work.
- MCP create/update/duplicate/move and previews normalize destination metadata, and explicit date writes reject impossible dates before mutation.
- Prefix padding is a minimum of three digits, not a three-digit maximum. Keep desktop, CLI, MCP, imports, archive, discovery, and list display parsing aligned beyond 999.
- Directory renames use `lib/directoryRename.js` for metadata/workflow reconciliation and rollback on write failure. Preserve unrelated frontmatter and avoid silently overwriting concurrently edited files.
- Atomic replacements preserve existing POSIX permission bits while retaining temp-file cleanup and fsync behavior.
- MCP agent launch configurations use `bin/signboard-mcp.js` with `ELECTRON_RUN_AS_NODE=1`; source configuration generation uses `bin/signboard-mcp-config.js`. Desktop compatibility flags remain available.
- Card deep links reveal the desktop window and wait for saved-workspace restoration before changing renderer context. Closing the last window still quits the app; cold-start links must reopen the requested card.
- Board panning is mouse-only on the empty background, with capture/cancel/blur cleanup. Long title and preview text wraps within cards.
- Run `npm run test:maintenance`, focused/full Electron tests, and packaged launch checks for this maintenance work. Follow `docs/codex/TESTING.md` for isolated target validation and consult ignored `.local/codex/` host instructions when present.

## Appearance and Planner — 1.7.4

- The searchable scheme combobox lives in `app/ui/colorSchemePicker.js`; typing/arrows only browse, Enter/click applies, and Escape/Tab cancels browsing. `Cmd/Ctrl + Shift + T` and View > Choose Color Scheme open Appearance with search focused. Keep native/preload/renderer shortcuts, modal dismissal, selected-board restoration, and help aligned.

- Light/Dark/Auto lives in Settings > Appearance as accessible preview radio buttons. Mode is app-wide in `appearance.mode`; empty values migrate the legacy localStorage choice. Auto observes `prefers-color-scheme` live; explicit choices and the existing toggle shortcut leave Omarchy following. Preserve choice during older save responses.
- Planner inherits the selected Kanban/Table board scheme. Its temporary foreign-card editor context must preserve persisted selection, filters, source-board labels/list writes, and the Planner palette; restore after save/close, failed open, or a workspace shortcut. A card’s Labels-settings shortcut keeps its board context until Settings closes.
- Routine Electron tests use `npm run test:playwright` on a configured Linux host’s isolated Xvfb desktop. Local GUI tests require explicit permission and `npm run test:playwright:local`; see `docs/codex/PLAYWRIGHT_TESTING.md`.

- `saveEditorCard` skips unchanged body/title/frontmatter writes against the loaded disk state, so initialization/theme callbacks cannot overwrite an external edit with cached content.

- Release builds share one stamp in `config/build-info.json`: run `npm run build:stamp -- --channel release` once after source changes, commit it, and reuse it on every builder. The packaging hook rejects stale/missing stamps. About and `signboard --version [--json]` report the build and source fingerprint; updater versions remain unchanged. See `docs/build-identity.md`.

## 1.7.5 maintenance behavior

Desktop launch arguments containing a leading `signboard:` URL bypass CLI detection and reach the existing trusted-root protocol handlers. Both initial startup and second-instance delivery are covered.

Kanban filters hide card elements without removing them. Dragging remains enabled, and the full DOM order (including hidden cards) goes to `reorderCardsInList`. The list Sortable excludes the cards area. Updating returned card paths also reconciles completed-list state and filter visibility without rebuilding the board.

## CLI/MCP parity

CLI/MCP parity uses `lib/automation.js` for validated board relocation/duplication and complete card/list ordering. Keep CLI archive/settings/board commands, MCP search/pagination/list rename/order/board duplication, the inventory in `MCP_README.md` and `skills/signboard-mcp/SKILL.md`, and `test:automation-parity` aligned. Preserve exact MCP names, allowed-tree checks, read-only gates, shared archive metadata, duplicate IDs/link remapping, and transactional order rollback including completed-list settings. See `docs/automation.md` for the capability matrix.

## List rename failure recovery

List insertion and Move list left/right must use the main-process `reorderLists` transaction, like drag-and-drop. Never stage list renames in the renderer or reconcile card metadata against temporary names. `lib/listOrderRecovery.js` retries transient rename failures and records original/temporary/final names in an exclusively created, fsynced `.signboard-list-order.json` before staging. Successful commit or rollback removes the record. Hold the board's list-order lock while inspecting a leftover record, creating a desktop list or reordering. Archive an old record only when all recorded folders and workflow references match a completed reorder or full rollback. Preserve ambiguous records and block further reorders. Do not overwrite this record or guess names for legacy `__sbtmp-*` directories. Failed insertion positioning retains the newly created list; the UI refreshes and reports the failure without a success announcement or duplicate submission. Keep `test:list-actions`, the Electron list-action regressions, and deferred external refresh aligned.

## Windows editor paths — 1.7.7

Card snapshots and move results retain native filesystem paths. Normalize separators when deriving the editor list for comparison with renderer board roots; preserve the native path used for IPC/saving. Linked-note picker parents must retain UNC double slashes and the slash on drive roots. Keep `npm run test:editor-paths`, editor move Electron regressions, and the Windows maintenance workflow aligned.

External board refresh must wait while a Table bulk menu is open so draft dates and label choices survive. Keep the forced-refresh bulk-date Electron regression in both Linux and Windows CI.

Card drag/drop increments `window.cardOrderInProgress` through the transaction and watch acknowledgement, with `finally` cleanup for overlapping or failed drops. External sync defers token sampling during that interval (including a drop that starts during token IPC), while previously pending refreshes and later external edits remain deliverable. Keep `test:board-refresh` and the no-redraw/external-edit Electron regressions aligned.

Windows maintenance CI runs the full Electron suite plus storage, archive, board duplication, import, Obsidian, CLI/MCP, and updater helper regressions on a disposable native Windows runner. Keep coverage aligned with Linux instead of restricting Windows to selected test titles.

The renderer filename sanitizer also creates list folders. Sanitize the entire input before separating an extension so punctuation after a period cannot create Windows-invalid paths. `test:list-actions` loads the real sanitizer; the Electron suite covers dotted list names.

`lib/directoryRename.js` allows case-only renames only when filesystem entry identities match; keep unrelated-destination rejection and metadata rollback intact. CLI list renames share that check. Planner filter menus constrain their height on open, content changes, and resize, with scrolling for all labels and Clear filters. Maintenance/Electron regressions cover both behaviors.

Linux CI installs only the required Xvfb/Openbox dependencies, with bounded network retries and timeouts.

Editor archive actions share one pending promise through final modal cleanup. Other modal transitions wait for it; archive cleanup bypasses its own wait. Preserve failure cleanup, duplicate-request handling, and the delayed-archive Electron regression.

App settings save responses reconcile against the submitted snapshot: preserve newer renderer edits while accepting server-generated values for unchanged fields. Keep the deferred-save regression in `test:app-settings` and Smart Actions Electron coverage aligned.

## Card move metadata — 1.7.8

`lib/archive.js` records cross-list move activity and normalizes destination Signboard properties in one atomic card write. Desktop drag/drop and move-to-top must not follow it with a second metadata write. Same-list drag reorders leave card contents unchanged. Preserve body/custom fields and the atomic-failure regression in `test:archive`; filtered-drag Electron tests assert both `status` and `signboard_list` before opening the editor.

## Speed and reliability — 1.7.9

The desktop, CLI and MCP server share `lib/fileTransaction.js`. It retries temporary sharing errors when removing a transaction lock or its recovery lock. If cleanup still fails, it warns on stderr and attempts to clear the PID through the original handle. The next writer can reclaim an empty file after the 30-second grace period, even if the original process is still running. Cleanup preserves the action's result so a committed move is never repeated because of a cleanup error.

Card writes and structural operations acquire `.signboard-mutation.sb-lock` in the board root before locking individual files. The board lock stays outside renamed lists. Nested helpers reuse locks only within the active async call chain. Existing-card saves check the path under the lock. Restore commits before cleanup of the old archive folder, so a cleanup warning preserves the successful result.

Desktop rendering eliminates per-card `formatDueDate` IPC round-trips, gates the 250ms AppKit select/menu settle delay to macOS, resolves tooltips lazily without a global `MutationObserver`, folds `boardSettings` into `readBoardSnapshot` without rebuilding hidden Settings panels, avoids duplicate Archive Browser renders/sorts, pauses external-sync polling while hidden, and hardens editor refresh/open/duplicate and Planner context restoration races. Main-process and shared storage layers exclude hidden dot-entries from snapshots and ordering, protect settings/cards against UTF-8 BOMs and parse-error overwrites, harden `lib/fileTransaction.js`, retry Windows transient renames/unlinks, stop board watchers before Windows board moves, run Arch Pacman updates asynchronously, diff Obsidian metadata refreshes, and cache External Published Calendar feeds with UTF-8-safe ICS folding. MCP fixes split-chunk header framing, EOF draining, `EPIPE`, Windows junction discovery errors, pre-resolved `allowedRoots`, scoped `assertAllowedTree`, live desktop root refreshes, and Windows path body preservation; CLI adds card-ID-first lookup, lazy module loading, boolean-flag parsing fixes, single-write `--move-to`, and a direct `exec` Linux shim. Covered by `npm run test:speed-reliability`.

Top-of-list moves require the requested source to be present before renaming starts. Cross-list insertion takes the source lock before listing the destination. The optional commit callback writes the moved card after renames and before the transaction ends, so a failed save can restore both lists. CLI edits validate before moving and recompute against the locked destination. MCP `signboard_update_card` holds the card lock from read through write and response readback, except in dry runs.

Board discovery counts intermediate folders and merges previously known boards without consuming the scan limit twice. CLI and MCP list and reorder visible Markdown cards only. Renames count the selected list for both response records. Resolve CLI installation symlinks before atomic replacement. Board copies retain user `.tmp` entries. MCP body escapes work alongside real line breaks and Windows paths.

The card editor checks the bundled OverType parser once for double escaping of inline code. When needed it removes one redundant escape layer inside rendered code spans. The textarea and Markdown file retain the user's exact text. Emphasis uses italic styling and the surrounding text color in edit mode.
