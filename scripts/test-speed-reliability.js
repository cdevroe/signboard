const assert = require('assert/strict');
const { spawn } = require('child_process');
const fs = require('fs').promises;
const os = require('os');
const path = require('path');

const archive = require('../lib/archive');
const { orderCards } = require('../lib/automation');
const { discoverBoards } = require('../lib/boardDiscovery');
const appSettings = require('../lib/appSettings');
const boardDuplication = require('../lib/boardDuplication');
const boardLabels = require('../lib/boardLabels');
const { readBoardSnapshot } = require('../lib/boardSnapshot');
const cardFrontmatter = require('../lib/cardFrontmatter');
const { insertCardFileAtTop, reorderListDirectories } = require('../lib/cardOrdering');
const { resolveCardTimestamps } = require('../lib/cardTimestamps');
const cliApp = require('../lib/cliApp');
const cliBoard = require('../lib/cliBoard');
const { installCliForCurrentUser } = require('../lib/cliInstall');
const { buildExternalPublishedCalendarFeed } = require('../lib/externalPublishedCalendar');
const { withFileTransaction } = require('../lib/fileTransaction');
const { importObsidian } = require('../lib/importers/obsidian');
const { installPacmanPackageAsync } = require('../lib/linuxPackageInstaller');

async function testDotEntriesExcludedFromSnapshotAndListReorder(tempRoot) {
  const board = path.join(tempRoot, 'dot-guard-board');
  const listA = path.join(board, '000-Alpha-stock');
  const listB = path.join(board, '001-Beta-stock');
  const gitDir = path.join(board, '.git');
  const obsidianDir = path.join(board, '.obsidian');

  await fs.mkdir(listA, { recursive: true });
  await fs.mkdir(listB, { recursive: true });
  await fs.mkdir(gitDir, { recursive: true });
  await fs.mkdir(obsidianDir, { recursive: true });
  await fs.writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n', 'utf8');
  await fs.writeFile(path.join(listA, '._000-ghost-abcde.md'), 'appledouble', 'utf8');
  await cardFrontmatter.writeCard(path.join(listA, '000-real-card-ab123.md'), {
    frontmatter: { title: 'Real Card' },
    body: 'Body',
  });

  const snapshot = await readBoardSnapshot(board);
  assert.equal(snapshot.ok, true);
  assert.deepEqual(snapshot.lists.map((l) => l.listName), ['000-Alpha-stock', '001-Beta-stock']);
  assert.deepEqual(snapshot.lists[0].cards.map((c) => c.cardName), ['000-real-card-ab123.md']);

  const visible = (await cliBoard.listCards(board)).map((card) => card.fileName);
  assert.deepEqual(visible, ['000-real-card-ab123.md']);
  await orderCards(board, 'Alpha', visible);
  assert.equal(await fs.readFile(path.join(listA, '._000-ghost-abcde.md'), 'utf8'), 'appledouble');

  const unchanged = await cliBoard.renameList(board, 'Alpha', 'Alpha');
  assert.equal(unchanged.before.cardCount, 1);
  assert.equal(unchanged.after.cardCount, 1);
  const renamed = await cliBoard.renameList(board, 'Alpha', 'Later');
  assert.equal(renamed.before.cardCount, 1);
  assert.equal(renamed.after.cardCount, 1);
  await reorderListDirectories(board, [listB, renamed.after.path]);
  const entries = (await fs.readdir(board)).sort();
  assert(entries.includes('.git'), 'expected .git directory to remain untouched');
  assert(entries.includes('.obsidian'), 'expected .obsidian directory to remain untouched');
  assert(!entries.some((name) => /^\d+-\./.test(name)), `dot directory was renamed: ${entries.join(', ')}`);
}

