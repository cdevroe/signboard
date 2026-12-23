const fs = require('fs').promises;
const path = require('path');
const yaml = require('js-yaml');
const { YAML_FRONTMATTER_REGEX } = require('./yamlFrontmatter');
const { atomicWriteFile, renameWithWindowsRetry } = require('./atomicFile');
const cardFrontmatter = require('./cardFrontmatter');
const { mapFileReads } = require('./fileReadQueue');
const { withBoardMutation, withFileTransaction } = require('./fileTransaction');
const { getIncompleteTaskListDueDates } = require('./taskList');
const { withListOrderGuard, prepareListOrderRecovery } = require('./listOrderRecovery');

const cardSortCollator = new Intl.Collator(undefined, {
  usage: 'sort',
  sensitivity: 'base',
  numeric: true,
  ignorePunctuation: true,
  localeMatcher: 'lookup',
});

function toNumberedPrefix(value) {
  return String(value).padStart(3, '0');
}

function applyCardPrefix(fileName, prefix) {
  const normalized = String(fileName || '').trim();
  const nextPrefix = toNumberedPrefix(prefix);

  if (/^\d+-/.test(normalized)) {
    return normalized.replace(/^\d+/, nextPrefix);
  }

  if (normalized.endsWith('.md')) {
    const baseName = normalized.slice(0, -3).replace(/^-+/, '');
    return `${nextPrefix}-${baseName}.md`;
  }

  return `${nextPrefix}-${normalized}`;
}

function applyNumberedPrefix(entryName, prefix) {
  const normalized = String(entryName || '').trim();
  const nextPrefix = toNumberedPrefix(prefix);

  if (/^\d+-/.test(normalized)) {
    return normalized.replace(/^\d+/, nextPrefix);
  }

  return `${nextPrefix}-${normalized.replace(/^-+/, '')}`;
}

function isCardFileEntry(entry) {
  return entry.isFile() && !entry.name.startsWith('.') && entry.name.endsWith('.md');
}

async function listCardFiles(listPath) {
  const entries = await fs.readdir(listPath, { withFileTypes: true });
  return entries
    .filter(isCardFileEntry)
    .map((entry) => entry.name)
    .sort((left, right) => cardSortCollator.compare(left, right));
}

