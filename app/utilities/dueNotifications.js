const DUE_NOTIFICATION_MAX_CARD_TITLE_LENGTH = 80;
const DUE_NOTIFICATION_MAX_TASK_SNIPPET_LENGTH = 120;
const DUE_NOTIFICATION_MAX_BODY_LENGTH = 220;

function normalizeDueNotificationText(value, maxLength) {
  const collapsed = String(value || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    return '';
  }

  const limit = Number(maxLength) || 0;
  if (!limit || collapsed.length <= limit) {
    return collapsed;
  }

  return `${collapsed.slice(0, Math.max(1, limit - 1)).trimEnd()}...`;
}

function formatDueNotificationItemSummary(itemValue) {
  const item = itemValue && typeof itemValue === 'object' ? itemValue : {};
  const cardTitle = normalizeDueNotificationText(
    item.cardTitle || 'Untitled',
    DUE_NOTIFICATION_MAX_CARD_TITLE_LENGTH,
  );
  const boardName = normalizeDueNotificationText(
    item.boardName || '',
    DUE_NOTIFICATION_MAX_CARD_TITLE_LENGTH,
  );
  const scopedCardTitle = boardName ? `${boardName}: ${cardTitle}` : cardTitle;

  if (item.kind === 'task') {
    const taskSnippet = normalizeDueNotificationText(
      item.taskText || '',
      DUE_NOTIFICATION_MAX_TASK_SNIPPET_LENGTH,
    );
    if (taskSnippet) {
      return `${scopedCardTitle}: ${taskSnippet}`;
    }
  }

  return scopedCardTitle;
}

function buildDueNotificationBody(dueItemsValue) {
  const dueItems = Array.isArray(dueItemsValue) ? dueItemsValue : [];
  if (dueItems.length === 0) {
    return '';
  }

  if (dueItems.length === 1) {
    return formatDueNotificationItemSummary(dueItems[0]);
  }

  const representativeItem = dueItems.find((item) => item && item.kind === 'task') || dueItems[0];
  const firstSummary = formatDueNotificationItemSummary(representativeItem);
  const summary = `Due today: ${dueItems.length} items. First: ${firstSummary}`;
  return normalizeDueNotificationText(summary, DUE_NOTIFICATION_MAX_BODY_LENGTH);
}

function appendDueItemsForCardRecord(dueItems, card, todayIsoDate) {
  const cardTitle = normalizeDueNotificationText(
    String(card?.frontmatter?.title || '').trim() || 'Untitled',
    DUE_NOTIFICATION_MAX_CARD_TITLE_LENGTH,
  );
  const cardDueDate = normalizeTaskDueDateValue(card?.frontmatter?.due);

  if (cardDueDate === todayIsoDate) {
    dueItems.push({
      kind: 'card',
      cardTitle,
      taskText: '',
    });
  }

  const taskItems = Array.isArray(card?.taskItems)
    ? card.taskItems
    : parseTaskListItems(card?.body || '');
  for (const taskItem of taskItems) {
    if (taskItem.isCompleted) {
      continue;
    }

    const taskDueDate = normalizeTaskDueDateValue(taskItem.due);
    if (taskDueDate !== todayIsoDate) {
      continue;
    }

    const taskText = normalizeDueNotificationText(
      taskItem.contentWithoutDue || taskItem.content || '',
      DUE_NOTIFICATION_MAX_TASK_SNIPPET_LENGTH,
    );
    if (!taskText) {
      continue;
    }

    dueItems.push({
      kind: 'task',
      cardTitle,
      taskText,
    });
  }
}

async function collectDueTodayItemsForBoard(boardApi, boardRoot, todayIsoDate) {
  const dueItems = [];
  if (!boardApi) {
    return dueItems;
  }

  const normalizedBoardRoot = typeof normalizeBoardPath === 'function'
    ? normalizeBoardPath(boardRoot)
    : String(boardRoot || '').trim();

  if (!normalizedBoardRoot) {
    return dueItems;
  }

  if (typeof boardApi.readBoardSnapshot === 'function') {
    try {
      const snapshot = await boardApi.readBoardSnapshot(normalizedBoardRoot, {
        includeBoardSettings: true,
        includeTimestamps: false,
        includeTaskItems: true,
      });
      if (snapshot && Array.isArray(snapshot.lists)) {
        const workflowSettings = snapshot.boardSettings && snapshot.boardSettings.workflow
          ? snapshot.boardSettings.workflow
          : {};
        for (const listEntry of snapshot.lists) {
          const listName = String(listEntry && listEntry.listName || '').trim();
          if (
            !listName ||
            (typeof isBoardListCompletedByWorkflow === 'function' &&
              isBoardListCompletedByWorkflow(listName, workflowSettings))
          ) {
            continue;
          }
          for (const card of Array.isArray(listEntry.cards) ? listEntry.cards : []) {
            appendDueItemsForCardRecord(dueItems, card, todayIsoDate);
          }
        }
        return dueItems;
      }
    } catch {
      // Fall back to legacy per-list reads below.
    }
  }

  if (typeof boardApi.listLists !== 'function' || typeof boardApi.listCards !== 'function' || typeof boardApi.readCard !== 'function') {
    return dueItems;
  }

  let lists = [];
  let workflowSettings = {};
  try {
    [lists, workflowSettings] = await Promise.all([
      boardApi.listLists(normalizedBoardRoot),
      typeof boardApi.readBoardSettings === 'function'
        ? boardApi.readBoardSettings(normalizedBoardRoot).then((settings) => settings && settings.workflow ? settings.workflow : {}).catch(() => ({}))
        : Promise.resolve({}),
    ]);
  } catch {
    return dueItems;
  }

  for (const listName of lists) {
    if (
      typeof isBoardListCompletedByWorkflow === 'function' &&
      isBoardListCompletedByWorkflow(listName, workflowSettings)
    ) {
      continue;
    }

    const listPath = `${normalizedBoardRoot}${listName}`;
    let cardFiles = [];

    try {
      cardFiles = await boardApi.listCards(listPath);
    } catch {
      continue;
    }

    for (const cardFileName of cardFiles) {
      const cardPath = `${listPath}/${cardFileName}`;
      try {
        const card = await boardApi.readCard(cardPath);
        appendDueItemsForCardRecord(dueItems, card, todayIsoDate);
      } catch {
        // Ignore unreadable cards and continue scanning.
      }
    }
  }

  return dueItems;
}