async function testSettingsAndFrontmatterBomAndCorruptionProtection(tempRoot) {
  const board = path.join(tempRoot, 'bom-board');
  await fs.mkdir(board, { recursive: true });

  // UTF-8 BOM on board-settings.md should parse cleanly without losing custom labels.
  const settingsPath = path.join(board, 'board-settings.md');
  await fs.writeFile(
    settingsPath,
    '\uFEFF---\nlabels:\n  - id: custom-1\n    name: Custom Label\n    colorLight: "#112233"\n    colorDark: "#445566"\n---\n',
    'utf8',
  );
  const bomSettings = await boardLabels.readBoardSettings(board, { ensureFile: true });
  assert.equal(bomSettings.labels.length, 1);
  assert.equal(bomSettings.labels[0].id, 'custom-1');

  // Corrupt YAML in board-settings.md must NOT be overwritten on read.
  const corruptRaw = '---\nlabels: [\n---\n';
  await fs.writeFile(settingsPath, corruptRaw, 'utf8');
  await boardLabels.readBoardSettings(board, { ensureFile: true });
  assert.equal(await fs.readFile(settingsPath, 'utf8'), corruptRaw, 'corrupt board-settings.md must not be overwritten on read');

  // Corrupt app-settings.json must NOT be silently overwritten on updateAppSettings.
  const userData = path.join(tempRoot, 'corrupt-userdata');
  await fs.mkdir(userData, { recursive: true });
  const appSettingsPath = path.join(userData, 'app-settings.json');
  await fs.writeFile(appSettingsPath, '{ broken json', 'utf8');
  await assert.rejects(() => appSettings.updateAppSettings(userData, { tooltipsEnabled: false }));
  assert.equal(await fs.readFile(appSettingsPath, 'utf8'), '{ broken json');

  // UTF-8 BOM + empty YAML frontmatter on card files.
  const cardPath = path.join(board, '000-bom-card-abc12.md');
  await fs.writeFile(cardPath, '\uFEFF---\ntitle: BOM Card\n---\nHello\n', 'utf8');
  const readBom = await cardFrontmatter.readCard(cardPath);
  assert.equal(readBom.frontmatter.title, 'BOM Card');
  assert.equal(readBom.body, 'Hello\n');

  const emptyFmPath = path.join(board, '001-empty-fm-abc13.md');
  await fs.writeFile(emptyFmPath, '---\n---\nBody with --- rule\n', 'utf8');
  const readEmpty = await cardFrontmatter.readCard(emptyFmPath);
  assert.equal(readEmpty.body, 'Body with --- rule\n');
}

async function testFileTransactionStaleReapRecovery(tempRoot) {
  const target = path.join(tempRoot, 'lock-target.md');
  const lock = `${path.resolve(target)}.sb-lock`;
  const reap = `${lock}.reap`;
  // Simulate a crashed owner PID and a crashed reaper PID.
  await fs.writeFile(lock, '99999999', 'utf8');
  await fs.writeFile(reap, '99999998', 'utf8');

  let ran = false;
  await withFileTransaction(target, async () => {
    ran = true;
  }, { timeoutMs: 2000 });
  assert.equal(ran, true);
}

async function testNestedFileTransactions(tempRoot) {
  const target = path.join(tempRoot, 'nested.md');
  const lock = target + '.sb-lock';
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const first = withFileTransaction(target, async () => {
    entered.resolve();
    await withFileTransaction(target, () => fs.access(lock), { timeoutMs: 100 });
    await cardFrontmatter.writeCard(target, { body: 'Nested write' });
    await fs.access(lock);
    await release.promise;
  });
  await entered.promise;
  try {
    await assert.rejects(withFileTransaction(target, async () => {}, { timeoutMs: 50 }), /Another Signboard process/);
  } finally {
    release.resolve();
    await first;
  }
  await withFileTransaction(target, async () => {
    assert.equal((await cardFrontmatter.readCard(target)).body, 'Nested write');
  });
}