function pathKey(targetPath) {
  return process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function restoreRenameIfPossible(fromPath, toPath) {
  try {
    if ((await pathExists(fromPath)) && !(await pathExists(toPath))) {
      await renameWithWindowsRetry(fromPath, toPath);
    }
  } catch {
    // Best-effort rollback only; keep the original failure as the actionable error.
  }
}

async function getDirectoryEntryNames(directoryPath, predicate) {
  const entries = await fs.readdir(directoryPath, { withFileTypes: true });
  return entries
    .filter((entry) => (typeof predicate === 'function' ? predicate(entry) : true))
    .map((entry) => entry.name)
    .sort((left, right) => cardSortCollator.compare(left, right));
}

async function getExistingOrderedSources(sourcePaths, knownExistingKeys = null) {
  const sources = [];
  const seen = new Set();

  for (const sourcePath of Array.isArray(sourcePaths) ? sourcePaths : []) {
    const sourcePathText = String(sourcePath || '').trim();
    if (!sourcePathText) {
      continue;
    }

    const normalizedPath = path.resolve(sourcePathText);
    const normalizedKey = pathKey(normalizedPath);
    if (seen.has(normalizedKey)) {
      continue;
    }

    if (!(knownExistingKeys && knownExistingKeys.has(normalizedKey)) && !(await pathExists(normalizedPath))) {
      continue;
    }

    seen.add(normalizedKey);
    sources.push(normalizedPath);
  }

  return sources;
}

function assertNoDuplicateFinalNames(finalNames) {
  const seen = new Set();
  for (const finalName of finalNames) {
    const collisionKey = process.platform === 'win32' ? finalName.toLowerCase() : finalName;
    if (seen.has(collisionKey)) {
      throw new Error(`ORDER_COLLISION:${finalName}`);
    }
    seen.add(collisionKey);
  }
}

async function reorderEntriesInDirectory({
  directoryPath,
  orderedSourcePaths,
  currentEntryNames,
  applyPrefix,
  prepareCommit,
  prepareRecovery,
}) {
  const resolvedDirectoryPath = path.resolve(directoryPath);
  const currentEntries = Array.isArray(currentEntryNames) ? currentEntryNames : [];
  const currentPaths = currentEntries.map((entryName) => path.join(resolvedDirectoryPath, entryName));
  const currentPathByKey = new Map(currentPaths.map((entryPath) => [pathKey(entryPath), entryPath]));
  const finalSources = (await getExistingOrderedSources(orderedSourcePaths, currentPathByKey))
    .map((sourcePath) => currentPathByKey.get(pathKey(sourcePath)) || sourcePath);
  const finalSourceKeySet = new Set(finalSources.map((sourcePath) => pathKey(sourcePath)));

  for (const currentPath of currentPaths) {
    const key = pathKey(currentPath);
    if (!finalSourceKeySet.has(key)) {
      finalSources.push(currentPath);
      finalSourceKeySet.add(key);
    }
  }

  const finalNames = finalSources.map((sourcePath, index) => applyPrefix(path.basename(sourcePath), index));
  assertNoDuplicateFinalNames(finalNames);
  const finalEntries = finalSources.map((sourcePath, index) => ({
    originalSourcePath: sourcePath,
    finalEntryName: finalNames[index],
    finalPath: path.join(resolvedDirectoryPath, finalNames[index]),
    wasExistingEntry: currentPathByKey.has(pathKey(sourcePath)),
  }));
  const changedCurrentPathSet = new Set(
    finalEntries
      .filter((entry) => entry.wasExistingEntry && entry.originalSourcePath !== entry.finalPath)
      .map((entry) => entry.originalSourcePath),
  );

  const commit = prepareCommit ? await prepareCommit(finalEntries) : null;
  const stagedEntries = [];
  const stagedByPath = new Map();
  const finalizedEntries = [];
  const tempToken = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const plannedStages = currentEntries.flatMap((originalEntryName, index) => {
    const originalPath = path.join(resolvedDirectoryPath, originalEntryName);
    if (!changedCurrentPathSet.has(originalPath)) return [];
    const tempEntryName = `__sbtmp-${tempToken}-${String(index).padStart(3, '0')}.tmp`;
    return [{ originalEntryName, originalPath, tempEntryName, tempPath: path.join(resolvedDirectoryPath, tempEntryName) }];
  });
  const recovery = prepareRecovery && plannedStages.length
    ? await prepareRecovery(finalEntries, plannedStages) : null;
  const rename = recovery ? recovery.rename : (from, to) => renameWithWindowsRetry(from, to);

  try {
    for (const stagedEntry of plannedStages) {
      await rename(stagedEntry.originalPath, stagedEntry.tempPath);
      stagedEntries.push(stagedEntry);
      stagedByPath.set(stagedEntry.originalPath, stagedEntry);
    }

    for (let index = 0; index < finalSources.length; index += 1) {
      const sourcePath = finalSources[index];
      const stagedEntry = stagedByPath.get(sourcePath);
      const fromPath = stagedEntry ? stagedEntry.tempPath : sourcePath;
      const finalEntryName = finalNames[index];
      const finalPath = path.join(resolvedDirectoryPath, finalEntryName);
      if (fromPath === finalPath) {
        continue;
      }
      await rename(fromPath, finalPath);
      finalizedEntries.push({
        originalSourcePath: sourcePath,
        finalEntryName,
        finalPath,
        restorePath: stagedEntry ? stagedEntry.tempPath : sourcePath,
        wasExistingEntry: currentPathByKey.has(pathKey(sourcePath)),
      });
    }
    if (commit) await commit();
  } catch (error) {
    const failures = [];
    const restore = async (from, to) => {
      try {
        if (recovery) await recovery.restore(from, to);
        else await restoreRenameIfPossible(from, to);
      } catch (failure) { failures.push(failure); }
    };
    for (const finalizedEntry of finalizedEntries.slice().reverse()) {
      await restore(finalizedEntry.finalPath, finalizedEntry.restorePath);
    }

    for (const stagedEntry of stagedEntries.slice().reverse()) {
      await restore(stagedEntry.tempPath, stagedEntry.originalPath);
    }
    if (recovery) {
      if (!failures.length) {
        try { await recovery.finish(); } catch (failure) { failures.push(failure); }
      }
      if (failures.length) throw recovery.incomplete(error, failures);
    }
    throw error;
  }

  if (recovery) {
    try { await recovery.finish(); }
    catch (error) { throw new Error(`List order was saved, but its recovery record could not be removed. Preserve .signboard-list-order.json before further list changes.`, { cause: error }); }
  }

  return finalEntries;
}

function insertCardFileAtTop(listPath, sourcePath, sourceFileName, commitCard) {
  return withBoardMutation(path.dirname(path.resolve(listPath)),
    () => insertCardFileAtTopUnderLock(listPath, sourcePath, sourceFileName, commitCard));
}

async function insertCardFileAtTopUnderLock(listPath, sourcePath, sourceFileName, commitCard) {
  const resolvedListPath = path.resolve(listPath);
  const resolvedSourcePath = path.resolve(sourcePath);
  const insert = () => insertResolvedCardAtTop(resolvedListPath, resolvedSourcePath, sourceFileName, commitCard);
  // A writer still holding the original path could recreate the source after
  // a cross-list rename. Wait for it before reading the destination order.
  if (pathKey(path.dirname(resolvedSourcePath)) !== pathKey(resolvedListPath)) {
    return withFileTransaction(resolvedSourcePath, insert, { createDirectory: false });
  }
  return insert();
}

async function insertResolvedCardAtTop(resolvedListPath, resolvedSourcePath, sourceFileName, commitCard) {
  const currentCardFiles = await listCardFiles(resolvedListPath);
  const insertedFileName = applyCardPrefix(sourceFileName || path.basename(resolvedSourcePath), 0);
  const finalizedEntries = await reorderEntriesInDirectory({
    directoryPath: resolvedListPath,
    orderedSourcePaths: [resolvedSourcePath],
    currentEntryNames: currentCardFiles,
    applyPrefix: (entryName, index) => (index === 0 ? insertedFileName : applyCardPrefix(entryName, index)),
    prepareCommit: ([first]) => {
      // General reorders skip vanished sources. An insertion must never
      // give the requested filename to the first unrelated destination card.
      if (!first || pathKey(first.originalSourcePath) !== pathKey(resolvedSourcePath)) {
        throw new Error('Source card is missing. Refresh the board and retry.');
      }
      return commitCard ? () => commitCard(first.finalPath) : null;
    },
  });

  return finalizedEntries[0].finalEntryName;
}

function reorderCardFilesInList(listPath, orderedCardPaths) {
  return withBoardMutation(path.dirname(path.resolve(listPath)),
    () => reorderCardFilesInListUnderLock(listPath, orderedCardPaths));
}

async function reorderCardFilesInListUnderLock(listPath, orderedCardPaths) {
  const resolvedListPath = path.resolve(listPath);
  const currentCardFiles = await listCardFiles(resolvedListPath);
  const finalizedEntries = await reorderEntriesInDirectory({
    directoryPath: resolvedListPath,
    orderedSourcePaths: orderedCardPaths,
    currentEntryNames: currentCardFiles,
    applyPrefix: applyCardPrefix,
  });

  return finalizedEntries.map((entry) => ({
    sourcePath: entry.originalSourcePath,
    cardFile: entry.finalEntryName,
    cardPath: entry.finalPath,
    wasExistingCard: entry.wasExistingEntry,
  }));
}

function getCardDueDateForOrdering(card) {
  const cardDueDate = String(card && card.frontmatter && card.frontmatter.due || '').trim();
  if (cardDueDate) {
    return cardDueDate;
  }

  const taskDueDates = getIncompleteTaskListDueDates(card && card.body || '');
  return taskDueDates[0] || '';
}

function reorderCardFilesInListByDueDate(listPath, options = {}) {
  return withBoardMutation(path.dirname(path.resolve(listPath)),
    () => reorderCardFilesInListByDueDateUnderLock(listPath, options));
}

async function reorderCardFilesInListByDueDateUnderLock(listPath, options = {}) {
  const resolvedListPath = path.resolve(listPath);
  const readCard = typeof options.readCard === 'function'
    ? options.readCard
    : cardFrontmatter.readCard;
  const currentCardFiles = await listCardFiles(resolvedListPath);
  const orderedCards = await mapFileReads(currentCardFiles, async (cardFile, originalIndex) => {
    const sourcePath = path.join(resolvedListPath, cardFile);
    const card = await readCard(sourcePath);

    return {
      sourcePath,
      dueDate: getCardDueDateForOrdering(card),
      originalIndex,
    };
  });

  orderedCards.sort((left, right) => {
    if (left.dueDate && right.dueDate && left.dueDate !== right.dueDate) {
      return left.dueDate.localeCompare(right.dueDate);
    }
    if (left.dueDate && !right.dueDate) {
      return -1;
    }
    if (!left.dueDate && right.dueDate) {
      return 1;
    }
    return left.originalIndex - right.originalIndex;
  });

  const dueDateBySourcePath = new Map(
    orderedCards.map((entry) => [entry.sourcePath, entry.dueDate]),
  );
  const reorderedCards = await reorderCardFilesInListUnderLock(
    resolvedListPath,
    orderedCards.map((entry) => entry.sourcePath),
  );

  return {
    cards: reorderedCards.map((entry) => ({
      ...entry,
      dueDate: dueDateBySourcePath.get(entry.sourcePath) || '',
    })),
    changed: reorderedCards.some((entry) => entry.sourcePath !== entry.cardPath),
    datedCardCount: orderedCards.filter((entry) => entry.dueDate).length,
  };
}

// Workflow overrides can use directory names, so changing prefixes must keep
// those references attached to the same list. Prepare before renaming; a failed
// settings write uses the same directory rollback as a failed rename.
async function prepareListOrderSettings(boardRoot, entries) {
  const names = new Map(entries.filter((entry) => entry.originalSourcePath !== entry.finalPath)
    .map((entry) => [path.basename(entry.originalSourcePath).toLowerCase(), entry.finalEntryName]));
  if (!names.size) return null;
  for (const name of ['board-settings.md', 'labels.md']) {
    const file = path.join(boardRoot, name);
    const original = await fs.readFile(file, 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (original === null) continue;
    const cleanOriginal = original.replace(/^\uFEFF/, '');
    const match = cleanOriginal.match(YAML_FRONTMATTER_REGEX);
    if (!match) return null;
    const settings = yaml.load(match[1] || '', { schema: yaml.JSON_SCHEMA });
    let changed = false;
    for (const key of ['completedListNames', 'completedLists', 'ignoredCompletedListNames']) {
      if (!Array.isArray(settings?.workflow?.[key])) continue;
      settings.workflow[key] = settings.workflow[key].map((value) => {
        const next = names.get(String(value).trim().toLowerCase());
        if (next) changed = true;
        return next || value;
      });
    }
    if (!changed) return null;
    const next = `---\n${yaml.dump(settings, { schema: yaml.JSON_SCHEMA, lineWidth: -1, noRefs: true })}---\n${cleanOriginal.slice(match[0].length)}`;
    return async () => {
      if (await fs.readFile(file, 'utf8') !== original) throw new Error('Board settings changed during list reorder; retry.');
      await atomicWriteFile(file, next, 'utf8');
    };
  }
  return null;
}

async function reorderListDirectories(boardRoot, orderedListPaths) {
  const resolvedBoardRoot = path.resolve(boardRoot);
  return withListOrderGuard(resolvedBoardRoot, applyNumberedPrefix, prepareListOrderSettings,
    () => reorderListsUnderLock(resolvedBoardRoot, orderedListPaths));
}

async function reorderListsUnderLock(resolvedBoardRoot, orderedListPaths) {
  const currentListDirectories = await getDirectoryEntryNames(
    resolvedBoardRoot,
    (entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'XXX-Archive',
  );
  if (currentListDirectories.some((name) => name.startsWith('__sbtmp-'))) {
    throw new Error('Unfinished list renames were found. Preserve the board folders and recover their original names before reordering.');
  }
  const finalizedEntries = await reorderEntriesInDirectory({
    directoryPath: resolvedBoardRoot,
    orderedSourcePaths: orderedListPaths,
    currentEntryNames: currentListDirectories,
    applyPrefix: applyNumberedPrefix,
    prepareCommit: (entries) => prepareListOrderSettings(resolvedBoardRoot, entries),
    prepareRecovery: (entries, stages) => prepareListOrderRecovery(resolvedBoardRoot, entries, stages),
  });

  return finalizedEntries.map((entry) => ({
    sourcePath: entry.originalSourcePath,
    listDirectoryName: entry.finalEntryName,
    listPath: entry.finalPath,
    wasExistingList: entry.wasExistingEntry,
  }));
}

function createListDirectory(listPath) {
  return withListOrderGuard(path.dirname(listPath), applyNumberedPrefix, prepareListOrderSettings,
    () => fs.mkdir(listPath));
}

module.exports = {
  createListDirectory,
  isCardFileEntry,
  listCardFiles,
  insertCardFileAtTop,
  reorderCardFilesInList,
  reorderCardFilesInListByDueDate,
  reorderListDirectories,
};
