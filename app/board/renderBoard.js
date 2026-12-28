function setBoardChromeState(hasOpenBoard) {
  const body = document.body;
  if (body) {
    body.classList.toggle('board-empty', !hasOpenBoard);
  }

  if (hasOpenBoard) {
    return;
  }

  const readWarning = document.getElementById('boardReadWarning');
  if (readWarning) readWarning.remove();

  const boardNameEl = document.getElementById('boardName');
  if (boardNameEl) {
    boardNameEl.textContent = 'Signboard';
  }
}

function getBoardRenderState() {
  if (!window.__boardRenderState) {
    window.__boardRenderState = {
      requestId: 0,
      activeSortables: [],
      renderedBoards: new Map(),
    };
  }

  return window.__boardRenderState;
}

function destroyBoardSortables() {
  const state = getBoardRenderState();

  if (typeof endBoardCardDragTilt === 'function') {
    endBoardCardDragTilt();
  }
  if (typeof unlockBoardCardTextSelection === 'function') {
    unlockBoardCardTextSelection();
  }

  for (const sortable of state.activeSortables) {
    if (sortable && typeof sortable.destroy === 'function') {
      sortable.destroy();
    }
  }

  state.activeSortables = [];
}

function storeBoardSortables(sortables) {
  const state = getBoardRenderState();
  state.activeSortables = Array.isArray(sortables)
    ? sortables.filter(Boolean)
    : [];
}

function isCurrentBoardRenderRequest(requestId) {
  return getBoardRenderState().requestId === requestId;
}

// Everything outside a card's own file that changes how the card looks.
function getBoardContentKey() {
  return JSON.stringify([
    getBoardLabels(),
    getBoardWorkflowSettings(),
    getBoardThemeMode(),
    formatLocalIsoDate(new Date()),
  ]);
}

const MAX_RENDERED_BOARDS = 3;

// Recent boards keep their list elements, so a redraw or a switch back only
// builds the cards that changed.
async function buildBoardLists(boardRoot, listsWithCards) {
  const contentKey = getBoardContentKey();
  const { renderedBoards } = getBoardRenderState();
  const previous = renderedBoards.get(boardRoot);
  const reusable = new Map(previous && previous.contentKey === contentKey
    ? previous.lists.map((list) => [list.listEl.dataset.path, list])
    : []);
  const lists = await Promise.all(listsWithCards.map(async ({ listName, listPath, cards }) => {
    const existing = reusable.get(listPath);
    reusable.delete(listPath); // Folders that differ only by a trailing space share this path.
    return existing
      ? { ...existing, commitCards: await existing.prepareCards(cards) }
      : createListElement(listName, listPath, cards, { deferSortableInit: true });
  }));
  // A card was dropped meanwhile. Build again without the cards it may touch.
  return getBoardRenderState().renderedBoards === renderedBoards
    ? { contentKey, lists }
    : buildBoardLists(boardRoot, listsWithCards);
}

function forgetRenderedBoards() {
  getBoardRenderState().renderedBoards = new Map();
}

function rememberRenderedBoard(boardRoot, rendered) {
  const { renderedBoards } = getBoardRenderState();
  renderedBoards.delete(boardRoot);
  renderedBoards.set(boardRoot, rendered);
  if (renderedBoards.size > MAX_RENDERED_BOARDS) {
    renderedBoards.delete(renderedBoards.keys().next().value);
  }
}

function syncBoardViewLayout(boardEl, activeBoardView) {
  if (!boardEl) {
    return;
  }

  boardEl.classList.toggle('board-view-table', activeBoardView === 'table');
  boardEl.classList.toggle('board-view-calendar', activeBoardView === 'calendar');
  boardEl.classList.toggle('board-view-week', activeBoardView === 'this-week');
}

async function handleEmptyBoardCallToActionClick(buttonEl) {
  if (!buttonEl || buttonEl.disabled) {
    return;
  }

  buttonEl.disabled = true;
  try {
    await promptAndOpenBoardFromTabs();
  } finally {
    buttonEl.disabled = false;
  }
}