async function testFileTransactionRelease(tempRoot) {
  const target = path.join(tempRoot, 'release.md');
  const lock = target + '.sb-lock';
  const reap = lock + '.reap';
  const unlink = fs.unlink;
  const warn = console.warn;
  const warnings = [];
  const busy = (code) => Object.assign(new Error('simulated sharing violation'), { code });
  try {
    // One successful save followed by another in the same long-lived process.
    const failures = ['EPERM', 'EACCES', 'EBUSY'];
    fs.unlink = async (file) => {
      if (file === lock && failures.length) throw busy(failures.shift());
      return unlink(file);
    };
    await withFileTransaction(target, () => fs.writeFile(target, 'first'));
    await assert.rejects(fs.stat(lock), { code: 'ENOENT' });
    assert.equal(await withFileTransaction(target, () => fs.readFile(target, 'utf8')), 'first');

    // A competing call must release its reaper without stealing the live lock.
    let blocked = true;
    fs.unlink = async (file) => {
      if (file === reap && blocked) {
        blocked = false;
        throw busy('EBUSY');
      }
      return unlink(file);
    };
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    const first = withFileTransaction(target, async () => {
      entered.resolve();
      await release.promise;
    });
    await entered.promise;
    try {
      await assert.rejects(withFileTransaction(target, () => assert.fail('overlapping write'),
        { timeoutMs: 0 }), /Another Signboard process/);
      assert.equal(blocked, false);
      assert.equal(await fs.readFile(lock, 'utf8'), String(process.pid));
      await assert.rejects(fs.stat(reap), { code: 'ENOENT' });
    } finally {
      release.resolve();
      await first;
    }

    // A longer outage must not pin the lock to this PID or change the action result.
    console.warn = (message) => warnings.push(message);
    fs.unlink = async (file) => {
      if (file === lock) throw busy('EBUSY');
      return unlink(file);
    };
    assert.equal(await withFileTransaction(target, () => 'committed'), 'committed');
    assert.equal(warnings.length, 1);
    assert.equal(await fs.readFile(lock, 'utf8'), '');
    fs.unlink = unlink;
    const expired = new Date(Date.now() - 60000);
    await fs.utimes(lock, expired, expired);
    await withFileTransaction(target, () => fs.writeFile(target, 'recovered'), { timeoutMs: 1000 });
    await assert.rejects(fs.stat(lock), { code: 'ENOENT' });

    // A sync client may replace the entry between attempts. Even a replacement
    // with the same PID belongs to someone else.
    let replaced = false;
    fs.unlink = async (file) => {
      if (file === lock && !replaced) {
        await fs.rename(file, file + '.old');
        await fs.writeFile(file, String(process.pid), { flag: 'wx' });
        replaced = true;
        throw busy('EPERM');
      }
      return unlink(file);
    };
    const failure = new Error('action failed');
    await assert.rejects(withFileTransaction(target, () => { throw failure; }), (error) => error === failure);
    assert.equal(replaced, true);
    assert.equal(await fs.readFile(lock, 'utf8'), String(process.pid));
  } finally {
    fs.unlink = unlink;
    console.warn = warn;
  }
}

async function testLinuxZeroBirthtimeFallback() {
  const result = resolveCardTimestamps({}, {
    birthtime: new Date(0),
    ctime: new Date('2026-04-01T10:00:00.000Z'),
    mtime: new Date('2026-04-02T12:00:00.000Z'),
  });
  assert.equal(result.createdAt, '2026-04-01T10:00:00.000Z');
  assert.equal(result.updatedAt, '2026-04-02T12:00:00.000Z');
}

async function testInsertCardAtTopSkipsUnchangedExistingCards(tempRoot) {
  const board = path.join(tempRoot, 'top-insert-board');
  const listA = path.join(board, '000-From-stock');
  const listB = path.join(board, '001-To-stock');
  await fs.mkdir(listA, { recursive: true });
  await fs.mkdir(listB, { recursive: true });

  const moving = path.join(listA, '000-move-me-aa111.md');
  await cardFrontmatter.writeCard(moving, { frontmatter: { title: 'Move me' }, body: '' });
  await cardFrontmatter.writeCard(path.join(listB, '001-stay-one-bb222.md'), { frontmatter: { title: 'Stay 1' }, body: '' });
  await cardFrontmatter.writeCard(path.join(listB, '002-stay-two-cc333.md'), { frontmatter: { title: 'Stay 2' }, body: '' });

  // Cross-list insertion takes the source lock before renaming it.
  await fs.writeFile(moving + '.sb-lock', '99999999');
  const originalRename = fs.rename;
  let renameCount = 0;
  fs.rename = async (...args) => {
    renameCount += 1;
    return originalRename(...args);
  };
  try {
    const movedFile = await insertCardFileAtTop(listB, moving, '000-move-me-aa111.md');
    assert.equal(movedFile, '000-move-me-aa111.md');
    assert.deepEqual(await fs.readdir(listA), []);
    // Only the moved card itself needs a rename; 001 and 002 already match their final names.
    assert.equal(renameCount, 1, `expected 1 rename, got ${renameCount}`);
  } finally {
    fs.rename = originalRename;
  }
}

