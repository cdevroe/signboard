const fs = require('fs').promises;
const path = require('path');
const { syncDirectory } = require('./atomicFile');
const { randomUUID } = require('crypto');
const { withBoardMutation, withFileTransaction } = require('./fileTransaction');

const RECOVERY_FILE = '.signboard-list-order.json';
const retryDelays = [50, 150, 300];

async function renameListWithRetry(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try { return await fs.rename(from, to); }
    catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= retryDelays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}

async function unlinkWithRetry(filePath) {
  for (let attempt = 0; ; attempt += 1) {
    try { return await fs.unlink(filePath); }
    catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= retryDelays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}

// Older versions used this file both as a journal and as their only lock.
// Never infer a rename from a leftover journal. Only retire it when one
// complete, unambiguous layout is already present and the workflow agrees.
function settledLayout(record, children, applyPrefix) {
  if (record?.version !== 1 || !Array.isArray(record.entries) || !record.entries.length) return null;
  const byName = new Map(children.map((entry) => [entry.name, entry]));
  if (children.some((child) => child.name.toLowerCase().startsWith('__sbtmp-'))) return null;
  const seen = new Set();
  const expectedNames = new Set();
  const temporaryNames = new Set();
  let layout;
  for (const [index, entry] of record.entries.entries()) {
    const { original, temporary, final } = entry || {};
    if (typeof original !== 'string' || !original || original !== original.trim() ||
        /[\\/\0]/.test(original) || original.startsWith('.') || /^(__sbtmp-|XXX-Archive$)/i.test(original) ||
        final !== applyPrefix(original, index)) return null;

    for (const name of new Set([original, final])) {
      const key = name.toLowerCase();
      if (seen.has(key)) return null;
      seen.add(key);
      expectedNames.add(name);
      if (byName.has(name) && !byName.get(name).isDirectory()) return null;
    }
    if (original === final) {
      if (temporary !== null || !byName.has(original)) return null;
      continue;
    }
    if (typeof temporary !== 'string' || !/^__sbtmp-\d+-[a-z0-9]{0,6}-\d{3,}\.tmp$/.test(temporary) ||
        temporaryNames.has(temporary) || byName.has(original) === byName.has(final)) return null;
    temporaryNames.add(temporary);
    const state = byName.has(original) ? 'original' : 'final';
    if (layout && state !== layout) return null;
    layout = state;
  }
  if (children.some(({ name }) => seen.has(name.toLowerCase()) && !expectedNames.has(name))) return null;
  return layout;
}

async function checkListOrderRecovery(boardRoot, file, applyPrefix, prepareSettings) {
  let stat;
  try { stat = await fs.lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  const blocked = new Error(`List order recovery is required. Back up the entire board including ${RECOVERY_FILE}. Keep all folder names unchanged and contact Signboard support before making further list changes.`);
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw blocked;
  if (Date.now() - stat.mtimeMs < 30_000) {
    throw new Error('List order recovery is required. Another reorder may still be running. Wait 30 seconds and retry. Keep the board folders and .signboard-list-order.json intact.');
  }
  let record;
  try { record = JSON.parse(await fs.readFile(file, 'utf8')); }
  catch { throw blocked; }
  const children = await fs.readdir(boardRoot, { withFileTypes: true });
  const layout = settledLayout(record, children, applyPrefix);
  if (!layout) throw blocked;

  // If the settings still point to the other layout, the commit may be partial.
  const transitions = record.entries.map(({ original, final }) => {
    const from = layout === 'final' ? original : final;
    const to = layout === 'final' ? final : original;
    return { originalSourcePath: path.join(boardRoot, from), finalPath: path.join(boardRoot, to), finalEntryName: to };
  });
  if (await prepareSettings(boardRoot, transitions)) throw blocked;
  const latest = await fs.lstat(file);
  if (!latest.isFile() || latest.ino !== stat.ino ||
      latest.mtimeMs !== stat.mtimeMs || latest.size !== stat.size) throw blocked;
  await renameListWithRetry(file, path.join(boardRoot, `.signboard-list-order.recovered-${randomUUID()}.json`));
  await syncDirectory(boardRoot);
}

function withListOrderGuard(boardRoot, applyPrefix, prepareSettings, action) {
  const file = path.join(boardRoot, RECOVERY_FILE);
  // Hold a separate lock through inspection, journal rotation and all renames.
  return withBoardMutation(boardRoot, () => withFileTransaction(file, async () => {
    await checkListOrderRecovery(boardRoot, file, applyPrefix, prepareSettings);
    return action();
  }, { createDirectory: false }));
}

async function prepareListOrderRecovery(boardRoot, entries, stagedEntries) {
  const file = path.join(boardRoot, RECOVERY_FILE);
  // Exclusive creation also prevents two cooperating reorders from staging at once.
  const handle = await fs.open(file, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify({ version: 1, entries: entries.map((entry) => ({
      original: path.basename(entry.originalSourcePath),
      temporary: stagedEntries.find((staged) => staged.originalPath === entry.originalSourcePath)?.tempEntryName || null,
      final: entry.finalEntryName,
    })) }, null, 2) + '\n');
    await handle.sync();
  } finally { await handle.close().catch(() => {}); }
  await syncDirectory(boardRoot);
  return {
    rename: renameListWithRetry,
    async restore(from, to) {
      // Never overwrite a folder created by another writer during recovery.
      try { await fs.lstat(to); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return renameListWithRetry(from, to);
      }
      throw new Error(`Cannot restore ${path.basename(from)}: ${path.basename(to)} already exists.`);
    },
    async finish() { await unlinkWithRetry(file); },
    incomplete(error, failures) {
      return new AggregateError([error, ...failures],
        `List order recovery is incomplete. Preserve ${RECOVERY_FILE} and the board folders; original and temporary names are recorded there.`);
    },
  };
}

module.exports = { withListOrderGuard, prepareListOrderRecovery };
