function joinBoardSnapshotPath(parentPath, entryName) {
  const parent = String(parentPath || '').replace(/[\\/]+$/, '');
  const entry = String(entryName || '').replace(/^[\\/]+/, '');
  return parent && entry ? `${parent}/${entry}` : `${parent}${entry}`;
}

function isBoardSnapshotCardRecord(cardItem) {
  return Boolean(cardItem && typeof cardItem === 'object' && !Array.isArray(cardItem));
}

function getBoardSnapshotCardName(cardItem) {
  if (typeof cardItem === 'string') {
    return cardItem;
  }

  if (isBoardSnapshotCardRecord(cardItem)) {
    const cardName = String(cardItem.cardName || '').trim();
    if (cardName) {
      return cardName;
    }

    const cardPath = String(cardItem.cardPath || '').replace(/\\/g, '/');
    return cardPath.split('/').filter(Boolean).pop() || '';
  }

  return '';
}

function getBoardSnapshotCardPath(listPath, cardItem) {
  if (isBoardSnapshotCardRecord(cardItem)) {
    const cardPath = String(cardItem.cardPath || '').trim();
    if (cardPath) {
      return cardPath;
    }
  }

  return joinBoardSnapshotPath(listPath, getBoardSnapshotCardName(cardItem));
}

function getBoardSnapshotCardData(cardItem) {
  if (!isBoardSnapshotCardRecord(cardItem)) {
    return null;
  }

  if (cardItem.frontmatter && typeof cardItem.frontmatter === 'object') {
    return cardItem;
  }

  if (cardItem.card && typeof cardItem.card === 'object') {
    return cardItem.card;
  }

  return null;
}

function normalizeBoardSnapshotList(boardRoot, listEntry) {
  if (typeof listEntry === 'string') {
    const listName = listEntry;
    return {
      listName,
      listPath: joinBoardSnapshotPath(boardRoot, listName),
      cards: [],
    };
  }

  const source = listEntry && typeof listEntry === 'object' ? listEntry : {};
  const listName = String(source.listName || source.name || '').trim();
  return {
    listName,
    listPath: String(source.listPath || source.path || joinBoardSnapshotPath(boardRoot, listName)).trim(),
    revision: String(source.revision || ''),
    cards: Array.isArray(source.cards) ? source.cards : [],
  };
}

// The last lists received for each board and set of options, so an unchanged
// list is not copied from the main process again.
const MAX_REMEMBERED_SNAPSHOTS = 12;
const rememberedSnapshotLists = new Map();

async function readChangedBoardSnapshot(boardRoot, options) {
  const key = JSON.stringify([boardRoot, options]);
  const previous = rememberedSnapshotLists.get(key);
  const known = previous || new Map();
  const knownListRevisions = Object.fromEntries([...known].map(([listPath, list]) => [listPath, list.revision]));
  const snapshot = await window.board.readBoardSnapshot(boardRoot, { ...options, knownListRevisions });
  if (!snapshot || !Array.isArray(snapshot.lists)) {
    return snapshot;
  }

  const lists = snapshot.lists.map((list) => (list && list.unchanged ? known.get(list.listPath) : list));
  // Another read may have finished first, or the board may have been closed.
  const isLatest = rememberedSnapshotLists.get(key) === previous
    && (typeof getStoredOpenBoards !== 'function' || getStoredOpenBoards().includes(normalizeBoardPath(boardRoot)));
  rememberedSnapshotLists.delete(key);
  if (isLatest) {
    rememberedSnapshotLists.set(key, new Map(lists.filter((list) => list && list.revision).map((list) => [list.listPath, list])));
  }
  if (rememberedSnapshotLists.size > MAX_REMEMBERED_SNAPSHOTS) {
    rememberedSnapshotLists.delete(rememberedSnapshotLists.keys().next().value);
  }
  return { ...snapshot, lists };
}

function forgetClosedBoardSnapshots(openBoards) {
  for (const key of rememberedSnapshotLists.keys()) {
    if (!openBoards.includes(normalizeBoardPath(JSON.parse(key)[0]))) {
      rememberedSnapshotLists.delete(key);
    }
  }
}

function normalizeBoardSnapshot(boardRoot, snapshot = {}) {
  const source = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const lists = Array.isArray(source.lists)
    ? source.lists.map((listEntry) => normalizeBoardSnapshotList(boardRoot, listEntry)).filter((listEntry) => listEntry.listName)
    : [];

  return {
    ok: source.ok !== false,
    boardRoot: String(source.boardRoot || boardRoot || '').trim(),
    boardName: String(source.boardName || '').trim(),
    boardSettings: source.boardSettings && typeof source.boardSettings === 'object'
      ? source.boardSettings
      : null,
    lists,
    errors: Array.isArray(source.errors) ? source.errors : [],
  };
}

async function readBoardSnapshotForRender(boardRoot, options = {}) {
  if (window.board && typeof window.board.readBoardSnapshot === 'function') {
    try {
      const snapshot = await readChangedBoardSnapshot(boardRoot, options);
      if (snapshot && Array.isArray(snapshot.lists)) {
        return normalizeBoardSnapshot(boardRoot, snapshot);
      }
    } catch (error) {
      console.warn('Unable to read batched board snapshot; falling back to individual reads.', error);
    }
  }

  const listNames = await window.board.listLists(boardRoot);
  const lists = await Promise.all(
    listNames.map(async (listName) => {
      const listPath = joinBoardSnapshotPath(boardRoot, listName);
      const cards = await window.board.listCards(listPath);
      return {
        listName,
        listPath,
        cards: Array.isArray(cards) ? cards : [],
      };
    }),
  );
  const [boardName, boardSettings] = await Promise.all([
    Promise.resolve().then(() => window.board.getBoardName(boardRoot)).catch(() => ''),
    options.includeBoardSettings !== false && window.board && typeof window.board.readBoardSettings === 'function'
      ? window.board.readBoardSettings(boardRoot).catch(() => null)
      : Promise.resolve(null),
  ]);

  return normalizeBoardSnapshot(boardRoot, {
    ok: true,
    boardRoot,
    boardName,
    boardSettings,
    lists,
    errors: [],
  });
}