async function testFailedMovesPreserveBothLists(tempRoot) {
  const board = path.join(tempRoot, 'failed-moves');
  const source = path.join(board, '000-Source-stock');
  const target = path.join(board, '001-Target-stock');
  await fs.mkdir(source, { recursive: true });
  await fs.mkdir(target, { recursive: true });
  const moving = path.join(source, '003-moving-aa111.md');
  const existing = path.join(target, '000-existing-bb222.md');
  await fs.writeFile(moving, 'Original notes');
  await fs.writeFile(existing, 'Unrelated notes');

  async function verifyUnchanged() {
    assert.deepEqual(await fs.readdir(source), [path.basename(moving)]);
    assert.deepEqual(await fs.readdir(target), [path.basename(existing)]);
    assert.equal(await fs.readFile(moving, 'utf8'), 'Original notes');
    assert.equal(await fs.readFile(existing, 'utf8'), 'Unrelated notes');
  }

  const missingName = '005-missing-cc333.md';
  await assert.rejects(insertCardFileAtTop(target, path.join(source, missingName), missingName), /missing|ENOENT/i);
  await verifyUnchanged();

  const edit = (changes) => cliBoard.editCard(board, { cardRef: 'aa111', moveToListRef: 'Target', ...changes });
  await assert.rejects(edit({ due: '2026-02-30' }), /Due dates/);
  await verifyUnchanged();
  await assert.rejects(edit({ replaceSection: { heading: 'Missing', body: 'New' } }), /Could not find heading/);
  await verifyUnchanged();

  const writeCard = cardFrontmatter.writeCard;
  try {
    cardFrontmatter.writeCard = async () => { throw new Error('Injected save failure'); };
    await assert.rejects(edit({ title: 'Edited' }), /Injected save failure/);
  } finally {
    cardFrontmatter.writeCard = writeCard;
  }
  await verifyUnchanged();
}

async function testArchiveRestoreWithDsStoreAndSafeAsValidation(tempRoot) {
  const board = path.join(tempRoot, 'archive-edge-board');
  const listA = path.join(board, '000-Todo-stock');
  const listB = path.join(board, '001-Done-stock');
  await fs.mkdir(listA, { recursive: true });
  await fs.mkdir(listB, { recursive: true });
  await cardFrontmatter.writeCard(path.join(listA, '000-only-card-ab123.md'), {
    frontmatter: { title: 'Only card' },
    body: '',
  });

  const archivedList = await archive.archiveList(board, listA);
  // Drop a macOS .DS_Store inside the archived list folder before restoring its last card.
  await fs.writeFile(path.join(archivedList.archivedListPath, '.DS_Store'), 'junk', 'utf8');

  const restored = await archive.restoreArchivedCard(
    board,
    path.join(archivedList.archivedListPath, '000-only-card-ab123.md'),
    listB,
  );
  assert.equal(restored.ok, true);
  assert.equal(restored.removedEmptyArchiveList, true);

  // Nested path in --as for restoreArchivedList must be rejected.
  const listC = path.join(board, '002-Extra-stock');
  await fs.mkdir(listC, { recursive: true });
  const archivedC = await archive.archiveList(board, listC);
  await assert.rejects(
    () => archive.restoreArchivedList(board, archivedC.archivedListPath, '001-Done-stock/nested'),
    /single valid folder name/,
  );
}

