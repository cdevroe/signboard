const { createHash } = require('crypto');
const { promises: fs, stat } = require('fs');
const path = require('path');
const { promisify } = require('util');
const { mapFileReads, withFileReadLimit } = require('./fileReadQueue');
const boardLabels = require('./boardLabels');
const cardFrontmatter = require('./cardFrontmatter');
const { resolveCardTimestamps } = require('./cardTimestamps');
const {
  parseTaskListItems,
} = require('./taskList');

const ARCHIVE_DIRECTORY_NAME = 'XXX-Archive';
const statFile = promisify(stat);

// Parsed cards by list, kept only while the file's identity is unchanged.
const MAX_CACHED_LISTS = 200;
const cachedLists = new Map();
// A second write can land in the same timestamp tick, which lasts two seconds on
// some filesystems. A recently changed file is therefore read again until this
// process has seen the same identity for that long. Its own clock is used because
// a file server's clock may be wrong, by hours if its time zone is.
const TIMESTAMP_TICK_MS = 2500;
const RECENT_CHANGE_MS = 48 * 60 * 60 * 1000;

const snapshotNameCollator = new Intl.Collator(undefined, {
  usage: 'sort',
  sensitivity: 'base',
  numeric: true,
  ignorePunctuation: true,
  localeMatcher: 'lookup',
});

function normalizeSnapshotError(error, targetPath) {
  return {
    path: targetPath,
    code: error && typeof error.code === 'string' ? error.code : '',
    message: error && typeof error.message === 'string' ? error.message : String(error || 'Unknown error'),
  };
}

function compareNames(left, right) {
  return snapshotNameCollator.compare(left, right);
}

function getTaskSummaryFromItems(items) {
  const taskItems = Array.isArray(items) ? items : [];
  let completed = 0;

  for (const item of taskItems) {
    if (item && item.isCompleted) {
      completed += 1;
    }
  }

  return {
    total: taskItems.length,
    completed,
    remaining: Math.max(0, taskItems.length - completed),
  };
}

function collectTaskDateValues(items, fieldName, options = {}) {
  const taskItems = Array.isArray(items) ? items : [];
  const includeCompleted = options.includeCompleted === true;
  const values = new Set();

  for (const item of taskItems) {
    if (!item || (!includeCompleted && item.isCompleted)) {
      continue;
    }

    const value = String(item[fieldName] || '').trim();
    if (value) {
      values.add(value);
    }
  }

  return [...values].sort();
}

async function listBoardDirectories(boardRoot, options = {}) {
  const includeArchive = options.includeArchive === true;
  const entries = await withFileReadLimit(() => fs.readdir(boardRoot, { withFileTypes: true }));
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((entryName) => includeArchive || entryName !== ARCHIVE_DIRECTORY_NAME)
    .sort(compareNames);
}

async function listMarkdownCardFileNames(listPath) {
  const entries = await withFileReadLimit(() => fs.readdir(listPath, { withFileTypes: true }));
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort(compareNames);
}

function getFileIdentity(stats) {
  return [stats.dev, stats.ino, stats.size, stats.mtimeMs, stats.ctimeMs].join(':');
}

async function readCachedCard(cardPath, cached) {
  // Stat before reading: a write in between leaves an old identity, never old content.
  const stats = await statFile(cardPath);
  const identity = getFileIdentity(stats);
  const isSameFile = Boolean(cached && cached.identity === identity);
  if (isSameFile && cached.revision) {
    return cached;
  }

  const firstSeenAt = isSameFile ? cached.firstSeenAt : performance.now();
  const changedAt = Math.max(stats.mtimeMs, stats.ctimeMs);
  const isSettled = changedAt > 0 && (performance.now() - firstSeenAt >= TIMESTAMP_TICK_MS
    || Date.now() - changedAt >= RECENT_CHANGE_MS);
  const card = await cardFrontmatter.readCard(cardPath);
  // The path may have led to another file, for example while lists changed places.
  const statsAfterRead = isSettled ? await statFile(cardPath).catch(() => null) : null;
  const isKnownContent = Boolean(statsAfterRead) && getFileIdentity(statsAfterRead) === identity;
  const body = String(card && typeof card.body === 'string' ? card.body : '');
  return {
    identity,
    firstSeenAt,
    revision: isKnownContent ? identity : '',
    stats,
    frontmatter: card && card.frontmatter && typeof card.frontmatter === 'object'
      ? card.frontmatter
      : {},
    body,
    taskItems: parseTaskListItems(body),
  };
}

