const assert = require('node:assert/strict');
const nodeFs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const fs = nodeFs.promises;
const originalStat = nodeFs.stat;
let serverTime = 0;
let activeStats = 0;
let peakStats = 0;
let afterStat = null;
nodeFs.stat = (target, done) => {
  peakStats = Math.max(peakStats, activeStats += 1);
  originalStat(target, async (error, stats) => {
    activeStats -= 1;
    if (afterStat && afterStat.target === target) {
      const { run } = afterStat;
      afterStat = null;
      await run();
    }
    if (stats && serverTime) Object.assign(stats, { mtimeMs: serverTime, ctimeMs: serverTime });
    done(error, stats);
  });
};
const { readBoardSnapshot } = require('../lib/boardSnapshot');

const OLD = new Date(Date.now() - 60_000);

async function main() {
  const board = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-snapshot-reuse-'));
  const list = path.join(board, '000-To-do-stock');
  const card = path.join(list, '000-alpha-abcde.md');
  const other = path.join(list, '001-beta-fghij.md');
  const write = (file, title) => fs.writeFile(file, `---\ntitle: ${title}\n---\nBody\n`);
  const read = (known = {}) => readBoardSnapshot(board, { includeBoardSettings: false, knownListRevisions: known });
  const titles = (snapshot) => snapshot.lists[0].cards.map((entry) => entry.frontmatter.title);

  try {
    await fs.mkdir(list);
    await write(card, 'Alpha');
    await write(other, 'Beta');

    // Files this new may change again within one timestamp tick.
    const fresh = await read();
    assert.equal(fresh.lists[0].revision, '');
    await write(card, 'Omega'); // Same size, same second.
    assert.deepEqual(titles(await read()), ['Omega', 'Beta']);

    // Nor may a file server whose clock is a time zone behind hide such an edit.
    serverTime = Date.now() - 14 * 60 * 60 * 1000;
    await read();
    await write(card, 'Delta');
    assert.deepEqual(titles(await read()), ['Delta', 'Beta']);
    serverTime = 0;
    await write(card, 'Omega');
    await read();

    // ctime cannot be set back, so wait out the fresh window once.
    await new Promise((resolve) => setTimeout(resolve, 2600));
    const settled = await read();
    const known = { [list]: settled.lists[0].revision };
    assert.match(known[list], /^[a-f0-9]{64}$/);
    assert.deepEqual((await read(known)).lists, [
      { listName: '000-To-do-stock', listPath: list, revision: known[list], unchanged: true },
    ]);
    assert.deepEqual(titles(await read({ [list]: 'stale' })), ['Omega', 'Beta']);

    // A same-size edit that restores the modification time is still noticed.
    const { mtime } = await fs.stat(card);
    await write(card, 'Gamma');
    await fs.utimes(card, mtime, mtime);
    assert.deepEqual(titles(await read(known)), ['Gamma', 'Beta']);

    // So are an atomic replacement, a rename and a removal.
    await write(path.join(board, 'next.md'), 'Delta');
    await fs.utimes(path.join(board, 'next.md'), OLD, OLD);
    await fs.rename(path.join(board, 'next.md'), card);
    assert.deepEqual(titles(await read(known)), ['Delta', 'Beta']);
    await fs.rename(card, path.join(list, '002-alpha-abcde.md'));
    assert.deepEqual(titles(await read(known)), ['Beta', 'Delta']);
    await fs.rm(other);
    assert.deepEqual(titles(await read(known)), ['Delta']);

    // A list with an unreadable card must keep reporting it.
    if (process.platform !== 'win32' && process.getuid() !== 0) {
      await write(other, 'Hidden');
      await fs.chmod(other, 0);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const partial = await read(known);
        assert.equal(partial.ok, false);
        assert.equal(partial.lists[0].revision, '');
        assert.deepEqual(titles(partial), ['Delta']);
      }
    }

    // Two lists change places between checking a card and reading it, then change back.
    const [left, right] = ['010-Left-stock', '011-Right-stock'].map((name) => path.join(board, name));
    const swap = async () => {
      await fs.rename(left, `${left}-next`);
      await fs.rename(right, left);
      await fs.rename(`${left}-next`, right);
    };
    for (const [folder, title] of [[left, 'Left'], [right, 'Right']]) {
      await fs.mkdir(folder);
      await write(path.join(folder, '000-task.md'), title);
    }
    serverTime = Date.now() - 72 * 60 * 60 * 1000; // Old enough to be kept at once.
    afterStat = { target: path.join(left, '000-task.md'), run: swap };
    await read();
    assert.equal(afterStat, null);
    await swap();
    const swapped = (await read()).lists.filter((entry) => /Left|Right/.test(entry.listName));
    assert.deepEqual(swapped.map((entry) => entry.cards[0].frontmatter.title), ['Left', 'Right']);
    serverTime = 0;

    // A card whose dates cannot be read is reported. The others still load.
    serverTime = Date.now() - 72 * 60 * 60 * 1000;
    await fs.writeFile(path.join(left, '001-broken.md'), '---\ntitle: Broken\ncreatedAt: {toString: 2026-01-01}\n---\n');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const partial = await read();
      const damaged = partial.lists.find((entry) => entry.listPath === left);
      assert.deepEqual(partial.errors.map((error) => error.path).filter((file) => file !== other), [path.join(left, '001-broken.md')]);
      assert.deepEqual([damaged.revision, damaged.cards.length], ['', 1]);
    }
    serverTime = 0;

    // Checking files that did not change shares the read queue too.
    await fs.rm(other, { force: true });
    await Promise.all(Array.from({ length: 100 }, (_, index) => write(path.join(list, `${100 + index}-more-aaaaa.md`), 'More')));
    peakStats = 0;
    await Promise.all([read(), read()]);
    assert(peakStats <= 16, `unbounded file checks: ${peakStats}`);
  } finally {
    await fs.rm(board, { recursive: true, force: true });
  }
  console.log('Snapshot reuse regressions passed (fresh, slow server clock, same-size, replaced, renamed, removed, swapped, damaged and unreadable cards).');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