async function testDuplicationPreservesWhitespaceAndSkipsLocks(tempRoot) {
  const board = path.join(tempRoot, 'dupe-source.tmp');
  const list = path.join(board, '000-Todo-stock');
  const parent = path.join(tempRoot, 'dupe-parent');
  await fs.mkdir(list, { recursive: true });
  await fs.mkdir(parent, { recursive: true });

  const bodyWithWhitespace = '  indented line\nsecond line\n\n';
  await cardFrontmatter.writeCard(path.join(list, '000-spaced-aa111.md'), {
    frontmatter: { title: 'Spaced' },
    body: bodyWithWhitespace,
  });
  await fs.writeFile(path.join(board, '.signboard-list-order.json'), '{}', 'utf8');
  await fs.writeFile(path.join(board, 'board-settings.md.sb-lock'), '123', 'utf8');

  const notes = path.join(board, 'Notes.tmp');
  await fs.mkdir(notes);
  await fs.writeFile(path.join(notes, 'research.md'), 'Important notes');
  await fs.writeFile(path.join(board, 'draft.tmp'), 'In progress');
  const atomicTemp = '.board-settings.md.123.1797612300000.74c3b94b-543d-483c-805e-9a30d1e51e33.tmp';
  await fs.writeFile(path.join(board, atomicTemp), 'partial');
  const stagedTemp = '__sbtmp-1797612300000-abc123-001.tmp';
  await fs.writeFile(path.join(list, stagedTemp), 'partial');

  const result = await boardDuplication.duplicateBoard({
    sourceBoardRoot: board,
    destinationParentPath: parent,
    boardName: 'Duplicated',
  });
  const copiedList = path.join(result.boardRoot, '000-Todo-stock');
  const copiedCards = (await fs.readdir(copiedList)).filter((name) => name.endsWith('.md'));
  const copiedCard = await cardFrontmatter.readCard(path.join(copiedList, copiedCards[0]));
  assert.equal(copiedCard.body, bodyWithWhitespace);
  const rootEntries = await fs.readdir(result.boardRoot);
  assert(!rootEntries.includes('.signboard-list-order.json'));
  assert(!rootEntries.includes('board-settings.md.sb-lock'));
  assert(!rootEntries.includes(atomicTemp));
  assert(!(await fs.readdir(copiedList)).includes(stagedTemp));
  assert.equal(await fs.readFile(path.join(result.boardRoot, 'Notes.tmp', 'research.md'), 'utf8'), 'Important notes');
  assert.equal(await fs.readFile(path.join(result.boardRoot, 'draft.tmp'), 'utf8'), 'In progress');
}

async function testBoardDiscoveryDepthAndOverlap(tempRoot) {
  const root = path.join(tempRoot, 'discovery');
  const launch = path.join(root, 'Groups', 'Clients', 'Launch');
  const first = path.join(root, 'Alpha');
  const second = path.join(root, 'target');
  for (const board of [first, second, launch]) {
    await fs.mkdir(path.join(board, '000-Todo-stock'), { recursive: true });
  }
  const scan = async (options) => (await discoverBoards({ allowedRoots: [root], ...options }))
    .boards.map((board) => board.boardRoot);
  assert.deepEqual(await scan({ maxDepth: 0 }), [first, second]);
  assert.deepEqual(await scan({ maxDepth: 1 }), [first, second]);
  assert.deepEqual(await scan({}), [first, second, launch]);
  assert.deepEqual(await scan({ trustedBoardRoots: [first], limit: 2 }), [first, second]);
}

