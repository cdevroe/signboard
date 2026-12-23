const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { withFileTransaction } = require('../lib/fileTransaction');
const cards = require('../lib/cardFrontmatter');
const { archiveCard, archiveList, restoreArchivedCard } = require('../lib/archive');
const { reorderCardFilesInList, reorderListDirectories } = require('../lib/cardOrdering');
const { renameList } = require('../lib/cliBoard');

async function fixture(t) {
  const board = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-storage-'));
  t.after(() => fs.rm(board, { recursive: true, force: true }));
  const list = path.join(board, '000-Todo-stock');
  const done = path.join(board, '001-Done-stock');
  const card = path.join(list, '001-one-abcde.md');
  const other = path.join(list, '000-two-fghij.md');
  await fs.mkdir(list);
  await fs.mkdir(done);
  await fs.writeFile(card, '---\ntitle: One\nsignboard_id: abcde\n---\nOriginal body\n');
  await fs.writeFile(other, 'Other card');
  return { board, list, done, card, other };
}

const operations = {
  archive: ({ board, card }) => archiveCard(board, card),
  reorder: ({ list, card, other }) => reorderCardFilesInList(list, [card, other]),
  renameList: ({ board }) => renameList(board, 'Todo', 'Later'),
  reorderLists: ({ board, list, done }) => reorderListDirectories(board, [done, list]),
};

for (const [name, move] of Object.entries(operations)) {
  test(name + ' during a save preserves one edited card and releases all locks', async (t) => {
    const data = await fixture(t);
    const { board, card } = data;
    // Stop at the atomic rename for a card move, or just after it for a folder
    // move. Run the competing operation outside the save's async context.
    const paused = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const rename = fs.rename;
    let intercepted = false;
    t.mock.method(fs, 'rename', async (from, to) => {
      if (intercepted || to !== card || !from.endsWith('.tmp')) return rename(from, to);
      intercepted = true;
      const folder = name.endsWith('List') || name.endsWith('Lists');
      if (folder) await rename(from, to);
      paused.resolve();
      await resume.promise;
      if (!folder) await rename(from, to);
    });
    const saving = cards.updateFrontmatter(card, { title: 'Updated' });
    await Promise.race([paused.promise, saving.then(() => assert.fail('save never paused'))]);
    const open = fs.open;
    const contended = Promise.withResolvers();
    t.mock.method(fs, 'open', async (...args) => {
      try { return await open(...args); }
      catch (error) {
        if (error.code === 'EEXIST' && args[0].endsWith('.sb-lock')) contended.resolve();
        throw error;
      }
    });
    const moving = move(data);
    try {
      await Promise.race([moving, contended.promise]);
    } finally {
      resume.resolve();
      await Promise.all([saving, moving]);
    }
    const paths = await fs.readdir(board, { recursive: true });
    const matches = paths.filter((p) => p.endsWith('-abcde.md'));
    assert.equal(matches.length, 1, JSON.stringify(paths));
    const target = path.join(board, matches[0]);
    assert.notEqual(target, card);
    const saved = await cards.readCard(target);
    assert.equal(saved.frontmatter.title, 'Updated');
    assert.equal(saved.body.trim(), 'Original body');
    assert.deepEqual(paths.filter((p) => /\.sb-lock(\.reap)?$|\.tmp$/.test(p)), []);
    await withFileTransaction(target, () => fs.access(target), { timeoutMs: 100 });
  });
}

test('a replacement with the same PID survives the first cleanup attempt', async (t) => {
  const { card } = await fixture(t);
  const lock = card + '.sb-lock';
  await withFileTransaction(card, async () => {
    await fs.rename(lock, lock + '.old');
    await fs.writeFile(lock, String(process.pid), { flag: 'wx' });
  });
  assert.equal(await fs.readFile(lock, 'utf8'), String(process.pid));
  await assert.rejects(withFileTransaction(card, () => assert.fail('overlapping write'),
    { timeoutMs: 0 }), /Another Signboard process/);
});