function createEmptyBoardCallToAction() {
  const buttonEl = document.createElement('button');
  buttonEl.type = 'button';
  buttonEl.id = 'emptyBoardCallToAction';
  buttonEl.className = 'empty-board-cta';
  buttonEl.setAttribute('aria-label', 'Select a directory to create a board');
  buttonEl.innerHTML = `
    <span class="empty-board-cta-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
        <line x1="12" y1="11" x2="12" y2="17"></line>
        <line x1="9" y1="14" x2="15" y2="14"></line>
      </svg>
    </span>
    <span class="empty-board-cta-title">Create your first board</span>
    <span class="empty-board-cta-text">Select an empty directory. Signboard will use the directory name as the board name.</span>
  `;
  buttonEl.addEventListener('click', async () => {
    await handleEmptyBoardCallToActionClick(buttonEl);
  });
  return buttonEl;
}

function isMissingBoardPathError(error) {
  if (!error) {
    return false;
  }

  const errorCode = typeof error.code === 'string'
    ? error.code.toUpperCase()
    : '';
  if (errorCode === 'ENOENT' || errorCode === 'ENOTDIR') {
    return true;
  }

  const errorMessage = typeof error.message === 'string'
    ? error.message.toUpperCase()
    : String(error).toUpperCase();
  if (errorMessage.includes('ENOENT') || errorMessage.includes('ENOTDIR')) {
    return true;
  }

  if (error.cause) {
    return isMissingBoardPathError(error.cause);
  }

  return false;
}

function isLikelyBoardDirectoryName(directoryName) {
  if (typeof directoryName !== 'string') {
    return false;
  }

  if (directoryName === 'XXX-Archive') {
    return true;
  }

  return /^\d{3,}-.+/.test(directoryName);
}

async function shouldUseLocatedBoardDirectory(nextPath) {
  const normalizedPath = getDirectorySelectionPath(nextPath);
  if (!normalizedPath) {
    return false;
  }

  try {
    const directoryNames = await window.board.listDirectories(normalizedPath);
    const looksLikeBoard = Array.isArray(directoryNames) && directoryNames.some(isLikelyBoardDirectoryName);

    if (looksLikeBoard) {
      return true;
    }
  } catch (error) {
    console.warn(`Unable to inspect selected directory: ${normalizedPath}`, error);
  }

  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm("This doesn't look like a board directory.\n\nUse anyway?");
  }

  return false;
}