async function testCliFastIdLookupBooleanFlagsAndTemplatePrefix(tempRoot) {
  const board = path.join(tempRoot, 'cli-fast-board');
  const listA = path.join(board, '000-Todo-stock');
  const listB = path.join(board, '001-Doing-stock');
  await fs.mkdir(listA, { recursive: true });
  await fs.mkdir(listB, { recursive: true });

  for (let i = 0; i < 40; i += 1) {
    const id = `id${String(i).padStart(3, '0')}`;
    await cardFrontmatter.writeCard(path.join(listA, `${String(i).padStart(3, '0')}-card-${id}.md`), {
      frontmatter: { title: `Card ${i}` },
      body: `Body ${i}`,
    });
  }
  await cardFrontmatter.writeCard(path.join(listB, '000-target-zz999.md'), {
    frontmatter: { title: 'Target Card' },
    body: 'Target body',
  });

  // 5-char ID lookup across all lists should NOT read the 40 unrelated cards.
  const originalRead = fs.readFile;
  let cardReads = 0;
  fs.readFile = async (...args) => {
    if (String(args[0]).startsWith(board) && String(args[0]).endsWith('.md')) {
      cardReads += 1;
    }
    return originalRead(...args);
  };
  try {
    const resolved = await cliBoard.resolveCard(board, { cardRef: 'zz999' });
    assert.equal(resolved.title, 'Target Card');
    assert(cardReads <= 3, `expected <=3 .md reads (target card + board settings) for exact cardId lookup, got ${cardReads}`);
  } finally {
    fs.readFile = originalRead;
  }

  // parseArgv boolean flags must NOT swallow the following positional list argument.
  const parsed = cliApp.parseArgv(['cards', '--include-archive', 'Doing']);
  assert.equal(parsed.options['include-archive'], true);
  assert.deepEqual(parsed.positionals, ['cards', 'Doing']);

  // duplicateCard with titlePrefix: '' (used by `cards create --from-card`) must not prepend "Copy of ".
  const fromTemplate = await cliBoard.duplicateCard(board, {
    cardRef: 'zz999',
    titlePrefix: '',
  });
  assert.equal(fromTemplate.title, 'Target Card');
}

async function testMcpSplitChunkHeaderAndWindowsPathBody(tempRoot) {
  const board = path.join(tempRoot, 'mcp-framing-board');
  const list = path.join(board, '000-Todo-stock');
  await fs.mkdir(list, { recursive: true });

  const mcpScript = path.resolve(__dirname, '../bin/signboard-mcp.js');
  const child = spawn(process.execPath, [mcpScript], {
    env: {
      ...process.env,
      SIGNBOARD_MCP_ALLOWED_ROOTS: tempRoot,
      SIGNBOARD_MCP_READ_ONLY: 'false',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdout = Buffer.alloc(0);
  child.stdout.on('data', (chunk) => {
    stdout = Buffer.concat([stdout, chunk]);
  });

  const payload = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'signboard_create_card',
      arguments: {
        boardRoot: board,
        listName: '000-Todo-stock',
        title: 'Windows Path Card',
        body: 'one\\Ntwo\r\nfirst\nsecond\\nthird\\rfourth\\r\\nfifth\\n'
          + 'C:\\Program Files\\new\\notes.md and "D:\\Files v1.0\\readme.md"\\n'
          + 'See C:\\Users\\new\\notes.md and C:\\Notes\\readme.md or \\\\server\\notes\\readme.md then\\nend',
      },
    },
  });
  const header = `Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n`;
  // Deliberately split header across two chunks before \r\n\r\n, then immediately end stdin!
  child.stdin.write(header.slice(0, 12));
  await new Promise((resolve) => setTimeout(resolve, 30));
  child.stdin.write(header.slice(12) + payload);
  child.stdin.end();

  const exitCode = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  assert.equal(exitCode, 0);

  const responseText = stdout.toString('utf8');
  const boundary = responseText.indexOf('\r\n\r\n');
  assert(boundary > 0, `expected header-framed response after split header + EOF, got: ${responseText}`);
  const parsed = JSON.parse(responseText.slice(boundary + 4));
  assert.equal(parsed.id, 1);
  assert.equal(parsed.result.isError, undefined);
  assert.equal(
    parsed.result.structuredContent.card.body,
    'one\ntwo\nfirst\nsecond\nthird\nfourth\nfifth\n'
      + 'C:\\Program Files\\new\\notes.md and "D:\\Files v1.0\\readme.md"\n'
      + 'See C:\\Users\\new\\notes.md and C:\\Notes\\readme.md or \\\\server\\notes\\readme.md then\nend',
  );
}

async function testObsidianKanbanSettingsStripped(tempRoot) {
  const board = path.join(tempRoot, 'obsidian-kanban-board');
  const sourceFile = path.join(tempRoot, 'Kanban.md');
  await fs.mkdir(board, { recursive: true });
  await fs.writeFile(sourceFile, [
    '---',
    'kanban-plugin: board',
    '---',
    '',
    '## Backlog',
    '',
    '- [ ] Ship clean body',
    '  Notes line',
    '',
    '%% kanban:settings',
    '```',
    '{"kanban-plugin":"board"}',
    '```',
    '%%',
    '',
  ].join('\n'), 'utf8');

  await importObsidian({ boardRoot: board, sourcePaths: [sourceFile] });
  const lists = (await fs.readdir(board)).filter((name) => name.includes('Backlog'));
  assert.equal(lists.length, 1);
  const cards = (await fs.readdir(path.join(board, lists[0]))).filter((name) => name.endsWith('.md'));
  const card = await cardFrontmatter.readCard(path.join(board, lists[0], cards[0]));
  assert(!card.body.includes('kanban:settings'), `kanban:settings leaked into card body: ${card.body}`);
}