function createSnapshotCard(cardPath, cardName, card, options) {
  const { revision, stats, frontmatter, body, taskItems } = card;
  const snapshotCard = {
    cardName,
    cardPath,
    revision,
    frontmatter,
    body,
    taskSummary: getTaskSummaryFromItems(taskItems),
    taskStartDates: collectTaskDateValues(taskItems, 'start', { includeCompleted: true }),
    incompleteTaskStartDates: collectTaskDateValues(taskItems, 'start'),
    taskDueDates: collectTaskDateValues(taskItems, 'due', { includeCompleted: true }),
    incompleteTaskDueDates: collectTaskDateValues(taskItems, 'due'),
  };

  if (options.includeTimestamps) {
    snapshotCard.timestamps = resolveCardTimestamps(frontmatter, stats);
  }

  if (options.includeTaskItems) {
    snapshotCard.taskItems = taskItems;
  }

  return snapshotCard;
}

function getListRevision(cardNames, cards) {
  if (!cards.every((card) => card && card.revision)) {
    return '';
  }

  const hash = createHash('sha256');
  cards.forEach((card, index) => hash.update(`${cardNames[index]}\0${card.revision}\0`));
  return hash.digest('hex');
}

async function readSnapshotList(boardRoot, listName, errors, options = {}) {
  const listPath = path.join(boardRoot, listName);
  let cardNames = [];
  let listed = true;

  try {
    cardNames = await listMarkdownCardFileNames(listPath);
  } catch (error) {
    listed = false;
    errors.push(normalizeSnapshotError(error, listPath));
  }

  const cardPaths = cardNames.map((cardName) => `${listPath}${path.sep}${cardName}`);
  const cached = cachedLists.get(listPath) || new Map();
  const cards = await mapFileReads(cardNames, async (cardName, index) => {
    try {
      return await readCachedCard(cardPaths[index], cached.get(cardName));
    } catch (error) {
      errors.push(normalizeSnapshotError(error, cardPaths[index]));
      return null;
    }
  });

  cachedLists.delete(listPath);
  cachedLists.set(listPath, new Map(cardNames.map((cardName, index) => [cardName, cards[index]])));
  if (cachedLists.size > MAX_CACHED_LISTS) {
    cachedLists.delete(cachedLists.keys().next().value);
  }

  let revision = listed ? getListRevision(cardNames, cards) : '';
  if (revision && options.knownListRevisions[listPath] === revision) {
    return { listName, listPath, revision, unchanged: true };
  }

  const snapshotCards = cards.flatMap((card, index) => {
    if (!card) return [];
    try {
      return [createSnapshotCard(cardPaths[index], cardNames[index], card, options)];
    } catch (error) {
      errors.push(normalizeSnapshotError(error, cardPaths[index]));
      revision = ''; // Keep reporting it.
      return [];
    }
  });

  return { listName, listPath, revision, cards: snapshotCards };
}

async function readBoardSnapshot(boardRoot, options = {}) {
  const normalizedBoardRoot = path.resolve(String(boardRoot || ''));
  const includeArchive = options.includeArchive === true;
  const includeBoardSettings = options.includeBoardSettings !== false;
  const snapshotOptions = {
    includeTimestamps: options.includeTimestamps !== false,
    includeTaskItems: options.includeTaskItems !== false,
    // Lists the caller already holds come back as { unchanged: true }.
    knownListRevisions: options.knownListRevisions || {},
  };
  const errors = [];
  const [listNames, boardSettings] = await Promise.all([
    listBoardDirectories(normalizedBoardRoot, { includeArchive }),
    includeBoardSettings
      ? boardLabels.readBoardSettings(normalizedBoardRoot, {
        ensureFile: options.ensureBoardSettings !== false,
      }).catch((error) => {
        errors.push(normalizeSnapshotError(error, path.join(normalizedBoardRoot, 'board-settings.md')));
        return null;
      })
      : Promise.resolve(null),
  ]);

  const lists = await Promise.all(
    listNames.map((listName) => readSnapshotList(normalizedBoardRoot, listName, errors, snapshotOptions)),
  );

  return {
    ok: errors.length === 0,
    boardRoot: normalizedBoardRoot,
    boardName: path.basename(normalizedBoardRoot),
    boardSettings,
    lists,
    errors,
  };
}

module.exports = {
  readBoardSnapshot,
};