function getDirectoryPickerDefaultPath(boardPath) {
  const normalizedPath = normalizeBoardPath(boardPath).replace(/\/+$/, '');
  if (!normalizedPath) {
    return '';
  }

  const isWindowsDrivePath = /^[a-z]:\//i.test(normalizedPath);
  const isWindowsUncPath = normalizedPath.startsWith('//');
  if (isWindowsDrivePath || isWindowsUncPath) {
    return normalizedPath.replace(/\//g, '\\');
  }

  return normalizedPath;
}

function renderMissingBoardAlert(boardPath) {
  const boardEl = document.getElementById('board');
  if (!boardEl) {
    return;
  }

  destroyBoardSortables();
  syncBoardViewLayout(boardEl, '');

  setBoardChromeState(false);
  renderBoardTabs();

  const boardNameEl = document.getElementById('boardName');
  if (boardNameEl) {
    boardNameEl.textContent = getBoardLabelFromPath(boardPath);
  }

  boardEl.replaceChildren();

  const alertEl = document.createElement('section');
  alertEl.className = 'board-missing-alert';
  alertEl.setAttribute('role', 'alert');

  const iconEl = document.createElement('span');
  iconEl.className = 'board-missing-alert-icon';
  iconEl.setAttribute('aria-hidden', 'true');
  iconEl.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
      <line x1="12" y1="9" x2="12" y2="13"></line>
      <line x1="12" y1="17" x2="12.01" y2="17"></line>
    </svg>
  `;

  const titleEl = document.createElement('h2');
  titleEl.className = 'board-missing-alert-title';
  titleEl.textContent = 'Board folder was moved or renamed';

  const messageEl = document.createElement('p');
  messageEl.className = 'board-missing-alert-message';
  messageEl.textContent = 'Signboard could not find this board folder anymore:';

  const pathEl = document.createElement('code');
  pathEl.className = 'board-missing-alert-path';
  pathEl.textContent = normalizeBoardPath(boardPath).replace(/\/+$/, '');

  const actionsEl = document.createElement('div');
  actionsEl.className = 'board-missing-alert-actions';

  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'board-missing-alert-remove';
  removeButton.textContent = 'Remove Board';
  removeButton.title = 'Remove this board tab';

  const locateButton = document.createElement('button');
  locateButton.type = 'button';
  locateButton.className = 'board-missing-alert-locate';
  locateButton.textContent = 'Locate Board';
  locateButton.title = 'Locate the moved board folder';

  const setButtonsDisabled = (disabled) => {
    removeButton.disabled = disabled;
    locateButton.disabled = disabled;
  };

  removeButton.addEventListener('click', async () => {
    if (removeButton.disabled) {
      return;
    }
    setButtonsDisabled(true);
    try {
      await closeBoardTab(boardPath);
    } finally {
      setButtonsDisabled(false);
    }
  });

  locateButton.addEventListener('click', async () => {
    if (locateButton.disabled) {
      return;
    }

    if (!window.chooser || typeof window.chooser.pickDirectory !== 'function') {
      return;
    }

    setButtonsDisabled(true);
    try {
      const selection = await window.chooser.pickDirectory({
        defaultPath: getDirectoryPickerDefaultPath(boardPath),
      });
      if (!selection) {
        return;
      }

      const authorizedBoardPath = await authorizeBoardAccess(selection);
      if (!authorizedBoardPath) {
        return;
      }

      const useSelectedDirectory = await shouldUseLocatedBoardDirectory(authorizedBoardPath);
      if (!useSelectedDirectory) {
        return;
      }

      if (typeof replaceStoredBoardPath === 'function') {
        replaceStoredBoardPath(boardPath, authorizedBoardPath);
      }

      renderBoardTabs();
      await openBoard(authorizedBoardPath);
    } finally {
      setButtonsDisabled(false);
    }
  });

  actionsEl.appendChild(removeButton);
  actionsEl.appendChild(locateButton);

  alertEl.appendChild(iconEl);
  alertEl.appendChild(titleEl);
  alertEl.appendChild(messageEl);
  alertEl.appendChild(pathEl);
  alertEl.appendChild(actionsEl);
  boardEl.appendChild(alertEl);
}

function renderBoardEmptyState() {
  const boardEl = document.getElementById('board');
  if (!boardEl) {
    return;
  }

  destroyBoardSortables();
  syncBoardViewLayout(boardEl, '');
  boardEl.replaceChildren(createEmptyBoardCallToAction());
}

async function renderBoard() {
  const renderState = getBoardRenderState();
  const requestId = renderState.requestId + 1;
  renderState.requestId = requestId;
  const boardRoot = window.boardRoot; // set in the drop-zone handler

  closeCardLabelPopover();
  if (typeof closeCardDatePopover === 'function') {
    closeCardDatePopover();
  }
  if (typeof closeListActionsPopover === 'function') {
    closeListActionsPopover();
  }

  if (!boardRoot) {
    setBoardChromeState(false);
    renderBoardTabs();
    renderBoardEmptyState();
    return;
  }

  setBoardChromeState(true);

  const boardEl = document.getElementById('board');
  if (!boardEl) {
    return;
  }

  if (typeof syncBoardViewControlState === 'function') {
    syncBoardViewControlState();
  }

  try {
    const boardNameEl = document.getElementById('boardName');
    const activeBoardView = typeof getActiveBoardView === 'function'
      ? getActiveBoardView()
      : 'kanban';
    const snapshot = await readBoardSnapshotForRender(boardRoot, {
      includeBoardSettings: true,
      includeTimestamps: activeBoardView === 'table',
      includeTaskItems: false,
    });

    if (!isCurrentBoardRenderRequest(requestId)) {
      return;
    }

    await ensureBoardLabelsLoaded({
      boardRoot,
      preloadedSettings: snapshot.boardSettings,
    });

    if (!isCurrentBoardRenderRequest(requestId)) {
      return;
    }

    const boardName = snapshot.boardName || window.board.getBoardName(boardRoot);
    const listsWithCards = snapshot.lists.map((listEntry) => ({
      listName: listEntry.listName,
      listPath: listEntry.listPath,
      cards: Array.isArray(listEntry.cards) ? listEntry.cards : [],
    }));

    updateBoardReadWarning(boardEl, snapshot);

    if (activeBoardView === 'table' && typeof renderTableBoard === 'function') {
      const tableBuild = await renderTableBoard(boardRoot, listsWithCards);

      if (!isCurrentBoardRenderRequest(requestId)) {
        return;
      }

      if (boardNameEl) {
        boardNameEl.textContent = boardName;
      }
      renderBoardTabs();
      syncBoardViewLayout(boardEl, activeBoardView);
      destroyBoardSortables();
      boardEl.replaceChildren(tableBuild.root);
      if (typeof playPendingWorkspaceBoardTransition === 'function') {
        playPendingWorkspaceBoardTransition();
      }
      storeBoardSortables([]);

      if (typeof feather !== 'undefined' && feather && typeof feather.replace === 'function') {
        feather.replace();
      }
      return;
    }

    const rendered = await buildBoardLists(boardRoot, listsWithCards);

    if (!isCurrentBoardRenderRequest(requestId)) {
      return;
    }

    rememberRenderedBoard(boardRoot, rendered);
    const listBuilds = rendered.lists;
    for (const { commitCards } of listBuilds) {
      if (commitCards) commitCards();
    }

    if (boardNameEl) {
      boardNameEl.textContent = boardName;
    }
    renderBoardTabs();
    syncBoardViewLayout(boardEl, activeBoardView);
    destroyBoardSortables();
    const listElements = listBuilds.map(({ listEl }) => listEl);
    if (listElements.length !== boardEl.childNodes.length
      || listElements.some((listEl, index) => listEl !== boardEl.childNodes[index])) {
      boardEl.replaceChildren(...listElements);
    }
    if (typeof playPendingWorkspaceBoardTransition === 'function') {
      playPendingWorkspaceBoardTransition();
    }

    const activeSortables = [];
    if (typeof Sortable === 'function') {
      for (const { initializeSortable } of listBuilds) {
        const sortable = initializeSortable();
        if (sortable) {
          activeSortables.push(sortable);
        }
      }

      activeSortables.push(new Sortable(boardEl, {
        group: 'lists',
        filter: '.cards',
        preventOnFilter: false,
        animation: (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) ? 0 : 150,
        onEnd: async (evt) => {
          const finalOrder = [...evt.to.querySelectorAll('.list')]
            .map((list) => list.getAttribute('data-path'))
            .filter(Boolean);

          window.listOrderInProgress = true;
          try {
            if (!window.board || typeof window.board.reorderLists !== 'function') {
              throw new Error('List reorder is unavailable.');
            }

            await window.board.reorderLists(finalOrder);
          } catch (error) {
            console.error('Failed to reorder lists.', error);
            if (typeof announceSignboardStatus === 'function') {
              announceSignboardStatus('List order could not be saved.');
            }
          } finally {
            window.listOrderInProgress = false;
            await renderBoard();
          }
        }
      }));
    }

    storeBoardSortables(activeSortables);

    if (typeof feather !== 'undefined' && feather && typeof feather.replace === 'function') {
      feather.replace();
    }
  } catch (error) {
    if (!isCurrentBoardRenderRequest(requestId)) {
      return;
    }
    if (isMissingBoardPathError(error)) {
      console.warn(`Board path is missing: ${boardRoot}`, error);
      renderMissingBoardAlert(boardRoot);
      return;
    }
    throw error;
  }
}

function updateBoardReadWarning(boardEl, snapshot) {
  let notice = document.getElementById('boardReadWarning');
  if (snapshot.ok !== false && !(snapshot.errors && snapshot.errors.length)) {
    if (notice) notice.remove();
    return;
  }
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'boardReadWarning';
    notice.className = 'planner-source-warning';
    notice.setAttribute('role', 'status');
    boardEl.before(notice);
  }
  notice.textContent = 'Some board files could not be read. Cards may be missing from this view. Check folder access and reopen the board to retry.';
}
