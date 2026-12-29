const { hash } = require('crypto');
const { promises: fs, stat } = require('fs');
const path = require('path');
const { promisify } = require('util');
const { serialize } = require('v8');
const { mapFileReads, withFileReadLimit } = require('./fileReadQueue');
const boardLabels = require('./boardLabels');
const cardFrontmatter = require('./cardFrontmatter');
const { resolveCardTimestamps } = require('./cardTimestamps');
const {
  parseTaskListItems,
} = require('./taskList');

const ARCHIVE_DIRECTORY_NAME = 'XXX-Archive';
const statFile = promisify(stat);

// Parsed cards of lists that are being watched, so a change event can drop them.
const cachedLists = new Map();
let forgetCount = 0;
// A second write can land in the same timestamp tick, which lasts two seconds on
// some filesystems. A recently changed file is therefore read again until this
// process has seen the same identity for that long. Its own clock is used because
// a file server's clock may be wrong, by hours if its time zone is.
const TIMESTAMP_TICK_MS = 2500;
const RECENT_CHANGE_MS = 48 * 60 * 60 * 1000;
// Network drives may not report every change, so kept cards are read again at times.
const MAX_KEPT_CARD_AGE_MS = 30 * 1000;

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
  return [stats.dev, stats.ino, stats.nlink, stats.size, stats.mtimeMs, stats.ctimeMs, stats.birthtimeMs].join(':');
}

// Change events may spell a name differently from the folder listing.
function getCacheKey(cardName) {
  return cardName.normalize('NFC').toLowerCase();
}

// Call for every change event, with the name it reports. The folder in that name is
// ignored, because a watcher keeps its old path when its list is renamed. When the
// name matches nothing, or may be a Windows short name, every card is read again.
function forgetCachedCards(changedName) {
  const key = getCacheKey(path.basename(String(changedName || '')));
  let isKnown = false;
  const isShortName = key.includes('~');
  forgetCount += 1;
  for (const [listPath, cards] of cachedLists) {
    if (cards.has(key)) {
      cards.set(key, null); // One write can cause several events.
      isKnown = true;
    }
    if (getCacheKey(path.basename(listPath)) === key) {
      cards.clear();
      isKnown = true;
    }
  }
  if (!isKnown || isShortName) {
    cachedLists.clear();
  }
}

async function readCachedCard(cardPath, cached, canKeep, options) {
  const readAt = performance.now();
  // Stat before reading: a write in between leaves an old identity, never old content.
  const stats = canKeep || options.includeTimestamps ? await statFile(cardPath) : null;
  const identity = stats ? getFileIdentity(stats) : '';
  const isSameFile = Boolean(identity && cached && cached.identity === identity);
  if (isSameFile && cached.isKnownContent && readAt - cached.readAt < MAX_KEPT_CARD_AGE_MS) {
    return cached;
  }

  const firstSeenAt = isSameFile ? cached.firstSeenAt : performance.now();
  const changedAt = canKeep ? Math.max(stats.mtimeMs, stats.ctimeMs) : 0;
  // An event names only one of a file's hard links.
  const isSettled = changedAt > 0 && stats.nlink <= 1 && (performance.now() - firstSeenAt >= TIMESTAMP_TICK_MS
    || Date.now() - changedAt >= RECENT_CHANGE_MS);
  const card = await cardFrontmatter.readCard(cardPath);
  // The path may have led to another file, for example while lists changed places.
  const statsAfterRead = isSettled ? await statFile(cardPath).catch(() => null) : null;
  const frontmatter = card && card.frontmatter && typeof card.frontmatter === 'object'
    ? card.frontmatter
    : {};
  const body = String(card && typeof card.body === 'string' ? card.body : '');
  return {
    identity,
    readAt,
    firstSeenAt,
    isKnownContent: Boolean(statsAfterRead) && getFileIdentity(statsAfterRead) === identity,
    // From the content, because an edit can keep the size and timestamps.
    revision: hash('sha1', serialize([frontmatter, body])),
    stats,
    frontmatter,
    body,
    taskItems: parseTaskListItems(body),
  };
}

function createSnapshotCard(cardPath, cardName, card, options) {
  const { stats, frontmatter, body, taskItems } = card;
  const snapshotCard = {
    cardName,
    cardPath,
    revision: getCardRevision(card, options),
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

function getCardRevision(card, options) {
  return options.includeTimestamps ? `${card.revision}:${card.identity}` : card.revision;
}

function getListRevision(cardNames, cards, options) {
  if (!cards.every(Boolean)) {
    return '';
  }

  return hash('sha256', cards.map((card, index) => `${cardNames[index]}\0${getCardRevision(card, options)}\0`).join(''));
}

async function readSnapshotList(boardRoot, listName, errors, options = {}) {
  const listPath = path.join(boardRoot, listName);
  // Before listing: a change or another read meanwhile must not be missed.
  const canKeep = options.isFullyWatched(listName);
  const forgetCountBefore = forgetCount;
  if (canKeep && !cachedLists.has(listPath)) {
    cachedLists.set(listPath, new Map());
  }
  const previous = cachedLists.get(listPath);
  let cardNames = [];
  let listed = true;

  try {
    cardNames = await listMarkdownCardFileNames(listPath);
  } catch (error) {
    listed = false;
    errors.push(normalizeSnapshotError(error, listPath));
  }

  const cardPaths = cardNames.map((cardName) => `${listPath}${path.sep}${cardName}`);
  const cached = (canKeep && previous) || new Map();
  const cards = await mapFileReads(cardNames, async (cardName, index) => {
    try {
      return await readCachedCard(cardPaths[index], cached.get(getCacheKey(cardName)), canKeep, options);
    } catch (error) {
      errors.push(normalizeSnapshotError(error, cardPaths[index]));
      return null;
    }
  });

  // A change event during the read may have been about a card read before it, and
  // another read that finished meanwhile may have found newer content.
  if (canKeep && options.isFullyWatched(listName) && forgetCount === forgetCountBefore
    && cachedLists.get(listPath) === previous) {
    cachedLists.set(listPath, new Map(cardNames.map((cardName, index) => [getCacheKey(cardName), cards[index]])));
  } else if (cachedLists.has(listPath)) {
    cachedLists.set(listPath, new Map()); // Not deleted, so other running reads still notice.
  }

  let revision = listed ? getListRevision(cardNames, cards, options) : '';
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
    // Without change events every card is read again.
    isFullyWatched: options.isFullyWatched || (() => false),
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
  forgetCachedCards,
  readBoardSnapshot,
};