test('an interrupted write preserves the original and allows an immediate retry', async (t) => {
  const { card, list } = await fixture(t);
  const before = await fs.readFile(card, 'utf8');
  const rename = fs.rename;
  const write = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === card) throw Object.assign(new Error('write interrupted'), { code: 'EIO' });
    return rename(from, to);
  });
  await assert.rejects(cards.updateFrontmatter(card, { title: 'Interrupted' }), /write interrupted/);
  write.mock.restore();
  assert.equal(await fs.readFile(card, 'utf8'), before);
  assert.equal((await fs.readdir(list)).length, 2);
  await cards.updateFrontmatter(card, { title: 'Retry' });
});

for (const persistent of [false, true]) {
  test('restore remains committed after ' + (persistent ? 'persistent' : 'temporary') + ' cleanup failure', async (t) => {
    const { board, card, list, other, done } = await fixture(t);
    await fs.unlink(other);
    const { archivedListPath } = await archiveList(board, list);
    const source = path.join(archivedListPath, path.basename(card));
    const rm = fs.rm;
    let attempts = 0;
    t.mock.method(fs, 'rm', async (file, options) => {
      if (path.dirname(file) === archivedListPath && (++attempts === 1 || persistent)) {
        throw Object.assign(new Error('sharing violation'), { code: 'EBUSY' });
      }
      return rm(file, options);
    });
    const result = await restoreArchivedCard(board, source, done);
    assert.equal(result.ok, true);
    assert.equal(result.removedEmptyArchiveList, !persistent);
    assert.ok(attempts > 1);
    assert.equal((await cards.readCard(result.restoredCardPath)).body.trim(), 'Original body');
    await assert.rejects(fs.stat(source), { code: 'ENOENT' });
    if (persistent) await fs.access(path.join(archivedListPath, '.signboard-archive.json'));
  });
}

test('a late editor save cannot recreate a moved card or list', async (t) => {
  const { board, card } = await fixture(t);
  const edit = await cards.readCard(card);
  const archived = await archiveCard(board, card);
  await assert.rejects(cards.writeCard(card, edit, { boardRoot: board, requireExisting: true }), { code: 'ENOENT' });
  await assert.rejects(fs.stat(card), { code: 'ENOENT' });
  await fs.access(archived.archivedCardPath);
  await renameList(board, 'Todo', 'Later');
  await assert.rejects(cards.updateFrontmatter(card, { title: 'Late' }), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.dirname(card)), { code: 'ENOENT' });
});

test('a live replacement survives stale lock inspection', async (t) => {
  const { card } = await fixture(t);
  const lock = card + '.sb-lock';
  await fs.writeFile(lock, '99999999');
  const lstat = fs.lstat;
  let replaced = false;
  t.mock.method(fs, 'lstat', async (file, options) => {
    if (file === lock && !replaced) {
      await fs.rename(lock, lock + '.old');
      await fs.writeFile(lock, String(process.pid), { flag: 'wx' });
      replaced = true;
    }
    return lstat(file, options);
  });
  await assert.rejects(withFileTransaction(card, () => assert.fail('overlapping write'),
    { timeoutMs: 0 }), /Another Signboard process/);
  assert.equal(replaced, true);
  assert.equal(await fs.readFile(lock, 'utf8'), String(process.pid));
});

test('independent processes serialize edits without losing either change', async (t) => {
  const { execFile } = require('node:child_process');
  const { promisify } = require('node:util');
  const { card, board } = await fixture(t);
  const edit = (field) => promisify(execFile)(process.execPath, ['-e', `
    const cards = require('./lib/cardFrontmatter');
    const { withCardTransaction } = require('./lib/fileTransaction');
    const [card, field] = process.argv.slice(1);
    withCardTransaction(card, async () => {
      const data = await cards.readCard(card);
      await new Promise(resolve => setTimeout(resolve, 50));
      data.frontmatter[field] = 'saved';
      await cards.writeCard(card, data);
    }).catch(error => { console.error(error); process.exitCode = 1; });
  `, card, field], { cwd: path.resolve(__dirname, '..'), timeout: 15000 });
  await Promise.all([edit('first'), edit('second')]);
  const saved = await cards.readCard(card);
  assert.equal(saved.frontmatter.first, 'saved');
  assert.equal(saved.frontmatter.second, 'saved');
  assert.deepEqual((await fs.readdir(board, { recursive: true })).filter(p => p.includes('.sb-lock')), []);
});
