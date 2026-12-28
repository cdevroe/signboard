# Signboard Documentation

Signboard stores boards as folders and cards as Markdown files. These guides describe the 1.7.x app and its automation interfaces.

Signboard 1.7.9 reduces repeated work when loading boards and checking due dates. It also protects Markdown notes when switching cards and improves how the CLI and MCP server handle simultaneous edits. If a completed list move leaves a recovery file behind, Signboard checks the folders and saves a copy of the record so you can move lists again. The editor shows italics and displays angle brackets in inline code as typed. The desktop, CLI and MCP server now ignore hidden files such as macOS metadata when listing and ordering cards.

## Choose a guide

| What you want to do | Start here |
| --- | --- |
| Use boards, cards, Planner, Appearance, or Obsidian integration | [Using Signboard](./using-signboard.md) |
| Navigate large tables and select all matching cards | [Table controls](./using-signboard.md#table) |
| Work from a terminal or write scripts | [Signboard CLI](./signboard-cli.md) |
| Connect an AI agent and give it structured board tools | [MCP Server](../MCP_README.md) |
| Inspect card metadata, back up boards, or restore a copy | [File format and backups](./file-format.md) |
| Retry an edit when a card stays locked | [Card lock recovery](./using-signboard.md#if-a-card-stays-locked) |

For installation and platform downloads, see the [main README](../readme.md#installation).

## Agents using Signboard

Use MCP when your client supports local stdio tools, or the CLI with `--json` for shell-based automation. Both guides cover board discovery, reading before changes, previews, and verifying writes.

The optional [Signboard MCP skill](../skills/signboard-mcp/SKILL.md) supplies a reusable agent workflow. An agent working with your boards does not need the source architecture documentation.

## Contributing to Signboard

People and coding agents changing the app should use the [contributor documentation](./codex/README.md), starting with [AGENTS.md](../AGENTS.md) and [CODEX.md](../CODEX.md). It covers architecture, the source map, testing, and build identity.

Public contributor docs describe reusable development practices. Machine access instructions, local research, QA reports, and handoff notes stay in ignored local directories.

## CLI and MCP board operations

The CLI and MCP support archiving/restoration, filtered card queries, list renaming, board settings updates, board rename/move/duplication, and persisted card/list ordering. See the [operation matrix and examples](./automation.md).

List insertion and left/right moves preserve existing names when a rename fails, with bounded retries and rollback. See [list recovery](./using-signboard.md#move-lists) for recovery messages and retained new lists.

Card moves between lists save the move activity and destination `status` / `signboard_list` properties together, including drag-and-drop. Notes, labels, dates, and custom properties are preserved.