async function testExternalCalendarUtf8Folding() {
  const emojiTitle = '🚀'.repeat(30);
  const ics = await buildExternalPublishedCalendarFeed({
    boardRoots: ['/tmp/fake-board'],
    readBoardSettings: async () => ({ workflow: {}, externalPublishedCalendar: { include: true } }),
    listLists: async () => ['000-Todo-stock'],
    listCards: async () => ['000-emoji-ab123.md'],
    readCard: async () => ({
      frontmatter: { title: emojiTitle, due: '2026-09-18' },
      body: '',
    }),
    getBoardName: () => 'Emoji Board',
  });
  for (const line of ics.split('\r\n')) {
    assert(Buffer.byteLength(line, 'utf8') <= 75, `ICS line exceeded 75 UTF-8 bytes (${Buffer.byteLength(line, 'utf8')})`);
    assert(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(line), 'ICS folding split a UTF-16 surrogate pair');
  }
}

async function testAsyncLinuxPacmanAndLinuxCliShim(tempRoot) {
  const pkgPath = path.join(tempRoot, 'signboard_1.7.9_linux_x64.pacman');
  await fs.writeFile(pkgPath, 'fake-pacman', 'utf8');
  const calls = [];
  await installPacmanPackageAsync(pkgPath, async (command, args) => {
    calls.push([command, args]);
    return { status: 0, stdout: 'signboard 1.7.9-1', stderr: '' };
  });
  assert.deepEqual(calls, [
    ['pacman', ['-Qp', pkgPath]],
    ['pkexec', ['pacman', '-U', '--noconfirm', pkgPath]],
  ]);

  const homeDir = path.join(tempRoot, 'linux-shim-home');
  await fs.mkdir(homeDir, { recursive: true });
  const installed = await installCliForCurrentUser({
    executablePath: '/opt/Signboard/Signboard',
    appPath: '/opt/Signboard/resources/app.asar',
    isPackaged: true,
    platform: 'linux',
    shellPath: '/bin/bash',
    homeDir,
  });
  const script = await fs.readFile(installed.scriptPath, 'utf8');
  assert(script.includes('exec env ELECTRON_RUN_AS_NODE=1'), 'Linux CLI shim should exec directly');
  assert(!script.includes('mktemp'), 'Linux CLI shim should not spawn mktemp');
}

async function main() {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-1.7.9-'));
  try {
    await testDotEntriesExcludedFromSnapshotAndListReorder(tempRoot);
    await testSettingsAndFrontmatterBomAndCorruptionProtection(tempRoot);
    await testFileTransactionStaleReapRecovery(tempRoot);
    await testNestedFileTransactions(tempRoot);
    await testFileTransactionRelease(tempRoot);
    await testLinuxZeroBirthtimeFallback();
    await testInsertCardAtTopSkipsUnchangedExistingCards(tempRoot);
    await testFailedMovesPreserveBothLists(tempRoot);
    await testArchiveRestoreWithDsStoreAndSafeAsValidation(tempRoot);
    await testDuplicationPreservesWhitespaceAndSkipsLocks(tempRoot);
    await testBoardDiscoveryDepthAndOverlap(tempRoot);
    await testCliFastIdLookupBooleanFlagsAndTemplatePrefix(tempRoot);
    await testMcpSplitChunkHeaderAndWindowsPathBody(tempRoot);
    await testObsidianKanbanSettingsStripped(tempRoot);
    await testExternalCalendarUtf8Folding();
    await testAsyncLinuxPacmanAndLinuxCliShim(tempRoot);
    console.log('1.7.9 speed and reliability regressions passed.');
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
