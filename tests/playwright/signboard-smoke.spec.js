const fs = require('fs').promises;
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const electronBinary = require('electron');
const { spawn } = require('child_process');
const { test: base, expect, _electron: electron } = require('@playwright/test');
const { createFixtureBoard, createFixtureBoardAt } = require('./helpers/fixtureBoard');
const cardFrontmatter = require('../../lib/cardFrontmatter');
const appSettingsSchema = require('../../shared/appSettingsSchema');

const repoRoot = path.resolve(__dirname, '../..');
const usesMetaModifier = process.platform === 'darwin';
const shouldBringPlaywrightAppToFront = process.env.SIGNBOARD_PLAYWRIGHT_FOREGROUND === '1';

function launchElectron(options) {
  const virtualDisplay = process.platform === 'linux' && process.env.SIGNBOARD_PLAYWRIGHT_VIRTUAL_DESKTOP === '1';
  return electron.launch({ ...options, args: virtualDisplay ? ['--ozone-platform=x11', ...(options.args || [])] : options.args });
}

const defaultSmartCardActionLabels = appSettingsSchema
  .cloneDefaultSmartCardActions()
  .map((action) => action.label);

function normalizeBoardRoot(boardRoot) {
  const normalized = String(boardRoot || '').replace(/\\/g, '/').trim();
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

function getShortcut(shortcut) {
  const modifier = usesMetaModifier ? 'Meta' : 'Control';
  return `${modifier}+${shortcut}`;
}

function getCurrentBoardPlannerShortcut(shortcut) {
  return getShortcut(`Alt+${shortcut}`);
}

function getColorCycleShortcut() {
  return usesMetaModifier ? 'Meta+Control+Shift+C' : 'Control+Alt+Shift+C';
}

function getArchiveCardShortcut() {
  return getShortcut('Alt+Shift+Backspace');
}

function formatLocalIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentMonthDate(dayOfMonth) {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), dayOfMonth);
}

function getCurrentWeekDate(dayOffset) {
  const today = new Date();
  const mondayFirstOffset = (today.getDay() + 6) % 7;
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayFirstOffset + dayOffset);
}

async function getAvailableLoopbackPort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(port);
      });
    });
  });
}

async function startFakeOllamaServer(models) {
  const server = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/api/tags') {
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
      });
      response.end(JSON.stringify({ models }));
      return;
    }

    response.writeHead(404, {
      'Content-Type': 'application/json; charset=utf-8',
    });
    response.end(JSON.stringify({ error: 'not found' }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

async function openCurrentBoardPlannerView(page, shortcut, viewSelector) {
  await page.keyboard.press(getShortcut(shortcut));
  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator(viewSelector)).toBeVisible();
}

async function getPlannerTemporalSortableEndTarget(sourceLocator, targetIso) {
  return await sourceLocator.evaluate((item, targetDate) => {
    if (!(item instanceof HTMLElement)) {
      throw new Error('Planner temporal card was not an HTMLElement.');
    }

    const from = item.closest('.board-calendar-day-cards, .board-this-week-day-cards');
    const targetSelector = from && from.classList.contains('board-this-week-day-cards')
      ? `.planner-this-week .board-this-week-day-cards[data-date="${targetDate}"]`
      : `.planner-calendar .board-calendar-day-cards[data-date="${targetDate}"]`;
    const to = document.querySelector(targetSelector);

    if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) {
      throw new Error('Unable to resolve Planner temporal drop containers.');
    }
    if (typeof createBoardCardSortableOptions !== 'function') {
      throw new Error('Sortable options helper is unavailable.');
    }

    const rect = item.getBoundingClientRect();
    const pointer = {
      clientX: rect.left + (rect.width / 2),
      clientY: rect.top + (rect.height / 2),
    };
    const options = createBoardCardSortableOptions();
    const evt = {
      item,
      from,
      to,
      originalEvent: pointer,
    };

    options.onStart(evt);
    options.onEnd(evt);

    return {
      toClass: evt.to instanceof HTMLElement ? evt.to.className : '',
      toDate: evt.to instanceof HTMLElement ? String(evt.to.dataset.date || '') : '',
      parentClass: item.parentElement instanceof HTMLElement ? item.parentElement.className : '',
      parentDate: item.parentElement instanceof HTMLElement ? String(item.parentElement.dataset.date || '') : '',
    };
  }, targetIso);
}

async function dropPlannerTemporalCardOnDate(sourceLocator, targetIso) {
  await sourceLocator.evaluate(async (item, targetDate) => {
    if (!(item instanceof HTMLElement)) {
      throw new Error('Planner temporal card was not an HTMLElement.');
    }

    const from = item.closest('.board-calendar-day-cards, .board-this-week-day-cards');
    const targetSelector = from && from.classList.contains('board-this-week-day-cards')
      ? `.planner-this-week .board-this-week-day-cards[data-date="${targetDate}"]`
      : `.planner-calendar .board-calendar-day-cards[data-date="${targetDate}"]`;
    const to = document.querySelector(targetSelector);

    if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) {
      throw new Error('Unable to resolve Planner temporal drop containers.');
    }
    if (typeof handlePlannerCardDrop !== 'function') {
      throw new Error('Planner drop handler is unavailable.');
    }

    await handlePlannerCardDrop({ item, from, to }, () => true);
    if (typeof renderPlannerView === 'function') {
      await renderPlannerView();
    }
  }, targetIso);
}

async function writeCardWithSingleTaskDue(cardPath, sourceIso, taskText) {
  const card = await cardFrontmatter.readCard(cardPath);
  const frontmatter = { ...card.frontmatter };
  delete frontmatter.due;

  await cardFrontmatter.writeCard(cardPath, {
    frontmatter,
    body: `- [ ] (due: ${sourceIso}) ${taskText}\n\nContext for the task due drag regression.`,
  });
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

async function findFixtureCardPath(boardRoot, listName, fileNamePart) {
  const listPath = path.join(boardRoot, listName);
  const entries = await fs.readdir(listPath);
  const match = entries.find((entry) => entry.includes(fileNamePart));
  if (!match) {
    throw new Error(`Unable to find fixture card containing "${fileNamePart}" in ${listName}.`);
  }

  return path.join(listPath, match);
}

async function expectBulkDateRowControlsDoNotOverlap(rowLocator) {
  const inputBox = await rowLocator.locator('input').boundingBox();
  const setBox = await rowLocator.getByRole('button', { name: 'Set' }).boundingBox();
  const clearBox = await rowLocator.getByRole('button', { name: 'Clear' }).boundingBox();

  expect(inputBox).toBeTruthy();
  expect(setBox).toBeTruthy();
  expect(clearBox).toBeTruthy();
  expect(inputBox.x + inputBox.width).toBeLessThanOrEqual(setBox.x - 1);
  expect(setBox.x + setBox.width).toBeLessThanOrEqual(clearBox.x - 1);
}

async function seedBoardState(page, boardRoot) {
  await seedOpenBoardState(page, [boardRoot], boardRoot);
}

async function seedOpenBoardState(page, boardRoots, activeBoardRoot) {
  const normalizedBoardRoots = boardRoots.map(normalizeBoardRoot);
  const normalizedActiveBoardRoot = normalizeBoardRoot(activeBoardRoot || boardRoots[0]);

  // Use the same roomy fixture viewport on every hosted desktop. Compact
  // layout tests explicitly resize afterward; runner monitor size is incidental.
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.waitForLoadState('domcontentloaded');
  await page.waitForSelector('#board');
  await page.evaluate(({ openBoards, activeBoard }) => {
    localStorage.setItem('activeBoardPath', activeBoard);
    localStorage.setItem('boardPath', activeBoard);
    localStorage.setItem('openBoardPaths', JSON.stringify(openBoards));
  }, { openBoards: normalizedBoardRoots, activeBoard: normalizedActiveBoardRoot });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#boardName')).toHaveText(path.basename(normalizedActiveBoardRoot.replace(/\/+$/, '')));
  await expect(page.locator('.list')).toHaveCount(3);
}

async function prepareOpenBoardsPage(electronApp, boardRoot, boardNames = ['Roadmap Board']) {
  const root = path.dirname(boardRoot);
  const additionalBoardRoots = [];

  for (const boardName of boardNames) {
    additionalBoardRoots.push(await createFixtureBoardAt(root, boardName));
  }

  const page = await electronApp.firstWindow();
  if (shouldBringPlaywrightAppToFront) {
    await page.bringToFront();
  }
  await seedOpenBoardState(page, [boardRoot, ...additionalBoardRoots], boardRoot);

  return {
    page,
    boardRoots: [boardRoot, ...additionalBoardRoots],
  };
}

async function getVerticalGap(upperLocator, lowerLocator) {
  const upperBox = await upperLocator.boundingBox();
  const lowerBox = await lowerLocator.boundingBox();

  if (!upperBox || !lowerBox) {
    throw new Error('Unable to read element bounding boxes.');
  }

  return lowerBox.y - (upperBox.y + upperBox.height);
}

async function getBoardCardDragState(page, pointer = null) {
  return await page.evaluate((currentPointer) => {
    const fallback = document.querySelector('.card-sortable--fallback');
    const fallbackRect = fallback instanceof HTMLElement
      ? fallback.getBoundingClientRect()
      : null;
    const pointerDistance = (() => {
      if (!currentPointer || !fallbackRect) {
        return null;
      }

      const closestX = Math.max(fallbackRect.left, Math.min(currentPointer.x, fallbackRect.right));
      const closestY = Math.max(fallbackRect.top, Math.min(currentPointer.y, fallbackRect.bottom));
      return Math.hypot(currentPointer.x - closestX, currentPointer.y - closestY);
    })();

    return {
      activeDrag: document.body.classList.contains('board-card-drag-active'),
      fallbackCount: document.querySelectorAll('.card-sortable--fallback').length,
      ghostCount: document.querySelectorAll('.card-sortable--ghost').length,
      draggingCount: document.querySelectorAll('.card-sortable--dragging').length,
      fallbackInCardListCount: Array.from(document.querySelectorAll('.card-sortable--fallback')).filter((element) => element.closest('.cards')).length,
      fallbackRect: fallbackRect
        ? {
            left: Math.round(fallbackRect.left),
            top: Math.round(fallbackRect.top),
            right: Math.round(fallbackRect.right),
            bottom: Math.round(fallbackRect.bottom),
            width: Math.round(fallbackRect.width),
            height: Math.round(fallbackRect.height),
          }
        : null,
      pointerDistance: pointerDistance === null ? null : Math.round(pointerDistance),
      cardsByPath: Array.from(document.querySelectorAll('.card[data-path]')).reduce((counts, element) => {
        const cardPath = String(element.dataset.path || '');
        counts[cardPath] = (counts[cardPath] || 0) + 1;
        return counts;
      }, {}),
    };
  }, pointer);
}

async function moveMouseSlowlyAndSampleDrag(page, from, to, options = {}) {
  const steps = options.steps || 20;
  const label = options.label || 'move';
  const pauseMs = options.pauseMs || 10;
  const samples = [];

  for (let index = 1; index <= steps; index += 1) {
    const ratio = index / steps;
    const point = {
      x: from.x + ((to.x - from.x) * ratio),
      y: from.y + ((to.y - from.y) * ratio),
    };

    await page.mouse.move(point.x, point.y);
    if (pauseMs > 0) {
      await page.waitForTimeout(pauseMs);
    }

    const state = await getBoardCardDragState(page, point);
    samples.push({
      label,
      step: index,
      point: {
        x: Math.round(point.x),
        y: Math.round(point.y),
      },
      ...state,
    });
  }

  return samples;
}

async function openBoardMenu(page) {
  const popover = page.locator('#boardMenuPopover');
  if (await popover.isVisible()) {
    return;
  }

  await page.locator('#boardMenuButton').click();
  await expect(page.locator('#boardMenuPopover')).toBeVisible();
}

async function openFirstCardInEditor(page) {
  await openCardInEditor(page, 0, 0);
}

async function addBoardListColumns(page, boardRoot, count) {
  for (let index = 0; index < count; index += 1) {
    const listName = `${String(index + 3).padStart(3, '0')}-Overflow-${index}-stock`;
    await fs.mkdir(path.join(boardRoot, listName), { recursive: true });
  }

  await page.evaluate(async () => {
    await renderBoard();
  });
}

async function measureBoardPanOrigin(page) {
  const origin = await page.evaluate(() => {
    const board = document.getElementById('board');
    const boardBox = board.getBoundingClientRect();
    const listBottoms = [...board.querySelectorAll('.list')]
      .map((list) => list.getBoundingClientRect().bottom);
    const point = {
      x: Math.round(boardBox.left + 320),
      y: Math.round(Math.max(...listBottoms) + 40),
    };

    return {
      ...point,
      onBoardBackground: document.elementFromPoint(point.x, point.y) === board,
      scrollRange: board.scrollWidth - board.clientWidth,
    };
  });

  if (!origin.onBoardBackground) {
    throw new Error('Unable to find an empty board background point to drag from.');
  }

  return origin;
}

async function openCardInEditor(page, listIndex, cardIndex = 0) {
  await page.locator('.list').nth(listIndex).locator('.card').nth(cardIndex).click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toBeVisible();
}

async function closeCardClickProbeUi(page, state) {
  if (state.editorOpen) {
    await page.locator('#cardEditorClose').click();
    await expect(page.locator('#modalEditCard')).toBeHidden();
    return;
  }

  if (state.datePickerOpen || state.labelPopoverOpen || state.cardDatePopoverOpen) {
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      if (typeof destroyActiveDueDatePicker === 'function') {
        destroyActiveDueDatePicker();
      }
      if (typeof closeCardDatePopover === 'function') {
        closeCardDatePopover();
      }
      if (typeof closeCardLabelSelector === 'function') {
        closeCardLabelSelector();
      }
    });
  }
}

async function getCardClickProbeState(page) {
  return await page.evaluate(() => {
    const modalEditCard = document.getElementById('modalEditCard');
    const editorOpen = Boolean(
      modalEditCard &&
      !modalEditCard.classList.contains('hidden') &&
      modalEditCard.getAttribute('aria-hidden') !== 'true' &&
      modalEditCard.style.display !== 'none'
    );

    return {
      editorOpen,
      datePickerOpen: Boolean(document.querySelector('.sb-themed-fdatepicker, .flatpickr-calendar.open, .flatpickr-calendar.inline')),
      cardDatePopoverOpen: Boolean(document.querySelector('.card-date-popover')),
      labelPopoverOpen: Boolean(document.querySelector('.card-label-selector-popover, .label-popover')),
    };
  });
}

async function getCardClickProbeTarget(page, point) {
  return await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    const describe = (target) => {
      if (!(target instanceof Element)) {
        return null;
      }

      return {
        tagName: target.tagName.toLowerCase(),
        id: target.id || '',
        className: typeof target.className === 'string' ? target.className : '',
      };
    };

    return {
      element: describe(element),
      button: describe(element && element.closest('button')),
      metadataAction: describe(element && element.closest('.metadata-action')),
      card: describe(element && element.closest('.card')),
    };
  }, point);
}

async function setEditorBody(page, body) {
  await page.locator('#cardEditorOverType .overtype-input').evaluate((element, nextBody) => {
    element.value = String(nextBody || '');
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, body);
}

async function waitForBoardWatch(page) {
  await expect.poll(async () => {
    return await page.evaluate(async () => {
      if (!window.board || typeof window.board.getBoardWatchToken !== 'function') {
        return 0;
      }

      return Number(await window.board.getBoardWatchToken()) || 0;
    });
  }, { timeout: 5000 }).toBeGreaterThan(0);
}

async function removePathWithRetries(targetPath, options = {}) {
  const retryableCodes = new Set(['EBUSY', 'ENOTEMPTY', 'EPERM']);
  let lastError = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await fs.rm(targetPath, options);
      return;
    } catch (error) {
      lastError = error;
      if (!error || !retryableCodes.has(error.code) || attempt === 5) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, 75 * (attempt + 1)));
    }
  }

  if (lastError) {
    throw lastError;
  }
}

const test = base.extend({
  boardRoot: async ({}, use) => {
    const fixture = await createFixtureBoard();

    try {
      await use(fixture.boardRoot);
    } finally {
      await removePathWithRetries(fixture.root, { recursive: true, force: true });
    }
  },

  userDataDir: async ({}, use) => {
    const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-playwright-profile-'));

    try {
      await use(userDataDir);
    } finally {
      await removePathWithRetries(userDataDir, { recursive: true, force: true });
    }
  },

  omarchyThemeDir: async ({}, use) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-playwright-omarchy-'));
    const themeDirectory = path.join(root, 'current', 'theme');
    await fs.mkdir(themeDirectory, { recursive: true });
    await fs.writeFile(path.join(themeDirectory, 'colors.toml'), [
      'mode = "dark"',
      'accent = "#7aa2f7"',
      'background = "#1a1b26"',
      'lighter_background = "#24283b"',
      'foreground = "#c0caf5"',
      'muted = "#565f89"',
      'selection = "#33467c"',
      '',
    ].join('\n'), 'utf8');
    await fs.writeFile(path.join(path.dirname(themeDirectory), 'theme.name'), 'Tokyo Night\n', 'utf8');

    try {
      await use(themeDirectory);
    } finally {
      await removePathWithRetries(root, { recursive: true, force: true });
    }
  },

  electronApp: async ({ userDataDir, omarchyThemeDir }, use) => {
    const app = await launchElectron({
      executablePath: electronBinary,
      args: ['.'],
      cwd: repoRoot,
      env: {
        ...process.env,
        SIGNBOARD_USER_DATA_DIR: userDataDir,
        SIGNBOARD_OMARCHY_THEME_DIR: omarchyThemeDir,
        SIGNBOARD_TEST_DISABLE_EXTERNAL_OPEN: '1',
        SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1',
        SIGNBOARD_TEST_ALLOW_DIRECT_LINKED_OBJECT_PATHS: '1',
        SIGNBOARD_TEST_AUTO_CONFIRM_OPEN_BOARD_PROTOCOL: '1',
      },
    });

    try {
      await use(app);
    } finally {
      await app.close();
    }
  },

  page: async ({ electronApp, boardRoot }, use) => {
    const page = await electronApp.firstWindow();
    if (shouldBringPlaywrightAppToFront) {
      await page.bringToFront();
    }
    await seedBoardState(page, boardRoot);
    await use(page);
  },
});

test('keeps add modals hidden on startup', async ({ page }) => {
  await expect(page.locator('#modalAddCard')).toBeHidden();
  await expect(page.locator('#modalAddCardToList')).toBeHidden();
  await expect(page.locator('#modalAddList')).toBeHidden();
  await expect(page.locator('#boardMenuPopover')).toBeHidden();
});

test('responds to sampled card surface clicks immediately after startup', async ({ page }) => {
  const card = page.locator('.list').first().locator('.card').first();
  await expect(card).toBeVisible();

  const box = await card.boundingBox();
  expect(box).toBeTruthy();

  const horizontalSamples = [0.02, 0.16, 0.33, 0.5, 0.67, 0.84, 0.98];
  const verticalSamples = [0.04, 0.22, 0.5, 0.78, 0.96];
  const misses = [];

  for (const yRatio of verticalSamples) {
    for (const xRatio of horizontalSamples) {
      const point = {
        x: box.x + Math.max(2, Math.min(box.width - 2, box.width * xRatio)),
        y: box.y + Math.max(2, Math.min(box.height - 2, box.height * yRatio)),
      };
      const roundedPoint = {
        x: Math.round(point.x),
        y: Math.round(point.y),
      };
      const target = await getCardClickProbeTarget(page, point);

      await page.mouse.click(point.x, point.y);
      const state = await getCardClickProbeState(page);

      if (!state.editorOpen && !state.datePickerOpen && !state.cardDatePopoverOpen && !state.labelPopoverOpen) {
        misses.push({
          point: roundedPoint,
          ratio: {
            x: xRatio,
            y: yRatio,
          },
          target,
        });
      }

      await closeCardClickProbeUi(page, state);
    }
  }

  expect(misses, JSON.stringify(misses, null, 2)).toEqual([]);
});

test('opens a card when a startup board refresh lands between pointer down and up', async ({ page }) => {
  const card = page.locator('.list').first().locator('.card').first();
  await expect(card).toBeVisible();

  const box = await card.boundingBox();
  expect(box).toBeTruthy();

  await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));
  await page.mouse.down();
  await page.evaluate(async () => {
    await renderBoard();
  });
  await page.mouse.up();

  await expect(page.locator('#modalEditCard')).toBeVisible();
});

test('About reports and copies the shared build identity', async ({ electronApp, page }) => {
  await expect(page.locator('#board')).toBeVisible();
  await page.evaluate(() => openAboutSignboardModal());
  const info = await page.evaluate(() => window.electronAPI.getAppInfo());
  await expect(page.locator('[data-about-app-version]')).toHaveText(info.buildLabel);
  if (info.buildInfo.buildId) {
    expect(info.buildInfo.buildId).toMatch(/^\d{8}\.\d+$/);
    await expect(page.locator('#aboutSignboardBuildMeta')).toContainText(info.buildInfo.sourceFingerprint.slice(0, 12));
  } else {
    await expect(page.locator('[data-about-app-version]')).toContainText('Unstamped source build');
    await expect(page.locator('#aboutSignboardBuildMeta')).toBeHidden();
  }
  await page.locator('#aboutSignboardCopyBuild').click();
  await expect(page.locator('#aboutSignboardBuildStatus')).toHaveText('Build details copied.');
  expect(await electronApp.evaluate(({ clipboard }) => clipboard.readText())).toBe(info.buildDetails);
});

test('installs native application menu actions', async ({ electronApp, page }) => {
  await expect(page.locator('#board')).toBeVisible();
  const snapshot = await electronApp.evaluate(({ Menu, app }) => {
    const appMenu = Menu.getApplicationMenu();
    const serializeMenuItem = (item) => ({
      label: item.label || item.role || item.type || '',
      role: item.role || '',
      enabled: item.enabled,
      submenu: item.submenu ? item.submenu.items.map(serializeMenuItem) : [],
    });

    return {
      appName: app.getName(),
      platform: process.platform,
      menu: appMenu ? appMenu.items.map(serializeMenuItem) : [],
    };
  });

  const findMenu = (label) => snapshot.menu.find((item) => item.label === label);
  const getSubmenuLabels = (label) => {
    const menu = findMenu(label);
    expect(menu, `Expected native ${label} menu`).toBeTruthy();
    return menu.submenu.map((item) => item.label);
  };

  expect(snapshot.appName).toBe('Signboard');
  expect(snapshot.menu.map((item) => item.label)).toEqual(expect.arrayContaining([
    'File',
    'Edit',
    'View',
    'Window',
    'Help',
  ]));

  const helpLabels = getSubmenuLabels('Help');
  expect(helpLabels).toEqual(expect.arrayContaining([
    'Documentation',
    'Install Signboard CLI',
    'Copy MCP Config',
    'Keyboard Shortcuts',
    'Signboard Releases',
  ]));

  const viewLabels = getSubmenuLabels('View');
  expect(viewLabels).toEqual(expect.arrayContaining([
    'Kanban View',
    'Table View',
    'Toggle Light/Dark Mode',
    'Choose Color Scheme...',
  ]));

  if (snapshot.platform === 'darwin') {
    const appLabels = getSubmenuLabels('Signboard');
    expect(appLabels).toEqual(expect.arrayContaining([
      'About Signboard',
      'Switch Board...',
      'Settings...',
      'Check for Updates...',
    ]));
  } else {
    expect(helpLabels).toEqual(expect.arrayContaining([
      'About Signboard',
      'Check for Updates...',
    ]));
  }
});

test('explains Obsidian-only actions outside an Obsidian vault', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);
  await page.locator('#cardEditorOpenWithLink').click();

  const popover = page.locator('#cardEditorOpenWithPopover');
  await expect(popover).toBeVisible();
  await expect(popover.getByRole('button', { name: 'Open in Obsidian' })).toHaveCount(0);
  await expect(popover.getByRole('button', { name: 'Create Linked Note' })).toHaveCount(0);
  await expect(popover.getByRole('button', { name: 'Send to Inbox' })).toHaveCount(0);
  await expect(popover.getByRole('button', { name: 'Copy Obsidian URI' })).toHaveCount(0);
  await expect(popover.getByRole('button', { name: 'Open in Default App' })).toBeVisible();
  await expect(popover.getByRole('button', { name: 'Reveal File' })).toBeVisible();
  await expect(popover.getByRole('button', { name: 'Copy Signboard Link' })).toBeVisible();
  await page.locator('#cardEditorLinkedObjectsLink').click();
  await expect(page.locator('#cardEditorLinkedObjectsPopover')).toBeVisible();
  const createLinkedNoteButton = page.locator('#cardEditorLinkedObjectsPopover').getByRole('button', { name: 'Create Linked Obsidian Note' });
  await expect(createLinkedNoteButton).toBeEnabled();
  await createLinkedNoteButton.click();
  await expect(page.locator('#modalObsidianVaultRequired')).toBeVisible();
  await expect(page.locator('#modalObsidianVaultRequired')).toContainText('Creating a linked Obsidian note only works when the current board folder is stored inside an Obsidian vault.');
  await page.locator('#modalObsidianVaultRequired').getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('#modalObsidianVaultRequired')).toBeHidden();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavObsidian').click();
  await page.locator('#btnGenerateObsidianBase').click();
  await expect(page.locator('#modalObsidianVaultRequired')).toBeVisible();
  await expect(page.locator('#modalObsidianVaultRequired')).toContainText('Generating an Obsidian Base only works when the current board folder is stored inside an Obsidian vault.');
  await page.locator('#modalObsidianVaultRequired').getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  expect(await pathExists(path.join(boardRoot, 'Signboard Board.base'))).toBe(false);
});

test('opens Obsidian-created boards through the Signboard board protocol', async ({ page, boardRoot }) => {
  const vaultRoot = path.dirname(boardRoot);
  const protocolBoardRoot = path.join(vaultRoot, 'Protocol Created Board');
  const listRoot = path.join(protocolBoardRoot, '000-To-do-stock');

  await fs.mkdir(path.join(vaultRoot, '.obsidian'), { recursive: true });
  await fs.mkdir(listRoot, { recursive: true });
  await fs.mkdir(path.join(protocolBoardRoot, 'XXX-Archive'), { recursive: true });
  await fs.writeFile(path.join(protocolBoardRoot, 'board-settings.md'), [
    '---',
    'labels: []',
    '---',
    '',
  ].join('\n'), 'utf8');
  await cardFrontmatter.writeCard(path.join(listRoot, '000-from-obsidian-ab123.md'), {
    frontmatter: {
      title: 'From Obsidian',
      signboard_id: 'ab123',
    },
    body: 'Created by the Obsidian companion plugin.',
  });

  await page.evaluate(async (openBoardUri) => {
    await window.electronAPI.openExternal(openBoardUri);
  }, `signboard://open-board?path=${encodeURIComponent(protocolBoardRoot)}`);

  await expect(page.locator('#boardName')).toHaveText('Protocol Created Board');
  await expect(page.locator('.card').filter({ hasText: 'From Obsidian' })).toBeVisible();
});

test('exposes Obsidian actions and generates a board Base', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const basePath = path.join(boardRoot, 'Signboard Board.base');
  const linkedNotePath = path.join(boardRoot, 'Linked Signboard Note.md');
  const renamedLinkedNotePath = path.join(boardRoot, 'Renamed Project Brief.md');
  const externalLinkedFilePath = path.join(path.dirname(boardRoot), 'linked-reference.pdf');

  await fs.mkdir(path.join(path.dirname(boardRoot), '.obsidian'), { recursive: true });
  await page.evaluate(async () => {
    await window.board.setActiveBoardRoot(window.boardRoot);
  });
  await expect.poll(async () => {
    try {
      await fs.access(basePath);
      return true;
    } catch {
      return false;
    }
  }).toBe(true);

  await openFirstCardInEditor(page);
  await page.locator('#cardEditorOpenWithLink').click();
  await expect(page.locator('#cardEditorOpenWithPopover')).toBeVisible();
  await expect(page.locator('#cardEditorOpenWithPopover')).toContainText('Open in Obsidian');
  await expect(page.locator('#cardEditorOpenWithPopover')).not.toContainText('Create Linked Note');
  await expect(page.locator('#cardEditorOpenWithPopover')).not.toContainText('Send to Inbox');
  await expect(page.locator('#cardEditorOpenWithPopover')).toContainText('Copy Signboard Link');

  const triggerBox = await page.locator('#cardEditorOpenWithLink').boundingBox();
  const popoverBox = await page.locator('#cardEditorOpenWithPopover').boundingBox();
  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  if (!triggerBox || !popoverBox || !viewport) {
    throw new Error('Unable to measure Open With popover placement.');
  }
  expect(popoverBox.x).toBeGreaterThanOrEqual(0);
  expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(viewport.width);
  expect(popoverBox.y).toBeLessThanOrEqual(triggerBox.y + triggerBox.height + 16);
  expect(popoverBox.x).toBeLessThanOrEqual(triggerBox.x + triggerBox.width + 8);

  const popoverLayerState = await page.evaluate(() => {
    const modal = document.getElementById('modalEditCard');
    const popover = document.getElementById('cardEditorOpenWithPopover');
    if (modal && typeof window.setAccessibleModalVisible === 'function') {
      window.setAccessibleModalVisible(modal, true, {
        display: 'flex',
        restoreFocus: false,
      });
    }

    return {
      inert: Boolean(popover && popover.inert),
      inertMarker: Boolean(popover && popover.hasAttribute('data-sb-modal-inert')),
    };
  });
  expect(popoverLayerState).toEqual({
    inert: false,
    inertMarker: false,
  });

  const titleBoxBeforeLink = await page.locator('#cardEditorTitle').boundingBox();
  if (!titleBoxBeforeLink) {
    throw new Error('Unable to measure card title before linking.');
  }

  await page.evaluate(() => {
    window.boardRoot = '';
  });
  await page.locator('#cardEditorOpenWithLink').click();
  await expect(page.locator('#cardEditorOpenWithPopover')).toBeHidden();
  await page.locator('#cardEditorLinkedObjectsLink').click();
  await expect(page.locator('#cardEditorLinkedObjectsPopover')).toBeVisible();
  await page.locator('#cardEditorLinkedObjectsPopover').getByRole('button', { name: 'Create Linked Obsidian Note' }).click();
  await expect.poll(async () => {
    try {
      await fs.access(linkedNotePath);
      return true;
    } catch {
      return false;
    }
  }).toBe(true);
  const linkedNoteRaw = await fs.readFile(linkedNotePath, 'utf8');
  expect(linkedNoteRaw).toContain('signboard_card_id: stock');
  expect(linkedNoteRaw).not.toContain('# Plan release notes');
  expect(linkedNoteRaw).not.toContain('## Notes');
  await expect.poll(async () => {
    const updatedCard = await cardFrontmatter.readCard(cardPath);
    return updatedCard.frontmatter.related || [];
  }).toContain('[[Playwright Board/Linked Signboard Note]]');
  await expect.poll(async () => {
    const updatedCard = await cardFrontmatter.readCard(cardPath);
    return updatedCard.frontmatter.linked_objects || [];
  }).toContainEqual(expect.objectContaining({
    type: 'obsidian-note',
    path: linkedNotePath,
  }));
  const titleBoxAfterLink = await page.locator('#cardEditorTitle').boundingBox();
  if (!titleBoxAfterLink) {
    throw new Error('Unable to measure card title after linking.');
  }
  expect(titleBoxAfterLink.y).toBeCloseTo(titleBoxBeforeLink.y, 0);
  const relatedNoteButton = page
    .locator('#cardEditorRelatedNotes')
    .getByRole('button', { name: 'Open Linked Signboard Note' });
  await expect(relatedNoteButton).toBeVisible();
  await expect(page.locator('#cardEditorLinkedObjectsCount')).toHaveText('1');
  await relatedNoteButton.click();
  await expect(page.locator('#signboardStatusRegion'))
    .toHaveText('Opened Linked Signboard Note.');

  await fs.rename(linkedNotePath, renamedLinkedNotePath);
  const cardAfterLinkedNoteRename = await cardFrontmatter.readCard(cardPath);
  await cardFrontmatter.writeCard(cardPath, {
    frontmatter: {
      ...cardAfterLinkedNoteRename.frontmatter,
      related: ['[[Playwright Board/Renamed Project Brief]]'],
    },
    body: cardAfterLinkedNoteRename.body,
  });

  await page.evaluate((nextBoardRoot) => {
    window.boardRoot = nextBoardRoot;
  }, normalizeBoardRoot(boardRoot));
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  await openFirstCardInEditor(page);

  const renamedRelatedNoteButton = page
    .locator('#cardEditorRelatedNotes')
    .getByRole('button', { name: 'Open Renamed Project Brief' });
  await expect(renamedRelatedNoteButton).toBeVisible();
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Open Linked Signboard Note' })).toHaveCount(0);
  await expect(page.locator('#cardEditorRelatedNotes .card-editor-related-note')).toHaveCount(1);
  await expect(page.locator('#cardEditorLinkedObjectsCount')).toHaveText('1');
  await renamedRelatedNoteButton.click();
  await expect(page.locator('#signboardStatusRegion'))
    .toHaveText('Opened Renamed Project Brief.');
  await fs.unlink(renamedLinkedNotePath);
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  await openFirstCardInEditor(page);

  const missingRelatedNoteButton = page
    .locator('#cardEditorRelatedNotes')
    .getByRole('button', { name: 'Open missing Renamed Project Brief' });
  await expect(missingRelatedNoteButton).toBeVisible();
  await expect(page.locator('#cardEditorRelatedNotes .card-editor-related-note.is-missing')).toContainText('Missing: Renamed Project Brief');
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Recreate Renamed Project Brief' })).toBeVisible();
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Relink Renamed Project Brief' })).toBeVisible();
  await missingRelatedNoteButton.click();
  await expect(page.locator('#signboardStatusRegion'))
    .toHaveText('Linked note not found.');
  await page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Recreate Renamed Project Brief' }).click();
  await expect.poll(async () => {
    try {
      await fs.access(renamedLinkedNotePath);
      return true;
    } catch {
      return false;
    }
  }).toBe(true);
  await expect(page.locator('#cardEditorRelatedNotes .card-editor-related-note.is-missing')).toHaveCount(0);
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Open Renamed Project Brief' })).toBeVisible();
  await page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Remove Renamed Project Brief' }).click();
  await expect(page.locator('#cardEditorRelatedNotes')).toBeHidden();
  await expect(page.locator('#cardEditorLinkedObjectsCount')).toBeHidden();
  await expect.poll(async () => {
    const updatedCard = await cardFrontmatter.readCard(cardPath);
    return updatedCard.frontmatter.related || [];
  }).toEqual([]);
  await expect.poll(async () => {
    const updatedCard = await cardFrontmatter.readCard(cardPath);
    return updatedCard.frontmatter.linked_objects || [];
  }).toEqual([]);

  await page.locator('#cardEditorLinkedObjectsLink').click();
  await expect(page.locator('#cardEditorLinkedObjectsPopover')).toBeVisible();
  await page.locator('#cardEditorLinkedObjectsPopover').getByRole('button', { name: 'Link URL...' }).click();
  await expect(page.locator('#cardEditorLinkedObjectUrlForm')).toBeVisible();
  await expect(page.locator('#cardEditorLinkedObjectUrlInput')).toBeFocused();
  await page.locator('#cardEditorLinkedObjectUrlInput').fill('example.com/docs');
  await page.locator('#cardEditorLinkedObjectUrlForm').getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Open example.com' })).toBeVisible();
  await expect(page.locator('#cardEditorLinkedObjectsCount')).toHaveText('1');
  await expect.poll(async () => {
    const updatedCard = await cardFrontmatter.readCard(cardPath);
    return updatedCard.frontmatter.linked_objects || [];
  }).toContainEqual(expect.objectContaining({
    type: 'url',
    url: 'https://example.com/docs',
  }));

  await fs.writeFile(externalLinkedFilePath, 'PDF placeholder', 'utf8');
  await page.evaluate(({ cardPath: activeCardPath, filePath }) => {
    window.__signboardTestLinkDroppedObjects = async (_cardPath, files) => {
      window.__linkedObjectDropFilesAreArray = Array.isArray(files);
      window.__linkedObjectDropFileCount = files ? files.length : 0;
      const result = await window.board.addLinkedObject(activeCardPath, {
        type: 'file',
        path: filePath,
      });
      return {
        ok: true,
        linkedObjects: [{
          type: 'file',
          title: 'linked-reference.pdf',
          path: filePath,
        }],
        frontmatter: result.frontmatter,
      };
    };
  }, { cardPath, filePath: externalLinkedFilePath });
  await page.evaluate(() => {
    const existingInput = document.getElementById('linkedObjectDropTestInput');
    if (existingInput) {
      existingInput.remove();
    }
    const input = document.createElement('input');
    input.id = 'linkedObjectDropTestInput';
    input.type = 'file';
    input.style.position = 'fixed';
    input.style.left = '-10000px';
    document.body.appendChild(input);
  });
  await page.locator('#linkedObjectDropTestInput').setInputFiles(externalLinkedFilePath);
  await page.evaluate(async () => {
    const input = document.getElementById('linkedObjectDropTestInput');
    const dropTarget = document.querySelector('#cardEditorOverType .overtype-input');
    if (!input || !dropTarget || !input.files || input.files.length === 0) {
      throw new Error('Unable to prepare dropped linked-object file.');
    }

    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(input.files[0]);
    dropTarget.dispatchEvent(new DragEvent('dragenter', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
    }));
    dropTarget.dispatchEvent(new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
    }));
  });
  await expect(page.locator('#modalEditCard')).toHaveClass(/card-editor-drop-active/);
  await page.evaluate(async () => {
    const input = document.getElementById('linkedObjectDropTestInput');
    const dropTarget = document.querySelector('#cardEditorOverType .overtype-input');
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(input.files[0]);
    dropTarget.dispatchEvent(new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
    }));
  });
  await expect(page.locator('#modalEditCard')).not.toHaveClass(/card-editor-drop-active/);
  await expect.poll(async () => page.evaluate(() => window.__linkedObjectDropFileCount || 0)).toBe(1);
  await expect.poll(async () => page.evaluate(() => window.__linkedObjectDropFilesAreArray === true)).toBe(true);
  await expect(page.locator('#cardEditorRelatedNotes').getByRole('button', { name: 'Open linked-reference.pdf' })).toBeVisible();
  await expect(page.locator('#cardEditorLinkedObjectsCount')).toHaveText('2');
  await page.evaluate(() => {
    delete window.__signboardTestLinkDroppedObjects;
  });

  await page.locator('#cardEditorOpenWithLink').click();
  await expect(page.locator('#cardEditorOpenWithPopover')).toBeVisible();
  await page.locator('#cardEditorOpenWithPopover').getByRole('button', { name: 'Copy Signboard Link' }).click();
  await expect(page.locator('#signboardStatusRegion')).toHaveText('Copied Signboard link.');
  await page.locator('#cardEditorOpenWithLink').click();
  await expect(page.locator('#cardEditorOpenWithPopover')).toBeVisible();

  await page.evaluate((nextBoardRoot) => {
    window.boardRoot = nextBoardRoot;
  }, normalizeBoardRoot(boardRoot));
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  const planCard = page.locator('.list').first().locator('.card').filter({ hasText: 'Plan release notes' });
  await expect(planCard.locator('.linked-objects-badge-inline')).toHaveText('2');
  await page.keyboard.press(getCurrentBoardPlannerShortcut('1'));
  await expect(page.locator('main#board')).toHaveClass(/board-view-table/);
  await expect(page.locator('.board-table-heading-links')).toHaveText('Links');
  const planRow = page.locator('.board-table-row').filter({ hasText: 'Plan release notes' });
  await expect(planRow.locator('.board-table-linked-objects-badge')).toHaveText('2');
  await page.keyboard.press(getShortcut('1'));
  await expect(page.locator('main#board')).not.toHaveClass(/board-view-table/);

  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavObsidian').click();
  await expect(page.locator('#boardSettingsPanelObsidian')).toBeVisible();
  await page.locator('#btnGenerateObsidianBase').click();
  await expect(page.locator('#boardSettingsObsidianStatus')).toContainText('Generated Signboard Board.base');

  await fs.access(basePath);
  const baseRaw = await fs.readFile(basePath, 'utf8');
  expect(baseRaw).toContain('title:');
  expect(baseRaw).toContain('- title');
  expect(baseRaw).toContain('linked_objects:');
  expect(baseRaw).toContain('- linked_objects');
  const card = await cardFrontmatter.readCard(cardPath);
  expect(card.frontmatter.signboard_board).toBe(path.basename(boardRoot));
  expect(card.frontmatter.signboard_list).toBe('To-do');
  expect(card.frontmatter.status).toBe('To-do');
  expect(card.frontmatter.signboard_uri).toBe('signboard://open-card?id=stock');
});

test('activating a vault board creates its Base without rewriting cards', async ({ page, boardRoot }) => {
  const listPath = path.join(boardRoot, '000-To-do-stock');
  const cardPath = path.join(listPath, '099-activation-metadata-ab123.md');
  const basePath = path.join(boardRoot, 'Signboard Board.base');

  await cardFrontmatter.writeCard(cardPath, {
    frontmatter: {
      title: 'Leave this card alone on activation',
    },
    body: 'This card intentionally has no Signboard metadata yet.',
  });
  const originalCardContent = await fs.readFile(cardPath, 'utf8');
  await fs.mkdir(path.join(path.dirname(boardRoot), '.obsidian'), { recursive: true });

  await page.evaluate(async () => {
    await window.board.setActiveBoardRoot(window.boardRoot);
  });

  await expect.poll(async () => {
    try {
      await fs.access(basePath);
      return true;
    } catch {
      return false;
    }
  }).toBe(true);

  await expect.poll(async () => fs.readFile(cardPath, 'utf8')).toBe(originalCardContent);
});

test('shows the workspace view dock without covering board tabs', async ({ page }) => {
  const dockBox = await page.locator('#workspaceViewDock').boundingBox();
  const firstTabBox = await page.locator('.board-tab').first().boundingBox();

  if (!dockBox || !firstTabBox) {
    throw new Error('Unable to measure workspace view dock or first board tab.');
  }

  expect(dockBox.y).toBeGreaterThan(firstTabBox.y + firstTabBox.height);
});

test('refreshes board card previews after external markdown edits', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const card = await cardFrontmatter.readCard(cardPath);

  await waitForBoardWatch(page);
  await cardFrontmatter.writeCard(cardPath, {
    frontmatter: card.frontmatter,
    body: 'Clean MCP notes.',
  });

  await expect(page.locator('.list').first().locator('.card').first().locator('.card-body p')).toHaveText('Clean MCP notes.');
});

test('refreshes an unchanged open card editor after external markdown edits', async ({ page, boardRoot }, testInfo) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const card = await cardFrontmatter.readCard(cardPath);

  await waitForBoardWatch(page);
  await openFirstCardInEditor(page);
  await cardFrontmatter.writeCard(cardPath, {
    frontmatter: card.frontmatter,
    body: 'Cleaned while the editor stayed open.',
  });

  try {
    await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue('Cleaned while the editor stayed open.');
  } catch (error) {
    await testInfo.attach('editor-refresh-state', { contentType: 'application/json', body: JSON.stringify(await page.evaluate(async () => ({
      clean: isActiveEditorUnchangedFromDisk(), active: isCardEditorActive(),
      baseline: activeEditorDiskState, currentBody: getEditorBodyValue(), currentTitle: getEditorTitleValue(),
      currentMetadata: getEditorFrontmatter(), pendingSave: Boolean(pendingEditorSaveTimer), saving: editorSaveOperationInFlight,
      watchedRoot: externalBoardWatchRoot, rememberedToken: externalBoardWatchToken, token: await window.board.getBoardWatchToken(),
      refreshPending: externalBoardRefreshPending, refreshBlocked: isExternalBoardRefreshBlocked(),
      disk: await window.board.readCard(getActiveEditorCardPath()),
    })), null, 2) });
    throw error;
  }
});

test('does not throw when formatting invalid due date values', async ({ page }) => {
  const values = await page.evaluate(async () => {
    return {
      empty: await window.board.formatDueDate(''),
      invalid: await window.board.formatDueDate('not-a-date'),
      impossible: await window.board.formatDueDate('2026-02-31'),
      valid: await window.board.formatDueDate('2026-03-14'),
    };
  });

  expect(values).toEqual({
    empty: '',
    invalid: 'not-a-date',
    impossible: '2026-02-31',
    valid: 'Mar 14',
  });
});

test('renders card start and due dates as a compact date range', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');

  await cardFrontmatter.updateFrontmatter(cardPath, {
    start: '2026-06-17',
    due: '2026-06-26',
  });
  await page.evaluate(async () => {
    await renderBoard();
  });

  const firstCard = page.locator('.list').first().locator('.card').first();
  const dateButton = firstCard.locator('.card-date-action');
  await expect(dateButton).toContainText('Jun 17-26');
  await expect(dateButton).toHaveAttribute('aria-label', 'Dates Jun 17 through Jun 26. Change dates.');

  await dateButton.click();
  const datePopover = page.locator('.card-date-popover');
  await expect(datePopover).toBeVisible();
  await expect(datePopover.getByRole('button', { name: 'Change start date' })).toContainText('Jun 17');
  await expect(datePopover.getByRole('button', { name: 'Change due date' })).toContainText('Jun 26');
});

test('wraps long unbroken card text inside the card', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const card = await cardFrontmatter.readCard(cardPath);
  const unbrokenText = 'https://infinitestategames.itch.io/ddmrpocket';

  await cardFrontmatter.writeCard(cardPath, {
    frontmatter: { ...card.frontmatter, title: unbrokenText },
    body: 'W'.repeat(80),
  });
  await page.evaluate(async () => {
    await renderBoard();
  });

  const overflow = await page.evaluate(() => {
    const firstCard = document.querySelector('.list .card');
    const title = firstCard.querySelector('.card-title-button');
    const body = firstCard.querySelector('.card-body p');

    return {
      title: title.scrollWidth - title.clientWidth,
      body: body.scrollWidth - body.clientWidth,
    };
  });

  expect(overflow.title).toBeLessThanOrEqual(0);
  expect(overflow.body).toBeLessThanOrEqual(0);
});

test('keeps the card date popover open during a pending board refresh', async ({ page }) => {
  const firstCard = page.locator('.list').first().locator('.card').first();
  await firstCard.hover();

  await firstCard.locator('.card-date-action').click();
  const datePopover = page.locator('.card-date-popover');
  await expect(datePopover).toBeVisible();

  const popoverBox = await datePopover.boundingBox();
  expect(popoverBox).toBeTruthy();

  await page.mouse.move(
    popoverBox.x + (popoverBox.width / 2),
    popoverBox.y + (popoverBox.height / 2),
  );

  await page.evaluate(async () => {
    await runExternalBoardRefresh();
  });

  await page.mouse.move(
    popoverBox.x + popoverBox.width + 24,
    popoverBox.y + (popoverBox.height / 2),
  );

  await expect(datePopover).toBeVisible();
});

test('keeps the card label picker open during a pending board refresh', async ({ page }) => {
  const firstCard = page.locator('.list').first().locator('.card').first();
  await firstCard.hover();

  await firstCard.locator('.card-label-button').click();
  const labelPopover = page.locator('.card-label-popover');
  await expect(labelPopover).toBeVisible();

  const popoverBox = await labelPopover.boundingBox();
  expect(popoverBox).toBeTruthy();

  await page.mouse.move(
    popoverBox.x + (popoverBox.width / 2),
    popoverBox.y + (popoverBox.height / 2),
  );

  await page.evaluate(async () => {
    await runExternalBoardRefresh();
  });

  await page.mouse.move(
    popoverBox.x + popoverBox.width + 24,
    popoverBox.y + (popoverBox.height / 2),
  );

  await expect(labelPopover).toBeVisible();
});

test('keeps the list actions popover open during a pending board refresh', async ({ page }) => {
  const firstList = page.locator('.list').first();
  await expect(firstList).toBeVisible();

  await firstList.locator('.list-actions-button').click();
  const listActionsPopover = page.locator('#listActionsPopover');
  await expect(listActionsPopover).toBeVisible();

  const popoverBox = await listActionsPopover.boundingBox();
  expect(popoverBox).toBeTruthy();

  await page.mouse.move(
    popoverBox.x + (popoverBox.width / 2),
    popoverBox.y + (popoverBox.height / 2),
  );

  await page.evaluate(async () => {
    await runExternalBoardRefresh();
  });

  await page.mouse.move(
    popoverBox.x + popoverBox.width + 24,
    popoverBox.y + (popoverBox.height / 2),
  );

  await expect(listActionsPopover).toBeVisible();
});

test('opens board label settings from the card label picker shortcut', async ({ page }) => {
  const firstCard = page.locator('.list').first().locator('.card').first();
  await firstCard.hover();

  await firstCard.locator('.card-label-button').click();
  const labelPopover = page.locator('.card-label-popover');
  await expect(labelPopover).toBeVisible();

  await labelPopover.getByRole('button', { name: 'Open label settings' }).click();

  await expect(labelPopover).toBeHidden();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await expect(page.locator('#boardSettingsNavLabels')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#boardSettingsPanelLabels')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#boardSettingsLabels .board-settings-label-name').first()).toBeFocused();
});

test('closes the card date picker before opening the label picker', async ({ page }) => {
  const firstCard = page.locator('.list').first().locator('.card').first();
  await firstCard.hover();

  await firstCard.locator('.card-date-action').click();
  const datePopover = page.locator('.card-date-popover');
  await expect(datePopover).toBeVisible();
  await datePopover.getByRole('button', { name: 'Set due date' }).click();
  await expect(page.locator('.sb-themed-fdatepicker')).toBeVisible();

  await firstCard.locator('.card-label-button').click();
  await expect(page.locator('.sb-themed-fdatepicker')).toBeHidden();
  await expect(datePopover).toBeHidden();
  await expect(page.locator('.card-label-popover')).toBeVisible();
});

test('navigates board search results from the keyboard', async ({ page }) => {
  const searchInput = page.locator('#boardSearchInput');
  const planCardButton = page.locator('.card-title-button').filter({ hasText: 'Plan release notes' });
  const polishCardButton = page.locator('.card-title-button').filter({ hasText: 'Polish homepage copy' });

  await searchInput.focus();
  await searchInput.fill('the');
  await page.keyboard.press('Enter');
  await expect(planCardButton).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(polishCardButton).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(searchInput).toBeFocused();
  await expect(searchInput).toHaveValue('the');

  await page.keyboard.press('Escape');
  await expect(searchInput).toHaveValue('');

  await searchInput.fill('copy');
  await page.keyboard.press('Enter');
  await expect(polishCardButton).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorTitle')).toHaveText('Polish homepage copy');
});

test('navigates board popovers and settings sections from the keyboard', async ({ page }) => {
  const listActionsButton = page.locator('.list-actions-button').first();
  await listActionsButton.click();
  await expect(page.locator('.list-actions-option').filter({ hasText: 'Add new card' })).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.list-actions-option').filter({ hasText: 'Add new list' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('.list-actions-option').filter({ hasText: 'Archive this list' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#listActionsPopover')).toBeHidden();
  await expect(listActionsButton).toBeFocused();

  const filterButton = page.locator('#labelFilterButton');
  await filterButton.click();
  await expect(page.locator('#labelFilterPopover input').nth(0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#labelFilterPopover input').nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#labelFilterPopover input').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#labelFilterPopover')).toBeHidden();
  await expect(filterButton).toBeFocused();

  const cardLabelButton = page.locator('.card-label-button').first();
  await cardLabelButton.click();
  await expect(page.locator('.card-label-popover input').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.card-label-popover input').nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.card-label-popover')).toHaveCount(0);
  await expect(cardLabelButton).toBeFocused();

  await page.keyboard.press(getShortcut(','));
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await expect(page.locator('#boardSettingsNavApp')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#boardSettingsNavNotifications')).toBeFocused();
  await expect(page.locator('#boardSettingsPanelNotifications')).toHaveAttribute('aria-hidden', 'false');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#boardSettingsNavSmartActions')).toBeFocused();
  await expect(page.locator('#boardSettingsPanelSmartActions')).toHaveAttribute('aria-hidden', 'false');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#boardSettingsNavGeneral')).toBeFocused();
  await expect(page.locator('#boardSettingsPanelGeneral')).toHaveAttribute('aria-hidden', 'false');
  await page.keyboard.press('End');
  await expect(page.locator('#boardSettingsNavImport')).toBeFocused();
  await expect(page.locator('#boardSettingsPanelImport')).toHaveAttribute('aria-hidden', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalBoardSettings')).toBeHidden();
});

test('pans the board horizontally by dragging the board background', async ({ page, boardRoot }) => {
  await addBoardListColumns(page, boardRoot, 9);
  const origin = await measureBoardPanOrigin(page);
  const board = page.locator('#board');

  expect(origin.scrollRange).toBeGreaterThan(200);

  await page.mouse.move(origin.x, origin.y);
  await page.mouse.down();
  await page.mouse.move(origin.x - 60, origin.y);
  await expect(board).toHaveClass(/board-panning/);

  await page.mouse.move(origin.x - 200, origin.y);
  await page.mouse.up();

  await expect(board).not.toHaveClass(/board-panning/);
  expect(await page.evaluate(() => document.getElementById('board').scrollLeft)).toBe(200);
});

test('leaves list dragging alone while board panning is available', async ({ page, boardRoot }) => {
  await addBoardListColumns(page, boardRoot, 9);
  const listBox = await page.locator('.list').first().boundingBox();

  if (!listBox) {
    throw new Error('Unable to measure the first list column.');
  }

  await page.mouse.move(listBox.x + listBox.width / 2, listBox.y + 8);
  await page.mouse.down();
  await page.mouse.move(listBox.x + listBox.width / 2 - 120, listBox.y + 8);

  await expect(page.locator('#board')).not.toHaveClass(/board-panning/);
  expect(await page.evaluate(() => document.getElementById('board').scrollLeft)).toBe(0);

  await page.mouse.up();
});

test('renders card drag ghost as an empty drop slot', async ({ page }) => {
  const card = page.locator('.list').first().locator('.card').first();
  const frame = card.locator('.card-drag-frame');

  await expect(card.locator('h3')).toHaveText('Plan release notes');

  await card.evaluate((element) => {
    element.classList.add('card-sortable--ghost');
  });

  await expect(card).toHaveCSS('opacity', '1');
  await expect(frame).toHaveCSS('border-top-style', 'dashed');
  await expect(card.locator('h3')).toHaveCSS('visibility', 'hidden');
  await expect(card.locator('.card-body')).toHaveCSS('visibility', 'hidden');
});

for (const filterMode of ['label', 'date', 'search']) {
  test(`drags filtered cards with ${filterMode} filters while preserving hidden cards and list order`, async ({ page, boardRoot }) => {
    const todo = path.join(boardRoot, '000-To-do-stock');
    const doing = path.join(boardRoot, '001-Doing-stock');
    const today = formatLocalIsoDate();
    await cardFrontmatter.writeCard(path.join(todo, '000-plan-release-stock.md'), {
      frontmatter: { title: 'Plan release notes', labels: ['launch'], due: today },
      body: 'Visible triage card.',
    });
    for (const [file, title, visible] of [
      ['001-hidden-first-Hd001.md', 'Hidden first', false],
      ['002-release-followup-Vs001.md', 'Release followup', true],
      ['003-hidden-last-Hd002.md', 'Hidden last', false],
    ]) {
      await cardFrontmatter.writeCard(path.join(todo, file), {
        frontmatter: {
          title, status: 'To-do', signboard_list: 'To-do', custom: 'Preserve on move',
          ...(visible ? { labels: ['launch'], due: today } : {}),
        },
        body: `Original body for ${title}.`,
      });
    }
    // Reload after fixture writes so their watch events cannot replace a drag target.
    await seedBoardState(page, boardRoot);
    await page.waitForTimeout(650);
    await page.evaluate(async (mode) => {
      if (mode === 'label') getBoardLabelState().filterIds = ['launch'];
      if (mode === 'date') getBoardLabelState().activeDateFilter = 'today';
      if (mode === 'search') setBoardSearchQuery('release');
      await renderBoard();
    }, filterMode);
    const listPaths = await page.locator('.list').evaluateAll((lists) => lists.map((list) => list.dataset.path));
    const source = page.locator('.list').nth(0);
    const target = page.locator('.list').nth(1);
    const visibleCards = source.locator('.card:not(.card-filtered-out)');
    await expect(visibleCards).toHaveCount(2);
    await expect(target.locator('.card:not(.card-filtered-out)')).toHaveCount(0);
    // Keep a reference to prove that successful moves update the existing DOM.
    await source.evaluate((element) => { window.filteredDragSource = element; });

    const drag = async (card, destination) => {
      // Wait for Sortable's previous move animation before measuring the next drag.
      await card.click({ trial: true });
      const box = await card.boundingBox();
      expect(box).toBeTruthy();
      const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x + 8, start.y + 8, { steps: 3 });
      await expect(page.locator('.card-sortable--fallback')).toHaveCount(1);
      await page.mouse.move(destination.x, destination.y, { steps: 12 });
      await page.mouse.up();
      await expect(page.locator('.card-sortable--fallback')).toHaveCount(0);
    };

    // Reorder within the filtered list, across a hidden card.
    const firstBox = await visibleCards.first().boundingBox();
    await drag(visibleCards.nth(1), { x: firstBox.x + firstBox.width / 2, y: firstBox.y + 4 });
    await expect(visibleCards.first().locator('h3')).toHaveText('Release followup');
    await expect.poll(async () => (await fs.readdir(todo)).filter((name) => name.endsWith('.md')).sort()[0])
      .toContain('release-followup');

    // The destination has cards, but every one is hidden by the filter.
    const targetBox = await target.boundingBox();
    await drag(visibleCards.first(), { x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height - 12 });
    const moved = target.locator('.card:not(.card-filtered-out)');
    await expect(moved.locator('h3')).toHaveText('Release followup');
    await expect.poll(async () => (await fs.readdir(doing)).filter((name) => name.endsWith('.md')).length).toBe(2);
    await expect.poll(async () => {
      const cardPath = await moved.getAttribute('data-path');
      try {
        const { frontmatter, body } = await cardFrontmatter.readCard(cardPath);
        return {
          status: frontmatter.status, list: frontmatter.signboard_list,
          moves: (frontmatter.activity || []).filter((event) => event.type === 'moved-list').length,
          custom: frontmatter.custom, body: body.trim(),
        };
      } catch { return null; }
    }).toEqual({
      status: 'Doing', list: 'Doing', moves: 1,
      custom: 'Preserve on move', body: 'Original body for Release followup.',
    });
    expect(await source.evaluate((element) => element === window.filteredDragSource)).toBe(true);
    expect(await page.locator('.list').evaluateAll((lists) => lists.map((list) => list.dataset.path))).toEqual(listPaths);
    expect((await fs.readdir(boardRoot)).filter((name) => /^\d+-/.test(name)).sort())
      .toEqual(['000-To-do-stock', '001-Doing-stock', '002-Done-stock']);

    // Clearing filters must reveal every hidden card in its original relative order.
    await page.evaluate(async () => {
      getBoardLabelState().filterIds = [];
      getBoardLabelState().activeDateFilter = '';
      setBoardSearchQuery('');
      await renderBoard();
    });
    await expect(source.locator('.card h3')).toHaveText(['Plan release notes', 'Hidden first', 'Hidden last']);
    for (const list of [source, target]) {
      const diskPath = await list.getAttribute('data-path');
      const domPaths = await list.locator('.card').evaluateAll((cards) => cards.map((card) => card.dataset.path));
      const diskPaths = (await fs.readdir(diskPath)).filter((name) => name.endsWith('.md')).sort().map((name) => path.join(diskPath, name));
      expect(domPaths.map((entry) => entry.replace(/\\/g, '/')))
        .toEqual(diskPaths.map((entry) => entry.replace(/\\/g, '/')));
      for (const cardPath of diskPaths) {
        const card = await cardFrontmatter.readCard(cardPath);
        if (card.frontmatter.title.startsWith('Hidden')) {
          expect(card.body.trim()).toBe(`Original body for ${card.frontmatter.title}.`);
        }
      }
    }
    await target.locator('.card').filter({ hasText: 'Release followup' }).locator('.card-title-button').click();
    await expect(page.locator('#cardEditorTitle')).toHaveText('Release followup');
  });
}

test('date-filtered card drops into completed lists refresh visibility without rerendering', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const card = await cardFrontmatter.readCard(cardPath);
  card.frontmatter.due = formatLocalIsoDate();
  await cardFrontmatter.writeCard(cardPath, card);
  await seedBoardState(page, boardRoot);
  await page.waitForTimeout(650);
  await page.evaluate(async () => {
    getBoardLabelState().activeDateFilter = 'today';
    await renderBoard();
    window.completedDropCard = document.querySelector('.card:not(.card-filtered-out)');
  });
  const source = page.locator('.list').first().locator('.card:not(.card-filtered-out)');
  const target = page.locator('.list').nth(2);
  const box = await source.boundingBox();
  const targetBox = await target.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2 + 8);
  await expect(page.locator('.card-sortable--fallback')).toHaveCount(1);
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height - 12, { steps: 15 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => ({
    path: window.completedDropCard.dataset.path.replace(/\\/g, '/').includes('/002-Done-stock/'),
    hidden: window.completedDropCard.classList.contains('card-filtered-out'),
    connected: window.completedDropCard.isConnected,
  }))).toEqual({ path: true, hidden: true, connected: true });
  const movedPath = await page.evaluate(() => window.completedDropCard.dataset.path);
  expect((await cardFrontmatter.readCard(movedPath)).frontmatter.due).toBe(formatLocalIsoDate());
});

test('does not leave duplicate card nodes after rapid cross-list dragging', async ({ page }) => {
  // This exercises a settled board; startup theme/watch refreshes have their own tests.
  await page.waitForTimeout(650);
  const card = page.locator('.list').first().locator('.card').first();
  const firstList = page.locator('.list').first();
  const secondList = page.locator('.list').nth(1);

  const cardBox = await card.boundingBox();
  const firstListBox = await firstList.boundingBox();
  const secondListBox = await secondList.boundingBox();

  if (!cardBox || !firstListBox || !secondListBox) {
    throw new Error('Unable to measure card/list positions.');
  }

  const start = {
    x: cardBox.x + (cardBox.width / 2),
    y: cardBox.y + (cardBox.height / 2),
  };
  const firstListBottom = {
    x: firstListBox.x + (firstListBox.width / 2),
    y: firstListBox.y + firstListBox.height - 24,
  };
  const secondListBottom = {
    x: secondListBox.x + (secondListBox.width / 2),
    y: secondListBox.y + secondListBox.height - 24,
  };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 6, start.y + 6);
  await expect(page.locator('.card-sortable--fallback')).toHaveCount(1);
  for (let index = 0; index < 10; index += 1) {
    await page.mouse.move(secondListBottom.x, secondListBottom.y, { steps: 3 });
    await page.mouse.move(firstListBottom.x, firstListBottom.y, { steps: 3 });
  }

  const duringDrag = await page.evaluate(() => ({
    fallbackCount: document.querySelectorAll('.card-sortable--fallback').length,
    ghostCount: document.querySelectorAll('.card-sortable--ghost').length,
    fallbackInCardListCount: Array.from(document.querySelectorAll('.card-sortable--fallback')).filter((element) => element.closest('.cards')).length,
    fallbackOpacity: (() => {
      const fallback = document.querySelector('.card-sortable--fallback');
      return fallback ? window.getComputedStyle(fallback).opacity : '';
    })(),
    cardsByPath: Array.from(document.querySelectorAll('.card[data-path]')).reduce((counts, element) => {
      const path = String(element.dataset.path || '');
      counts[path] = (counts[path] || 0) + 1;
      return counts;
    }, {}),
  }));

  expect(duringDrag.fallbackCount).toBe(1);
  expect(duringDrag.ghostCount).toBe(1);
  expect(duringDrag.fallbackInCardListCount).toBe(0);
  expect(duringDrag.fallbackOpacity).toBe('1');

  await page.mouse.up();
  await expect(page.locator('.card-sortable--fallback')).toHaveCount(0);
  await expect(page.locator('.card-sortable--ghost')).toHaveCount(0);

  const afterDrop = await page.evaluate(() => ({
    fallbackCount: document.querySelectorAll('.card-sortable--fallback').length,
    ghostCount: document.querySelectorAll('.card-sortable--ghost').length,
    cardsByPath: Array.from(document.querySelectorAll('.card[data-path]')).reduce((counts, element) => {
      const path = String(element.dataset.path || '');
      counts[path] = (counts[path] || 0) + 1;
      return counts;
    }, {}),
  }));

  expect(afterDrop.fallbackCount).toBe(0);
  expect(afterDrop.ghostCount).toBe(0);

  for (const count of Object.values(afterDrop.cardsByPath)) {
    expect(count).toBe(1);
  }
});

test('keeps slow cross-list dragging healthy over blank board areas', async ({ page, boardRoot }) => {
  // Eight deliberately slow laps need headroom on Babu; keep every health sample.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 942, height: 746 });

  const todoListPath = path.join(boardRoot, '000-To-do-stock');
  const doingListPath = path.join(boardRoot, '001-Doing-stock');
  const doneListPath = path.join(boardRoot, '002-Done-stock');

  await Promise.all([
    fs.rm(path.join(doingListPath, '000-polish-copy-stock.md'), { force: true }),
    cardFrontmatter.writeCard(path.join(todoListPath, '001-test-weather-variations-stock.md'), {
      frontmatter: {
        title: 'Add a way to test all weather variations',
        createdAt: '2026-04-01T12:00:00.000Z',
      },
      body: '',
    }),
    cardFrontmatter.writeCard(path.join(doneListPath, '001-add-hard-mode-stock.md'), {
      frontmatter: {
        title: 'Add Hard Mode',
        createdAt: '2026-04-02T12:00:00.000Z',
      },
      body: 'Describe hard mode here.',
    }),
    cardFrontmatter.writeCard(path.join(doneListPath, '002-dark-mode-keyboard-stock.md'), {
      frontmatter: {
        title: 'Bug: Clicking on Dark Mode causes keyboard to show on mobile',
        createdAt: '2026-04-03T12:00:00.000Z',
      },
      body: 'When a user clicks on the Dark Mode...',
    }),
    cardFrontmatter.writeCard(path.join(doneListPath, '003-add-menu-stock.md'), {
      frontmatter: {
        title: 'Add Menu',
        createdAt: '2026-04-04T12:00:00.000Z',
      },
      body: '',
    }),
  ]);
  await seedBoardState(page, boardRoot);

  const firstList = page.locator('.list').first();
  const doingList = page.locator('.list').nth(1);
  const doneList = page.locator('.list').nth(2);
  const draggedCard = firstList.locator('.card').filter({ hasText: 'Add a way to test all weather variations' });

  await expect(firstList.locator('.card')).toHaveCount(2);
  await expect(doingList.locator('.card')).toHaveCount(0);
  await expect(doneList.locator('.card')).toHaveCount(4);
  // Let fixture reload/theme callbacks settle before sampling a continuous drag.
  await page.waitForTimeout(650);

  const cardBox = await draggedCard.boundingBox();
  const firstListBox = await firstList.boundingBox();
  const doingListBox = await doingList.boundingBox();
  const doneListBox = await doneList.boundingBox();
  const boardBox = await page.locator('#board').boundingBox();

  if (!cardBox || !firstListBox || !doingListBox || !doneListBox || !boardBox) {
    throw new Error('Unable to measure drag stress positions.');
  }

  const start = {
    x: cardBox.x + (cardBox.width / 2),
    y: cardBox.y + (cardBox.height / 2),
  };
  const waypoints = [
    {
      label: 'done-top-right-edge',
      x: Math.min(doneListBox.x + doneListBox.width + 34, boardBox.x + boardBox.width - 8),
      y: doneListBox.y + 95,
    },
    {
      label: 'done-card-stack',
      x: doneListBox.x + (doneListBox.width / 2),
      y: doneListBox.y + Math.min(doneListBox.height - 36, 330),
    },
    {
      label: 'done-right-edge-card-stack',
      x: Math.min(doneListBox.x + doneListBox.width + 28, boardBox.x + boardBox.width - 8),
      y: doneListBox.y + Math.min(doneListBox.height - 60, 300),
    },
    {
      label: 'blank-below-done',
      x: doneListBox.x + (doneListBox.width / 2),
      y: boardBox.y + boardBox.height - 64,
    },
    {
      label: 'blank-gap-between-doing-and-done',
      x: (doingListBox.x + doingListBox.width + doneListBox.x) / 2,
      y: boardBox.y + boardBox.height - 64,
    },
    {
      label: 'blank-below-doing',
      x: doingListBox.x + (doingListBox.width / 2),
      y: boardBox.y + boardBox.height - 64,
    },
    {
      label: 'blank-below-todo',
      x: firstListBox.x + (firstListBox.width / 2),
      y: boardBox.y + boardBox.height - 64,
    },
    {
      label: 'doing-empty-list',
      x: doingListBox.x + (doingListBox.width / 2),
      y: doingListBox.y + 132,
    },
    {
      label: 'done-top-again',
      x: Math.min(doneListBox.x + doneListBox.width + 24, boardBox.x + boardBox.width - 8),
      y: doneListBox.y + 92,
    },
  ];

  const allSamples = [];
  let currentPoint = start;

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 6, start.y + 6);
  await expect.poll(async () => {
    const state = await getBoardCardDragState(page, {
      x: start.x + 6,
      y: start.y + 6,
    });
    return {
      activeDrag: state.activeDrag,
      fallbackCount: state.fallbackCount,
    };
  }).toEqual({
    activeDrag: true,
    fallbackCount: 1,
  });

  for (let lap = 0; lap < 8; lap += 1) {
    for (const waypoint of waypoints) {
      const nextPoint = {
        x: waypoint.x,
        y: waypoint.y,
      };
      const samples = await moveMouseSlowlyAndSampleDrag(page, currentPoint, nextPoint, {
        label: `${waypoint.label}-lap-${lap + 1}`,
        steps: 18,
        pauseMs: 12,
      });
      allSamples.push(...samples);
      currentPoint = nextPoint;

      const unhealthySample = samples.find((sample) => (
        !sample.activeDrag ||
        sample.fallbackCount !== 1 ||
        sample.ghostCount !== 1 ||
        sample.fallbackInCardListCount !== 0 ||
        (sample.pointerDistance !== null && sample.pointerDistance > 180)
      ));

      if (unhealthySample) {
        throw new Error(`Card drag became unhealthy: ${JSON.stringify(unhealthySample, null, 2)}`);
      }
    }
  }

  await page.mouse.up();
  await expect.poll(async () => {
    const state = await getBoardCardDragState(page);
    return {
      activeDrag: state.activeDrag,
      fallbackCount: state.fallbackCount,
      ghostCount: state.ghostCount,
      draggingCount: state.draggingCount,
    };
  }).toEqual({
    activeDrag: false,
    fallbackCount: 0,
    ghostCount: 0,
    draggingCount: 0,
  });

  const finalState = await getBoardCardDragState(page);
  for (const count of Object.values(finalState.cardsByPath)) {
    expect(count).toBe(1);
  }

  await expect.poll(async () => {
    const fileNamesByList = await Promise.all([
      fs.readdir(todoListPath),
      fs.readdir(doingListPath),
      fs.readdir(doneListPath),
    ]);
    return fileNamesByList.flat().filter((fileName) => fileName.endsWith('.md')).length;
  }).toBe(6);

  await expect.poll(async () => {
    const fileNamesByList = await Promise.all([
      fs.readdir(todoListPath),
      fs.readdir(doingListPath),
      fs.readdir(doneListPath),
    ]);
    return fileNamesByList.flat().filter((fileName) => fileName.endsWith('.tmp')).length;
  }).toBe(0);
});

test('drops cards into the lower area of an empty list column', async ({ page, boardRoot }) => {
  const emptyListPath = path.join(boardRoot, '001-Doing-stock');
  const emptyListCards = await fs.readdir(emptyListPath);
  await Promise.all(
    emptyListCards.map((fileName) => fs.rm(path.join(emptyListPath, fileName), { force: true }))
  );
  await seedBoardState(page, boardRoot);
  // Deleting the fixture card and reopening the board queue filesystem events.
  // Observe a quiet watch cycle before measuring renders caused by the drop;
  // a fixed startup delay can count a late setup refresh as a drop regression.
  let quietSince = 0;
  let lastToken;
  await expect.poll(async () => {
    const state = await page.evaluate(async () => ({
      token: Number(await window.board.getBoardWatchToken()),
      acknowledged: externalBoardWatchToken,
      busy: externalBoardSyncInFlight || externalBoardRenderInFlight
        || externalBoardRefreshPending || Boolean(externalBoardRenderTimeoutId),
    }));
    const settled = !state.busy && state.token === state.acknowledged;
    if (!settled || state.token !== lastToken) quietSince = Date.now();
    lastToken = state.token;
    return settled && Date.now() - quietSince >= 750;
  }, { timeout: 10_000, intervals: [100] }).toBe(true);
  await page.evaluate(() => {
    const originalRenderBoard = window.renderBoard;
    window.__postDropRenderCount = 0;
    window.__postDropRenderStacks = [];
    window.renderBoard = async (...args) => {
      window.__postDropRenderCount += 1;
      window.__postDropRenderStacks.push(new Error().stack);
      return originalRenderBoard(...args);
    };
  });

  const firstList = page.locator('.list').first();
  const emptyList = page.locator('.list').nth(1);
  const card = firstList.locator('.card').first();

  await expect(card.locator('h3')).toHaveText('Plan release notes');
  await expect(emptyList.locator('.card')).toHaveCount(0);

  const cardBox = await card.boundingBox();
  const emptyListBox = await emptyList.boundingBox();
  const boardBox = await page.locator('#board').boundingBox();

  if (!cardBox || !emptyListBox || !boardBox) {
    throw new Error('Unable to measure card/list positions.');
  }

  const start = {
    x: cardBox.x + (cardBox.width / 2),
    y: cardBox.y + (cardBox.height / 2),
  };
  const lowerEmptyListTarget = {
    x: emptyListBox.x + (emptyListBox.width / 2),
    y: boardBox.y + boardBox.height - 72,
  };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8);
  await expect.poll(async () => {
    return await page.evaluate(() => document.body.classList.contains('board-card-drag-active'));
  }).toBe(true);

  const dropTargetIncludesEmptyList = await page.evaluate(({ x, y }) => {
    return document.elementsFromPoint(x, y).some((element) => (
      element instanceof HTMLElement &&
      element.classList.contains('cards') &&
      String(element.dataset.path || '').includes('001-Doing-stock')
    ));
  }, lowerEmptyListTarget);

  expect(dropTargetIncludesEmptyList).toBe(false);

  const tallestListHeightDuringDrag = await page.evaluate(() => {
    return Math.max(
      0,
      ...Array.from(document.querySelectorAll('.list')).map((element) => (
        element instanceof HTMLElement ? element.getBoundingClientRect().height : 0
      ))
    );
  });
  expect(tallestListHeightDuringDrag).toBeLessThan(420);

  await page.mouse.move(lowerEmptyListTarget.x, lowerEmptyListTarget.y, { steps: 8 });
  await page.mouse.up();

  await expect.poll(async () => {
    return await page.evaluate(() => ({
      activeDrag: document.body.classList.contains('board-card-drag-active'),
      fallbackCount: document.querySelectorAll('.card-sortable--fallback').length,
      ghostCount: document.querySelectorAll('.card-sortable--ghost').length,
    }));
  }).toEqual({
    activeDrag: false,
    fallbackCount: 0,
    ghostCount: 0,
  });

  await expect(emptyList.locator('.card').filter({ hasText: 'Plan release notes' })).toBeVisible();
  await expect(firstList.locator('.card').filter({ hasText: 'Plan release notes' })).toHaveCount(0);

  await emptyList.locator('.list-actions-button').click();
  await expect(page.locator('#listActionsPopover').getByRole('button', { name: 'Archive cards in this list' })).toBeEnabled();
  await page.keyboard.press('Escape');

  await page.waitForTimeout(800);
  const postDropRenderCount = await page.evaluate(() => Number(window.__postDropRenderCount || 0));
  expect(postDropRenderCount, (await page.evaluate(() => window.__postDropRenderStacks)).join('\n')).toBe(0);
});

test('drops cards into the lower area of a short non-empty list column', async ({ page }) => {
  await page.waitForTimeout(650);
  const firstList = page.locator('.list').first();
  const doneList = page.locator('.list').nth(2);
  const card = firstList.locator('.card').first();

  await expect(card.locator('h3')).toHaveText('Plan release notes');
  await expect(doneList.locator('.card').filter({ hasText: 'Ship beta' })).toBeVisible();

  const cardBox = await card.boundingBox();
  const doneListBox = await doneList.boundingBox();
  const boardBox = await page.locator('#board').boundingBox();

  if (!cardBox || !doneListBox || !boardBox) {
    throw new Error('Unable to measure card/list positions.');
  }

  const start = {
    x: cardBox.x + (cardBox.width / 2),
    y: cardBox.y + (cardBox.height / 2),
  };
  const lowerDoneListTarget = {
    x: doneListBox.x + (doneListBox.width / 2),
    y: boardBox.y + boardBox.height - 72,
  };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8);

  const dropTargetIncludesDoneList = await page.evaluate(({ x, y }) => {
    return document.elementsFromPoint(x, y).some((element) => (
      element instanceof HTMLElement &&
      element.classList.contains('cards') &&
      String(element.dataset.path || '').includes('002-Done-stock')
    ));
  }, lowerDoneListTarget);

  expect(dropTargetIncludesDoneList).toBe(false);

  await page.mouse.move(lowerDoneListTarget.x, lowerDoneListTarget.y, { steps: 8 });
  await page.mouse.up();

  await expect.poll(async () => {
    return await page.evaluate(() => ({
      activeDrag: document.body.classList.contains('board-card-drag-active'),
      fallbackCount: document.querySelectorAll('.card-sortable--fallback').length,
      ghostCount: document.querySelectorAll('.card-sortable--ghost').length,
    }));
  }).toEqual({
    activeDrag: false,
    fallbackCount: 0,
    ghostCount: 0,
  });

  await expect(doneList.locator('.card').filter({ hasText: 'Plan release notes' })).toBeVisible();
  await expect(doneList.locator('.card')).toHaveCount(2);
  await expect(firstList.locator('.card').filter({ hasText: 'Plan release notes' })).toHaveCount(0);
});

test('opens the list actions popover and routes Add new card through the existing modal', async ({ page }) => {
  await page.locator('.list-actions-button').first().click();

  await expect(page.locator('#listActionsPopover')).toBeVisible();
  await expect(page.locator('#listActionsPopover')).toContainText('Add new card');
  await expect(page.locator('#listActionsPopover')).toContainText('Add new list');
  await expect(page.locator('#listActionsPopover')).toContainText('Order cards by due date');
  await expect(page.locator('#listActionsPopover')).toContainText('Archive cards in this list');
  await expect(page.locator('#listActionsPopover')).toContainText('Archive this list');

  await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new card' }).click();

  await expect(page.locator('#listActionsPopover')).toBeHidden();
  await expect(page.locator('#modalAddCard')).toBeVisible();
  await expect(page.locator('#hiddenListPath')).toHaveValue(/000-To-do-stock\/$/);
  await expect(page.locator('#modalAddCard .new-card-modal-helper')).toContainText('Shift');

  const gap = await getVerticalGap(page.locator('#userInput'), page.locator('#btnAddCard'));
  expect(gap).toBeGreaterThanOrEqual(6);
});

test('creates and opens a list-specific new card with Shift+Enter', async ({ page }) => {
  await page.locator('.list-actions-button').first().click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new card' }).click();

  await page.locator('#userInput').fill('Draft launch checklist');
  await page.keyboard.press('Shift+Enter');

  await expect(page.locator('#modalAddCard')).toBeHidden();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorTitle')).toHaveText('Draft launch checklist');
  await expect(page.locator('#cardEditorOverType .overtype-input')).toBeFocused();
  await expect(page.locator('.list').first().locator('.card').filter({ hasText: 'Draft launch checklist' })).toBeVisible();
});

test('switches to table view and moves a card through the list column', async ({ page, boardRoot }) => {
  await page.locator('#boardSearchInput').focus();
  await page.keyboard.press(getCurrentBoardPlannerShortcut('1'));
  await expect(page.locator('main#board')).toHaveClass(/board-view-table/);
  await expect(page.locator('.board-table-row')).toHaveCount(3);

  await page.keyboard.press(getShortcut('1'));
  await expect(page.locator('main#board')).not.toHaveClass(/board-view-table/);
  await expect(page.locator('.list')).toHaveCount(3);

  await page.locator('#workspaceViewTable').click();

  await expect(page.locator('main#board')).toHaveClass(/board-view-table/);
  await expect(page.locator('#workspaceViewTable')).toHaveClass(/is-active/);
  await expect(page.locator('.board-table-row')).toHaveCount(3);
  await expect(page.locator('.board-table-heading-updated')).toHaveText('Updated');
  await expect(page.locator('.board-table-heading-created')).toHaveText('Created');
  await expect(page.locator('.board-table-sort-select')).toHaveValue('board');
  await page.locator('.board-table-sort-select').selectOption({ label: 'Created, oldest first' });
  await expect(page.locator('.board-table-row').first()).toContainText('Ship beta');
  await page.locator('.board-table-sort-select').selectOption({ label: 'Updated, oldest first' });
  await expect(page.locator('.board-table-row').first()).toContainText('Plan release notes');

  const planRow = page.locator('.board-table-row').filter({ hasText: 'Plan release notes' });
  await expect(planRow).toBeVisible();
  await planRow.locator('.board-table-list-select').selectOption({ label: 'Doing' });

  const movedPlanRow = page.locator('.board-table-row').filter({ hasText: 'Plan release notes' });
  await expect(movedPlanRow.locator('.board-table-list-select')).toHaveValue(/001-Doing-stock$/);

  await expect.poll(async () => {
    const toDoEntries = await fs.readdir(path.join(boardRoot, '000-To-do-stock'));
    const doingEntries = await fs.readdir(path.join(boardRoot, '001-Doing-stock'));
    return {
      inToDo: toDoEntries.some((entry) => entry.includes('plan-release')),
      inDoing: doingEntries.some((entry) => entry.includes('plan-release')),
    };
  }).toEqual({
    inToDo: false,
    inDoing: true,
  });

  await movedPlanRow.locator('.board-table-card-title-button').click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorTitle')).toHaveText('Plan release notes');
  await expect(page.locator('#cardEditorTimestampMetadata')).toContainText('Created');
  await expect(page.locator('#cardEditorTimestampMetadata')).toContainText('Updated');
  await expect(page.locator('#cardEditorTimestampMetadata time').first()).not.toContainText(/:\d{2}/);
  await expect(page.locator('#cardEditorTimestampMetadata time').first()).toHaveAttribute('title', /:\d{2}/);

  const editorBox = await page.locator('#cardEditorOverType').boundingBox();
  const timestampBox = await page.locator('#cardEditorTimestampMetadata').boundingBox();
  expect(editorBox).toBeTruthy();
  expect(timestampBox).toBeTruthy();
  expect(timestampBox.y).toBeGreaterThanOrEqual(editorBox.y + editorBox.height - 1);

  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();
});

test('bulk manages selected table cards', async ({ page, boardRoot }) => {
  await page.locator('#boardSearchInput').focus();
  await page.keyboard.press(getCurrentBoardPlannerShortcut('1'));
  await expect(page.locator('main#board')).toHaveClass(/board-view-table/);
  await expect(page.locator('.board-table-row')).toHaveCount(3);

  await page.locator('.board-table-filter-select').selectOption({ label: 'Completed lists' });
  await expect(page.locator('.board-table-row')).toHaveCount(1);
  await expect(page.locator('.board-table-row')).toContainText('Ship beta');
  await page.locator('.board-table-filter-select').selectOption({ label: 'All lists' });
  await expect(page.locator('.board-table-row')).toHaveCount(3);

  const rows = page.locator('.board-table-row');
  await rows.nth(0).locator('.board-table-select-checkbox').click();
  await rows.nth(2).locator('.board-table-select-checkbox').click({ modifiers: ['Shift'] });
  await expect(page.locator('.board-table-bulk-count')).toHaveText('3 selected');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'Labels' }).click();
  const labelsMenu = page.locator('.board-table-bulk-labels-menu');
  await expect(labelsMenu).toBeVisible();
  await labelsMenu.locator('.board-table-bulk-label-row').filter({ hasText: 'Content' }).locator('input').check();
  await labelsMenu.getByRole('button', { name: 'Add labels' }).click();
  await expect(page.locator('.board-table-bulk-toolbar')).toHaveCount(0);

  const planPath = await findFixtureCardPath(boardRoot, '000-To-do-stock', 'plan-release');
  const shipPath = await findFixtureCardPath(boardRoot, '002-Done-stock', 'ship-beta');
  await expect.poll(async () => {
    const planCard = await cardFrontmatter.readCard(planPath);
    const shipCard = await cardFrontmatter.readCard(shipPath);
    return {
      planLabels: planCard.frontmatter.labels || [],
      shipLabels: shipCard.frontmatter.labels || [],
    };
  }).toEqual({
    planLabels: ['launch', 'content'],
    shipLabels: ['content'],
  });

  await rows.nth(0).locator('.board-table-select-checkbox').click();
  await rows.nth(1).locator('.board-table-select-checkbox').click({ modifiers: ['Shift'] });
  await expect(page.locator('.board-table-bulk-count')).toHaveText('2 selected');
  await page.getByRole('button', { name: 'Dates' }).click();
  const datesMenu = page.locator('.board-table-bulk-dates-menu');
  await expectBulkDateRowControlsDoNotOverlap(datesMenu.locator('.board-table-bulk-date-row').nth(0));
  await expectBulkDateRowControlsDoNotOverlap(datesMenu.locator('.board-table-bulk-date-row').nth(1));
  const dueRow = datesMenu.locator('.board-table-bulk-date-row').filter({ hasText: 'Due' });
  await dueRow.locator('input').fill('2026-04-20');
  await expect(dueRow.locator('input')).toHaveValue('2026-04-20');
  // A queued filesystem refresh must not replace the draft date input.
  await page.evaluate(async () => {
    externalBoardRefreshPending = true;
    await runExternalBoardRefresh();
  });
  await expect(dueRow.locator('input')).toHaveValue('2026-04-20');
  await dueRow.getByRole('button', { name: 'Set' }).click();
  await expect.poll(async () => {
    const planCard = await cardFrontmatter.readCard(planPath);
    const polishPath = await findFixtureCardPath(boardRoot, '001-Doing-stock', 'polish-copy');
    const polishCard = await cardFrontmatter.readCard(polishPath);
    return [planCard.frontmatter.due || '', polishCard.frontmatter.due || ''];
  }).toEqual(['2026-04-20', '2026-04-20']);

  await rows.nth(0).locator('.board-table-select-checkbox').click();
  await rows.nth(1).locator('.board-table-select-checkbox').click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Dates' }).click();
  const clearDueRow = page.locator('.board-table-bulk-dates-menu .board-table-bulk-date-row').filter({ hasText: 'Due' });
  page.once('dialog', (dialog) => dialog.accept());
  await clearDueRow.getByRole('button', { name: 'Clear' }).click();
  await expect.poll(async () => {
    const planCard = await cardFrontmatter.readCard(planPath);
    const polishPath = await findFixtureCardPath(boardRoot, '001-Doing-stock', 'polish-copy');
    const polishCard = await cardFrontmatter.readCard(polishPath);
    return [planCard.frontmatter.due || '', polishCard.frontmatter.due || ''];
  }).toEqual(['', '']);

  await rows.nth(0).locator('.board-table-select-checkbox').click();
  await rows.nth(2).locator('.board-table-select-checkbox').click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Move' }).click();
  await page.locator('.board-table-bulk-move-menu').getByRole('button', { name: 'Doing' }).click();
  await expect.poll(async () => {
    const toDoEntries = await fs.readdir(path.join(boardRoot, '000-To-do-stock'));
    const doingEntries = await fs.readdir(path.join(boardRoot, '001-Doing-stock'));
    const doneEntries = await fs.readdir(path.join(boardRoot, '002-Done-stock'));
    return {
      toDo: toDoEntries.filter((entry) => entry.endsWith('.md')).length,
      doing: doingEntries.filter((entry) => entry.endsWith('.md')).length,
      done: doneEntries.filter((entry) => entry.endsWith('.md')).length,
    };
  }).toEqual({
    toDo: 0,
    doing: 3,
    done: 0,
  });

  await page.locator('.board-table-select-all-checkbox').click();
  await expect(page.locator('.board-table-bulk-count')).toHaveText('3 selected');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.locator('.board-table-row')).toHaveCount(0);
  await expect.poll(async () => {
    const archiveEntries = await fs.readdir(path.join(boardRoot, 'XXX-Archive'));
    return archiveEntries.filter((entry) => entry.endsWith('.md')).length;
  }).toBe(3);
});

test('updates task item due dates from Planner calendar drops', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const sourceIso = formatLocalIsoDate(getCurrentMonthDate(10));
  const targetIso = formatLocalIsoDate(getCurrentMonthDate(11));
  const taskText = 'Review task due calendar drag';

  await writeCardWithSingleTaskDue(cardPath, sourceIso, taskText);
  await seedBoardState(page, boardRoot);
  await openCurrentBoardPlannerView(page, '2', '.planner-calendar');

  const sourceCard = page
    .locator(`.planner-calendar .board-calendar-day-cards[data-date="${sourceIso}"] .planner-calendar-card`)
    .filter({ hasText: taskText });
  const targetDayCards = page.locator(`.planner-calendar .board-calendar-day-cards[data-date="${targetIso}"]`);

  await expect(sourceCard).toBeVisible();
  await expect(targetDayCards).toBeVisible();

  await expect(await getPlannerTemporalSortableEndTarget(sourceCard, targetIso)).toEqual(expect.objectContaining({
    toDate: targetIso,
    parentDate: sourceIso,
  }));
  await dropPlannerTemporalCardOnDate(sourceCard, targetIso);

  await expect.poll(async () => {
    const card = await cardFrontmatter.readCard(cardPath);
    return card.body;
  }).toContain(`- [ ] (due: ${targetIso}) ${taskText}`);

  const updatedCard = await cardFrontmatter.readCard(cardPath);
  expect(updatedCard.body).not.toContain(`- [ ] (due: ${sourceIso}) ${taskText}`);
  expect(updatedCard.frontmatter.due).toBeUndefined();
  await expect(targetDayCards.locator('.planner-calendar-card').filter({ hasText: taskText })).toBeVisible();
});

test('updates task item due dates from Planner This Week drops', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  const sourceIso = formatLocalIsoDate(getCurrentWeekDate(1));
  const targetIso = formatLocalIsoDate(getCurrentWeekDate(2));
  const taskText = 'Review task due week drag';

  await writeCardWithSingleTaskDue(cardPath, sourceIso, taskText);
  await seedBoardState(page, boardRoot);
  await openCurrentBoardPlannerView(page, '3', '.planner-this-week');

  const sourceCard = page
    .locator(`.planner-this-week .board-this-week-day-cards[data-date="${sourceIso}"] .planner-this-week-card`)
    .filter({ hasText: taskText });
  const targetDayCards = page.locator(`.planner-this-week .board-this-week-day-cards[data-date="${targetIso}"]`);

  await expect(sourceCard).toBeVisible();
  await expect(targetDayCards).toBeVisible();

  await expect(await getPlannerTemporalSortableEndTarget(sourceCard, targetIso)).toEqual(expect.objectContaining({
    toDate: targetIso,
    parentDate: sourceIso,
  }));
  await dropPlannerTemporalCardOnDate(sourceCard, targetIso);

  await expect.poll(async () => {
    const card = await cardFrontmatter.readCard(cardPath);
    return card.body;
  }).toContain(`- [ ] (due: ${targetIso}) ${taskText}`);

  const updatedCard = await cardFrontmatter.readCard(cardPath);
  expect(updatedCard.body).not.toContain(`- [ ] (due: ${sourceIso}) ${taskText}`);
  expect(updatedCard.frontmatter.due).toBeUndefined();
  await expect(targetDayCards.locator('.planner-this-week-card').filter({ hasText: taskText })).toBeVisible();
});

test('adds a new list to the right of the invoking list from the list actions popover', async ({ page, boardRoot }) => {
  await page.locator('.list-actions-button').first().click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new list' }).click();

  await expect(page.locator('#modalAddList')).toBeVisible();
  await page.locator('#userInputListName').fill('Review');
  await page.locator('#btnAddList').click();

  await expect(page.locator('.list')).toHaveCount(4);
  await expect(page.locator('.list .list-header span[contenteditable="true"]').nth(1)).toHaveText('Review');

  await expect.poll(async () => {
    const entries = await fs.readdir(boardRoot);
    return entries
      .filter((entry) => !entry.startsWith('XXX-Archive'))
      .sort((left, right) => left.localeCompare(right, undefined, {
        numeric: true,
        sensitivity: 'base',
        ignorePunctuation: true,
      }));
  }).toEqual(expect.arrayContaining([
    '000-To-do-stock',
    '002-Doing-stock',
    '003-Done-stock',
  ]));

  await expect.poll(async () => {
    const entries = await fs.readdir(boardRoot);
    return entries.find((entry) => /^001-Review-[A-Za-z0-9]{5}$/.test(entry)) || '';
  }).toMatch(/^001-Review-[A-Za-z0-9]{5}$/);
});

test('inserts and moves a list after a completed reorder left a recovery record', async ({ page, boardRoot }) => {
  const marker = '.signboard-list-order.json';
  const record = JSON.stringify({ version: 1, entries: [
    { original: '001-To-do-stock', temporary: '__sbtmp-1700000000000-abc123-001.tmp', final: '000-To-do-stock' },
    { original: '000-Doing-stock', temporary: '__sbtmp-1700000000000-abc123-000.tmp', final: '001-Doing-stock' },
    { original: '002-Done-stock', temporary: null, final: '002-Done-stock' },
  ] });
  const old = new Date(Date.now() - 60000);
  await fs.writeFile(path.join(boardRoot, marker), record, { flag: 'wx' });
  await fs.utimes(path.join(boardRoot, marker), old, old);
  const titles = page.locator('.list .list-header span[contenteditable="true"]');
  await page.locator('.list-actions-button').first().click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new list' }).click();
  await page.locator('#userInputListName').fill('Delegate');
  await page.locator('#btnAddList').click();
  await expect(titles).toHaveText(['To-do', 'Delegate', 'Doing', 'Done']);
  await page.locator('.list-actions-button').nth(1).click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Move list left' }).click();
  await expect(titles).toHaveText(['Delegate', 'To-do', 'Doing', 'Done']);
  const files = await fs.readdir(boardRoot);
  expect(files).not.toContain(marker);
  const backup = files.find((name) => name.startsWith('.signboard-list-order.recovered-'));
  expect(await fs.readFile(path.join(boardRoot, backup), 'utf8')).toBe(record);
  const card = await cardFrontmatter.readCard(path.join(boardRoot, '001-To-do-stock', '000-plan-release-stock.md'));
  expect(card.body).toBe('Outline the next release notes draft.');
});

test('creates lists with punctuation after a period using portable folder names', async ({ page, boardRoot }) => {
  await page.locator('.list-actions-button').first().click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new list' }).click();
  await page.locator('#userInputListName').fill('Release 1.7: QA');
  await page.locator('#btnAddList').click();
  await expect(page.locator('.list')).toHaveCount(4);
  await expect(page.locator('.list .list-header span[contenteditable="true"]').nth(1)).toHaveText('Release 1.7 QA');
  expect((await fs.readdir(boardRoot)).some((name) => /^001-Release 1\.7 QA-[A-Za-z0-9]{5}$/.test(name))).toBe(true);
});

test('renames a list when only letter case changes', async ({ page, boardRoot }) => {
  const title = page.locator('.list').first().getByRole('textbox', { name: 'List name' });
  await title.fill('TO-DO');
  await title.press('Enter');
  await expect.poll(() => fs.readdir(boardRoot)).toContain('000-TO-DO-stock');
  expect(await fs.readdir(boardRoot)).not.toContain('000-To-do-stock');
  const card = await cardFrontmatter.readCard(path.join(boardRoot, '000-TO-DO-stock', '000-plan-release-stock.md'));
  expect(card.body).toBe('Outline the next release notes draft.');
  expect(card.frontmatter.signboard_list).toBe('TO-DO');
  await expect(page.locator('.list').first().getByRole('textbox', { name: 'List name' })).toHaveText('TO-DO');
});

test('moves lists left and right through the list actions popover', async ({ page, boardRoot }) => {
  const titles = page.locator('.list .list-header span[contenteditable="true"]');
  await page.locator('.list-actions-button').nth(1).click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Move list right' }).click();
  await expect(titles).toHaveText(['To-do', 'Done', 'Doing']);
  await page.locator('.list-actions-button').nth(2).click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Move list left' }).click();
  await expect(titles).toHaveText(['To-do', 'Doing', 'Done']);
  expect((await fs.readdir(boardRoot)).some((name) => name.startsWith('__sbtmp-') || name === '.signboard-list-order.json')).toBe(false);
});

for (const operation of ['add', 'left', 'right']) {
  test(`recovers from a failed list rename during ${operation}`, async ({ page, boardRoot, electronApp }) => {
    const originals = ['000-To-do-stock', '001-Doing-stock', '002-Done-stock'];
    const cards = [];
    for (const list of originals) {
      for (const name of await fs.readdir(path.join(boardRoot, list))) {
        cards.push({ list, name, content: await fs.readFile(path.join(boardRoot, list, name), 'utf8') });
      }
    }
    await page.evaluate(() => {
      window.__listRenameAlerts = [];
      window.alert = (message) => window.__listRenameAlerts.push(message);
    });
    await electronApp.evaluate((_, action) => {
      const promises = process.getBuiltinModule('fs').promises;
      const basename = process.getBuiltinModule('path').basename;
      globalThis.__listRenameOriginal = promises.rename;
      promises.rename = async (from, to) => {
        const target = basename(to);
        const fail = action === 'add' ? /^001-Review-/.test(target)
          : target === (action === 'left' ? '000-Doing-stock' : '002-Doing-stock');
        if (basename(from).startsWith('__sbtmp-') && fail) {
          throw Object.assign(new Error('Injected list rename lock'), { code: 'EPERM' });
        }
        return globalThis.__listRenameOriginal(from, to);
      };
    }, operation);
    try {
      await page.locator('.list-actions-button').nth(operation === 'add' ? 0 : 1).click();
      if (operation === 'add') {
        await page.locator('#listActionsPopover').getByRole('button', { name: 'Add new list' }).click();
        await page.locator('#userInputListName').fill('Review');
        await page.locator('#btnAddList').click();
      } else {
        await page.locator('#listActionsPopover').getByRole('button', { name: `Move list ${operation}` }).click();
      }
      await expect.poll(() => page.evaluate(() => window.__listRenameAlerts.length)).toBe(1);
      await expect(page.locator('.list .list-header span[contenteditable="true"]')).toHaveText(
        operation === 'add' ? ['To-do', 'Doing', 'Done', 'Review'] : ['To-do', 'Doing', 'Done']);
      expect(await page.evaluate(() => window.__listRenameAlerts[0])).toContain('Injected list rename lock');
      for (const card of cards) expect(await fs.readFile(path.join(boardRoot, card.list, card.name), 'utf8')).toBe(card.content);
      expect((await fs.readdir(boardRoot)).some((name) => name.startsWith('__sbtmp-') || name === '.signboard-list-order.json')).toBe(false);
      if (operation === 'add') await expect(page.locator('#btnAddList')).toBeEnabled();
    } finally {
      await electronApp.evaluate(() => {
        process.getBuiltinModule('fs').promises.rename = globalThis.__listRenameOriginal;
        delete globalThis.__listRenameOriginal;
      });
    }
  });
}

test('orders cards in a list by due date as a one-time action', async ({ page, boardRoot }) => {
  const listPath = path.join(boardRoot, '000-To-do-stock');
  await cardFrontmatter.writeCard(path.join(listPath, '001-later-card-aaaaa.md'), {
    frontmatter: {
      title: 'Later dated card',
      due: '2026-05-10',
    },
    body: '',
  });
  await cardFrontmatter.writeCard(path.join(listPath, '002-task-due-bbbbb.md'), {
    frontmatter: {
      title: 'Earlier task-dated card',
    },
    body: '- [ ] (due: 2026-04-01) Finish the dated task',
  });
  await cardFrontmatter.writeCard(path.join(listPath, '003-undated-ccccc.md'), {
    frontmatter: {
      title: 'Second undated card',
    },
    body: '',
  });

  await page.evaluate(async () => {
    await renderBoard();
    window.__lastDueOrderConfirmMessage = '';
    window.confirm = (message) => {
      window.__lastDueOrderConfirmMessage = String(message || '');
      return true;
    };
  });

  const firstList = page.locator('.list').first();
  await expect(firstList.locator('.card')).toHaveCount(4);
  await firstList.locator('.list-actions-button').click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Order cards by due date' }).click();

  await expect.poll(async () => {
    return await page.evaluate(() => window.__lastDueOrderConfirmMessage);
  }).toBe('Order every card in "To-do" by due date?\n\nCards will be ordered from earliest to latest. Cards without due dates will be placed last. This can\'t be undone.');
  await expect(page.locator('#listActionsPopover')).toBeHidden();
  await expect(firstList.locator('.card h3')).toHaveText([
    'Earlier task-dated card',
    'Later dated card',
    'Plan release notes',
    'Second undated card',
  ]);

  await expect.poll(async () => {
    const cardFiles = (await fs.readdir(listPath))
      .filter((entry) => entry.endsWith('.md'))
      .sort();
    return await Promise.all(cardFiles.map(async (cardFile) => {
      const card = await cardFrontmatter.readCard(path.join(listPath, cardFile));
      return card.frontmatter.title;
    }));
  }).toEqual([
    'Earlier task-dated card',
    'Later dated card',
    'Plan release notes',
    'Second undated card',
  ]);
});

test('archives all cards in a list from the list actions popover', async ({ page, boardRoot }) => {
  await page.evaluate(() => {
    window.__lastArchiveConfirmMessage = '';
    window.confirm = (message) => {
      window.__lastArchiveConfirmMessage = String(message || '');
      return true;
    };
  });

  await page.locator('.list-actions-button').first().click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Archive cards in this list' }).click();

  await expect.poll(async () => {
    return await page.evaluate(() => window.__lastArchiveConfirmMessage);
  }).toContain('Archive all cards in "To-do"?');

  await expect(page.locator('#listActionsPopover')).toBeHidden();
  await expect(page.locator('.list').first().locator('.card')).toHaveCount(0);

  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '000-To-do-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).length;
  }).toBe(0);

  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, 'XXX-Archive', '000-plan-release-stock.md'));
  }).toBe(true);
});

test('archives a whole list from the list actions popover', async ({ page, boardRoot }) => {
  await page.locator('.list-actions-button').nth(1).click();
  await page.locator('#listActionsPopover').getByRole('button', { name: 'Archive this list' }).click();

  await expect(page.locator('#listActionsPopover')).toBeHidden();
  await expect(page.locator('.list')).toHaveCount(2);
  await expect(page.locator('.list').filter({ hasText: 'Doing' })).toHaveCount(0);

  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, '001-Doing-stock'));
  }).toBe(false);

  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, 'XXX-Archive', '001-Doing-stock'));
  }).toBe(true);

  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, 'XXX-Archive', '001-Doing-stock', '000-polish-copy-stock.md'));
  }).toBe(true);
});

test('opens the add-card-to-list modal from the keyboard shortcut with a styled dropdown', async ({ page }) => {
  await page.keyboard.press(getShortcut('N'));

  await expect(page.locator('#modalAddCardToList')).toBeVisible();
  await expect(page.locator('#userInputBoardPath')).toBeVisible();
  await expect(page.locator('#userInputListPath')).toBeVisible();
  await expect(page.locator('#userInputBoardPath option')).toHaveText(['Playwright Board']);
  await expect(page.locator('#modalAddCardToList .new-card-modal-helper')).toContainText('Shift');

  const selectStyle = await page.locator('#userInputBoardPath').evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      backgroundImage: style.backgroundImage,
      appearance: style.getPropertyValue('appearance') || style.getPropertyValue('-webkit-appearance'),
    };
  });

  expect(selectStyle.backgroundImage).toContain('data:image/svg+xml');
  expect(selectStyle.appearance).toBe('none');

  const boardToListGap = await getVerticalGap(page.locator('#userInputBoardPath'), page.locator('#userInputListPath'));
  const selectToInputGap = await getVerticalGap(page.locator('#userInputListPath'), page.locator('#userInputCardName'));
  const inputToButtonGap = await getVerticalGap(page.locator('#userInputCardName'), page.locator('#btnAddCardToList'));
  expect(boardToListGap).toBeGreaterThanOrEqual(8);
  expect(selectToInputGap).toBeGreaterThanOrEqual(8);
  expect(inputToButtonGap).toBeGreaterThanOrEqual(6);
});

test('quick add can target another open board', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board']);

  await page.keyboard.press(getShortcut('N'));
  await expect(page.locator('#modalAddCardToList')).toBeVisible();
  await expect(page.locator('#userInputBoardPath option')).toHaveText(['Playwright Board', 'Roadmap Board']);

  await page.locator('#userInputBoardPath').selectOption({ label: 'Roadmap Board' });
  await expect.poll(async () => page.locator('#userInputListPath').inputValue()).toContain('/Roadmap Board/000-To-do-stock/');

  await page.locator('#userInputCardName').fill('Capture roadmap note');
  await page.locator('#btnAddCardToList').click();

  await expect(page.locator('#modalAddCardToList')).toBeHidden();
  await expect(page.locator('#boardName')).toHaveText('Playwright Board');
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoots[1], '000-To-do-stock'));
    return entries.some((entry) => entry.includes('capture-roadmap-note'));
  }).toBe(true);

  await page.keyboard.press(getShortcut('N'));
  await page.locator('#userInputBoardPath').selectOption({ label: 'Roadmap Board' });
  await expect.poll(async () => page.locator('#userInputListPath').inputValue()).toContain('/Roadmap Board/000-To-do-stock/');

  await page.locator('#userInputCardName').fill('Open roadmap note');
  await page.keyboard.press('Shift+Enter');

  await expect(page.locator('#modalAddCardToList')).toBeHidden();
  await expect(page.locator('#boardName')).toHaveText('Roadmap Board');
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorTitle')).toHaveText('Open roadmap note');
  await expect(page.locator('#cardEditorOverType .overtype-input')).toBeFocused();
});

test('creates and opens a new card from the keyboard modal with Shift+Enter', async ({ page }) => {
  await page.keyboard.press(getShortcut('N'));
  await page.locator('#userInputCardName').fill('Write beta announcement');
  await page.keyboard.press('Shift+Enter');

  await expect(page.locator('#modalAddCardToList')).toBeHidden();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorTitle')).toHaveText('Write beta announcement');
  await expect(page.locator('#cardEditorOverType .overtype-input')).toBeFocused();
  await expect(page.locator('.list').first().locator('.card').filter({ hasText: 'Write beta announcement' })).toBeVisible();
});

test('opens the add-list modal from the keyboard shortcut', async ({ page }) => {
  await page.keyboard.press(getShortcut('Shift+N'));

  await expect(page.locator('#modalAddList')).toBeVisible();
  await expect(page.locator('#userInputListName')).toBeFocused();
});

test('opens the keyboard shortcuts helper from the keyboard shortcut', async ({ page }) => {
  await page.keyboard.press(getShortcut('/'));

  await expect(page.locator('#modalKeyboardShortcuts')).toBeVisible();
  await expect(page.locator('#modalKeyboardShortcuts')).toContainText('Keyboard Shortcuts');
  await expect(page.locator('#modalKeyboardShortcuts')).toContainText('Switch board');
  await expect(page.locator('#modalKeyboardShortcuts [data-shortcut-action="switchBoard"]')).toHaveText(
    usesMetaModifier ? '⌘ + K' : 'Ctrl + K',
  );

  await page.keyboard.press('Escape');
  await expect(page.locator('#modalKeyboardShortcuts')).toBeHidden();
});

test('opens the board switcher from the keyboard shortcut and focuses search', async ({ page }) => {
  await page.keyboard.press(getShortcut('K'));

  await expect(page.locator('#modalBoardSwitcher')).toBeVisible();
  await expect(page.locator('#boardSwitcherInput')).toBeFocused();
  await expect(page.locator('#boardSwitcherInput')).toHaveAttribute('placeholder', 'Switch to board');
  await expect(page.locator('#boardSwitcherResults')).toContainText('Playwright Board');
  await expect(page.locator('#boardSwitcherResults')).toContainText('Current');
});

test('filters the board switcher to currently open boards', async ({ electronApp, boardRoot }) => {
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board', 'Roadmap Archive', 'Ideas Board']);

  await page.keyboard.press(getShortcut('K'));
  await expect(page.locator('#boardSwitcherInput')).toBeFocused();
  await page.keyboard.type('road');

  await expect(page.locator('.board-switcher-option')).toHaveCount(2);
  await expect(page.locator('.board-switcher-option').nth(0)).toContainText('Roadmap Board');
  await expect(page.locator('.board-switcher-option').nth(1)).toContainText('Roadmap Archive');
  await expect(page.locator('.board-switcher-option-title')).toHaveText(['Roadmap Board', 'Roadmap Archive']);

  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.board-switcher-option.is-active')).toContainText('Roadmap Archive');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.board-switcher-option.is-active')).toContainText('Roadmap Board');

  await page.locator('#boardSwitcherInput').fill(path.basename(path.dirname(boardRoot)));
  await expect(page.locator('.board-switcher-option')).toHaveCount(0);
  await expect(page.locator('#boardSwitcherResults')).toContainText('No matching boards');
});

test('keeps more than six boards open and routes overflow through the switcher', async ({ electronApp, boardRoot }) => {
  const boardNames = [
    'Long Project Alpha',
    'Long Project Beta',
    'Long Project Gamma',
    'Long Project Delta',
    'Long Project Epsilon',
    'Long Project Zeta',
    'Long Project Eta',
  ];
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, boardNames);

  await page.setViewportSize({ width: 760, height: 720 });
  await expect(page.locator('#boardTabs .board-tab-more')).toBeVisible();
  await expect(page.locator('#boardTabs .board-tab-add')).toBeVisible();
  await expect(page.locator('#boardTabs .board-tab.is-active .board-tab-label')).toHaveText('Playwright Board');
  await expect.poll(async () => page.evaluate(() => {
    const searchInput = document.getElementById('boardSearchInput');
    const visibleTabs = [...document.querySelectorAll('#boardTabs .board-tab')]
      .filter((tab) => !tab.classList.contains('hidden') && !tab.classList.contains('is-overflow-hidden'));

    if (!searchInput || visibleTabs.length === 0) {
      return false;
    }

    const searchRect = searchInput.getBoundingClientRect();
    const tabRects = visibleTabs.map((tab) => tab.getBoundingClientRect());
    const maxTabRight = Math.max(...tabRects.map((rect) => rect.right));
    const minTabTop = Math.min(...tabRects.map((rect) => rect.top));
    const maxTabBottom = Math.max(...tabRects.map((rect) => rect.bottom));
    const tabsShareSearchRow = maxTabBottom > searchRect.top && searchRect.bottom > minTabTop;

    return tabsShareSearchRow && maxTabRight <= searchRect.left - 1;
  })).toBe(true);
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('openBoardPaths') || '[]').length)).toBe(8);

  await page.locator('#boardTabs .board-tab-more .board-tab-label').click();
  await expect(page.locator('#modalBoardSwitcher')).toBeVisible();
  await expect(page.locator('.board-switcher-option')).toHaveCount(8);
  await expect(page.locator('.board-switcher-option-title')).toContainText([
    'Playwright Board',
    ...boardNames,
  ]);

  await page
    .locator('.board-switcher-option')
    .filter({ hasText: 'Long Project Eta' })
    .locator('.board-switcher-close')
    .click();

  await expect(page.locator('.board-switcher-option')).toHaveCount(7);
  await expect(page.locator('#boardSwitcherResults')).not.toContainText('Long Project Eta');
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('openBoardPaths') || '[]').length)).toBe(7);
});

test('navigates and closes board tabs from the keyboard', async ({ electronApp, boardRoot }) => {
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board', 'Ideas Board']);
  const playwrightTab = page.locator('#boardTabs .board-tab-label').filter({ hasText: 'Playwright Board' });
  const roadmapTab = page.locator('#boardTabs .board-tab-label').filter({ hasText: 'Roadmap Board' });
  const ideasTab = page.locator('#boardTabs .board-tab-label').filter({ hasText: 'Ideas Board' });

  await playwrightTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(roadmapTab).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#boardName')).toHaveText('Roadmap Board');
  await expect(page.locator('#boardTabs .board-tab.is-active .board-tab-label')).toHaveText('Roadmap Board');

  await page.keyboard.press('ArrowRight');
  await expect(ideasTab).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(page.locator('#boardTabs')).not.toContainText('Ideas Board');
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('openBoardPaths') || '[]').length)).toBe(2);
});

test('refreshes current Planner dates after a local day rollover without moving browsed dates', async ({ page }) => {
  await openCurrentBoardPlannerView(page, '3', '.planner-this-week');

  const trackedResult = await page.evaluate(async () => {
    const currentDay = new Date();
    currentDay.setHours(12, 0, 0, 0);
    const previouslyObservedDay = new Date(
      currentDay.getFullYear(),
      currentDay.getMonth(),
      currentDay.getDate() - 7,
      12,
      0,
      0,
      0,
    );

    localDayLastObservedIso = formatIsoLocalDate(previouslyObservedDay);
    setPlannerWeekCursorDate(previouslyObservedDay);
    const changed = await runLocalDayRolloverCheck(currentDay);
    return {
      changed,
      currentWeek: formatIsoLocalDate(createWeekCursorDate(currentDay)),
      renderedWeek: formatIsoLocalDate(getPlannerWeekCursorDate()),
    };
  });

  expect(trackedResult.changed).toBe(true);
  expect(trackedResult.renderedWeek).toBe(trackedResult.currentWeek);
  await expect(page.locator('.planner-this-week .board-this-week-day.is-today')).toHaveCount(1);

  const pinnedResult = await page.evaluate(async () => {
    const currentDay = new Date();
    currentDay.setHours(12, 0, 0, 0);
    const previouslyObservedDay = new Date(
      currentDay.getFullYear(),
      currentDay.getMonth(),
      currentDay.getDate() - 1,
      12,
      0,
      0,
      0,
    );
    const pinnedDay = new Date(
      currentDay.getFullYear(),
      currentDay.getMonth(),
      currentDay.getDate() - 21,
      12,
      0,
      0,
      0,
    );

    localDayLastObservedIso = formatIsoLocalDate(previouslyObservedDay);
    setPlannerWeekCursorDate(pinnedDay);
    const expectedPinnedWeek = formatIsoLocalDate(getPlannerWeekCursorDate());
    await runLocalDayRolloverCheck(currentDay);
    return {
      expectedPinnedWeek,
      renderedWeek: formatIsoLocalDate(getPlannerWeekCursorDate()),
    };
  });

  expect(pinnedResult.renderedWeek).toBe(pinnedResult.expectedPinnedWeek);
});

test('keeps Planner filters reachable in a compact window with many labels', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await page.evaluate(async () => {
    await window.board.updateBoardSettings(window.boardRoot, {
      labels: Array.from({ length: 24 }, (_, index) => ({ id: `qa-${index}`, name: `QA Label ${index}`, colorLight: '#fb923c', colorDark: '#f97316' })),
    });
    await renderBoard();
  });
  await page.keyboard.press(getCurrentBoardPlannerShortcut('2'));
  await page.locator('#plannerFilterButton').click();
  const popover = page.locator('#plannerFilterPopover');
  await expect(popover).toBeVisible();
  const bounds = await popover.boundingBox();
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(640);
  await page.setViewportSize({ width: 960, height: 520 });
  await expect.poll(async () => { const rect = await popover.boundingBox(); return rect.y + rect.height; }).toBeLessThanOrEqual(520);
  await popover.getByText('QA Label 23', { exact: true }).click();
  await expect(popover.getByRole('checkbox', { name: 'QA Label 23' })).toBeChecked();
  await popover.getByRole('button', { name: 'Clear filters' }).click();
  await expect(popover.getByRole('checkbox', { name: 'QA Label 23' })).not.toBeChecked();
});

test('opens Planner across currently open boards', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board']);
  const todayIso = formatLocalIsoDate();
  const targetPlannerDate = new Date();
  targetPlannerDate.setDate(targetPlannerDate.getDate() + (targetPlannerDate.getDay() === 0 ? -1 : 1));
  const targetPlannerIso = formatLocalIsoDate(targetPlannerDate);

  await page.evaluate(async (boardRoot) => {
    await window.board.updateBoardSettings(boardRoot, { colorScheme: 'harvest' });
  }, normalizeBoardRoot(boardRoots[1]));

  await Promise.all([
    cardFrontmatter.updateFrontmatter(path.join(boardRoots[0], '000-To-do-stock', '000-plan-release-stock.md'), {
      due: todayIso,
    }),
    cardFrontmatter.updateFrontmatter(path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md'), {
      due: todayIso,
    }),
    cardFrontmatter.updateFrontmatter(path.join(boardRoots[0], '002-Done-stock', '000-ship-beta-stock.md'), {
      due: todayIso,
    }),
  ]);

  await page.keyboard.press(getShortcut('Shift+P'));

  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('2 boards');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Plan release notes' })).toContainText('Playwright Board');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' })).toContainText('Roadmap Board');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Ship beta' })).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const bodyFont = getComputedStyle(document.body).fontFamily;
    return [
      '.planner-view-tab',
      '.planner-scope-option',
      '#plannerScopeLabel',
      '#plannerFilterButton',
    ].every((selector) => {
      const element = document.querySelector(selector);
      return element && getComputedStyle(element).fontFamily === bodyFont;
    });
  })).toBe(true);

  const roadmapSourcePill = page
    .locator('.planner-calendar-card')
    .filter({ hasText: 'Polish homepage copy' })
    .locator('.board-temporal-card-source');
  await expect(roadmapSourcePill).toHaveAttribute('data-board-color-scheme', 'harvest');

  const sourcePillTheme = await roadmapSourcePill.evaluate((element) => ({
    background: element.style.getPropertyValue('--board-source-pill-bg').trim(),
    border: element.style.getPropertyValue('--board-source-pill-border').trim(),
    text: element.style.getPropertyValue('--board-source-pill-text').trim(),
    darkBackground: element.style.getPropertyValue('--board-source-pill-bg-dark').trim(),
  }));
  const expectedSourcePillTheme = await page.evaluate(() => getBoardTemporalSourceTheme({ colorScheme: 'harvest' }));
  expect(sourcePillTheme.background).toBe(expectedSourcePillTheme.light.background);
  expect(sourcePillTheme.border).toBe(expectedSourcePillTheme.light.border);
  expect(sourcePillTheme.text).toBe(expectedSourcePillTheme.light.color);
  expect(sourcePillTheme.darkBackground).toBe(expectedSourcePillTheme.dark.background);

  const plannerSearchInput = page.locator('#plannerSearchInput');
  const plannerPolishCard = page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' });
  await plannerSearchInput.focus();
  await plannerSearchInput.fill('polish');
  await page.keyboard.press('Enter');
  await expect(plannerPolishCard).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(plannerSearchInput).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(plannerSearchInput).toHaveValue('');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Plan release notes' })).toBeVisible();

  await page.locator('#plannerFilterButton').click();
  await expect(page.locator('#plannerFilterPopover').getByRole('button', { name: 'All dated cards' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#plannerFilterPopover').getByRole('button', { name: 'Today' })).toBeFocused();
  await page.locator('#plannerFilterPopover').getByRole('button', { name: 'Show completed cards' }).click();
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Ship beta' })).toBeVisible();
  await page.locator('#plannerFilterPopover').getByRole('button', { name: 'Hide completed cards' }).click();
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Ship beta' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#plannerFilterPopover')).toBeHidden();

  await page.locator('.planner-scope-option[data-scope="current"]').click();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('Playwright Board');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Plan release notes' })).toBeVisible();
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' })).toHaveCount(0);

  await page.locator('#plannerFilterButton').click();
  await expect(page.locator('#plannerFilterPopover')).toBeVisible();
  await expect(page.locator('#plannerFilterPopover')).toContainText('Labels');
  await expect(page.locator('#plannerFilterPopover')).toContainText('Launch');
  await expect.poll(async () => {
    return page.evaluate(() => {
      const popover = document.getElementById('plannerFilterPopover');
      if (!popover) {
        return false;
      }
      const bounds = popover.getBoundingClientRect();
      const target = document.elementFromPoint(bounds.left + (bounds.width / 2), bounds.bottom - 12);
      return Boolean(target && popover.contains(target));
    });
  }).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#plannerFilterPopover')).toBeHidden();
  await expect(page.locator('#plannerOverlay')).toBeVisible();

  await page.locator('.planner-scope-option[data-scope="all"]').click();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('2 boards');

  await page.keyboard.press(getCurrentBoardPlannerShortcut('2'));
  await expect(page.locator('.planner-calendar')).toBeVisible();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('Playwright Board');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Plan release notes' })).toBeVisible();
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' })).toHaveCount(0);

  await page.keyboard.press(getShortcut('2'));
  await expect(page.locator('#plannerScopeLabel')).toHaveText('2 boards');
  await expect(page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' })).toBeVisible();

  await page.keyboard.press(getShortcut('4'));
  await expect(page.locator('.planner-day')).toBeVisible();
  await expect(page.locator('.planner-list-card').filter({ hasText: 'Plan release notes' })).toBeVisible();

  await page.keyboard.press(getShortcut('1'));
  await expect(page.locator('#plannerOverlay')).toBeHidden();

  await page.keyboard.press(getShortcut('5'));
  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator('.planner-agenda')).toBeVisible();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('2 boards');
  await expect(page.locator('.planner-list-card').filter({ hasText: 'Polish homepage copy' })).toBeVisible();

  await page.keyboard.press(getShortcut('1'));
  await expect(page.locator('#plannerOverlay')).toBeHidden();

  await page.keyboard.press(getCurrentBoardPlannerShortcut('4'));
  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator('.planner-day')).toBeVisible();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('Playwright Board');

  await page.keyboard.press(getShortcut('2'));
  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator('.planner-calendar')).toBeVisible();
  await expect(page.locator('#plannerScopeLabel')).toHaveText('2 boards');
  await page.keyboard.press(getShortcut('3'));
  await expect(page.locator('.planner-this-week')).toBeVisible();
  await expect(page.locator('.planner-this-week .board-this-week-day-header').first()).toHaveCSS('padding-left', '10px');

  const crossBoardCard = page.locator('.planner-this-week-card').filter({ hasText: 'Polish homepage copy' });
  const targetDayCards = page.locator(`.planner-this-week .board-this-week-day-cards[data-date="${targetPlannerIso}"]`);
  await expect(crossBoardCard).toBeVisible();
  await expect(targetDayCards).toBeVisible();

  await page.evaluate(async ({ cardPath, sourceDate, targetDate }) => {
    const item = document.createElement('button');
    item.dataset.path = cardPath;
    const from = document.createElement('div');
    from.dataset.date = sourceDate;
    const to = document.createElement('div');
    to.dataset.date = targetDate;
    await handlePlannerCardDrop({ item, from, to }, () => true);
  }, {
    cardPath: path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md'),
    sourceDate: todayIso,
    targetDate: targetPlannerIso,
  });

  await expect.poll(async () => {
    const card = await cardFrontmatter.readCard(path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md'));
    return card.frontmatter.due;
  }).toBe(targetPlannerIso);

  await page.locator('#workspaceViewKanban').click();
  await expect(page.locator('#plannerOverlay')).toBeHidden();
});

test('switches to the highlighted board from the switcher with arrows and Enter', async ({ electronApp, boardRoot }) => {
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board', 'Ideas Board']);

  await page.keyboard.press(getShortcut('K'));
  await expect(page.locator('.board-switcher-option')).toHaveCount(3);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  await expect(page.locator('#modalBoardSwitcher')).toBeHidden();
  await expect(page.locator('#boardName')).toHaveText('Ideas Board');
  await expect(page.locator('#boardTabs .board-tab.is-active .board-tab-label')).toHaveText('Ideas Board');
});

test('closes the board switcher with Escape without changing boards', async ({ electronApp, boardRoot }) => {
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board']);

  await page.keyboard.press(getShortcut('K'));
  await page.locator('#boardSwitcherInput').fill('road');
  await page.keyboard.press('Escape');

  await expect(page.locator('#modalBoardSwitcher')).toBeHidden();
  await expect(page.locator('#boardName')).toHaveText('Playwright Board');
});

test('switching boards from an open editor flushes the pending edit and closes the editor', async ({ electronApp, boardRoot }) => {
  const { page } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board']);
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');

  await openFirstCardInEditor(page);
  await setEditorBody(page, 'Pending switch save.');

  await page.keyboard.press(getShortcut('K'));
  await expect(page.locator('#modalBoardSwitcher')).toBeVisible();
  await page.locator('#boardSwitcherInput').fill('road');
  await page.keyboard.press('Enter');

  await expect(page.locator('#modalBoardSwitcher')).toBeHidden();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect(page.locator('#boardName')).toHaveText('Roadmap Board');
  await expect.poll(async () => {
    return await fs.readFile(cardPath, 'utf8');
  }).toContain('Pending switch save.');
});

test('opens the new-card modal from an active editor shortcut after closing the editor', async ({ page, boardRoot }) => {
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');

  await openFirstCardInEditor(page);
  await setEditorBody(page, 'Pending new-card shortcut save.');

  await page.keyboard.press(getShortcut('N'));

  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect(page.locator('#modalAddCardToList')).toBeVisible();
  await expect(page.locator('#userInputCardName')).toBeFocused();
  await expect.poll(async () => {
    return await fs.readFile(cardPath, 'utf8');
  }).toContain('Pending new-card shortcut save.');
});

test('opens settings from the renderer keyboard shortcut', async ({ page }) => {
  await page.keyboard.press(getShortcut('Comma'));

  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await expect(page.locator('#modalBoardSettings h2')).toHaveText('Settings');
  await expect(page.locator('#boardSettingsPanelApp')).toBeVisible();

  const switchLabelStyles = await page.locator('label[for="boardSettingsTooltipsToggle"]').evaluate((element) => {
    const styles = window.getComputedStyle(element);
    return {
      display: styles.display,
      marginBottom: styles.marginBottom,
      textTransform: styles.textTransform,
    };
  });
  expect(switchLabelStyles.display).toContain('flex');
  expect(switchLabelStyles.marginBottom).toBe('0px');
  expect(switchLabelStyles.textTransform).toBe('none');

  await page.locator('#boardSettingsNavNotifications').click();
  await expect(page.locator('#boardSettingsPanelNotifications')).toBeVisible();
  const notificationsDetails = page.locator('#boardSettingsNotificationsDetails');
  await expect(notificationsDetails).toBeHidden();
  await expect(notificationsDetails).toHaveAttribute('aria-hidden', 'true');

  await page.locator('label[for="boardSettingsNotificationsToggle"]').click();
  await expect(notificationsDetails).toBeVisible();
  await expect(notificationsDetails).toHaveAttribute('aria-hidden', 'false');

  await page.locator('label[for="boardSettingsNotificationsToggle"]').click();
  await expect(notificationsDetails).toBeHidden();
  await expect(notificationsDetails).toHaveAttribute('aria-hidden', 'true');
});

test('follows detected Omarchy colors and theme replacements until manually overridden', async ({ electronApp, page, omarchyThemeDir }) => {
  await page.keyboard.press(getShortcut('Comma'));
  await expect(page.locator('#modalBoardSettings')).toBeVisible();

  await page.locator('#boardSettingsNavColors').click();

  const appearanceGroup = page.locator('#boardSettingsAppearanceGroup');
  const themeSource = page.locator('#boardSettingsThemeSource');
  await expect(appearanceGroup).toBeVisible();
  await expect(themeSource.locator('option[value="omarchy"]')).toContainText('Tokyo Night');
  await themeSource.selectOption('omarchy');

  await expect.poll(async () => page.evaluate(() => ({
    source: document.documentElement.dataset.appThemeSource || '',
    mode: document.documentElement.dataset.theme || '',
    background: document.documentElement.style.getPropertyValue('--sb-omarchy-bg').trim(),
  }))).toEqual({
    source: 'omarchy',
    mode: 'dark',
    background: '#1a1b26',
  });
  await expect.poll(async () => page.evaluate(async () => (
    await window.electronAPI.readAppSettings()
  ).appearance.themeSource)).toBe('omarchy');

  const currentDirectory = path.dirname(omarchyThemeDir);
  const nextThemeDirectory = path.join(currentDirectory, 'next-theme');
  const previousThemeDirectory = path.join(currentDirectory, 'previous-theme');
  await fs.mkdir(nextThemeDirectory, { recursive: true });
  await fs.writeFile(path.join(nextThemeDirectory, 'colors.toml'), [
    'mode = "light"',
    'accent = "#005faf"',
    'background = "#f6f6f6"',
    'lighter_background = "#ffffff"',
    'foreground = "#202020"',
    'muted = "#666666"',
    '',
  ].join('\n'), 'utf8');
  await fs.rename(omarchyThemeDir, previousThemeDirectory);
  await fs.rename(nextThemeDirectory, omarchyThemeDir);
  await fs.writeFile(path.join(currentDirectory, 'theme.name'), 'Paper\n', 'utf8');
  await removePathWithRetries(previousThemeDirectory, { recursive: true, force: true });

  await expect.poll(async () => page.evaluate(() => ({
    mode: document.documentElement.dataset.theme || '',
    background: document.documentElement.style.getPropertyValue('--sb-omarchy-bg').trim(),
  })), { timeout: 5000 }).toEqual({
    mode: '',
    background: '#f6f6f6',
  });
  await expect(themeSource.locator('option[value="omarchy"]')).toContainText('Paper');

  await page.locator('#boardSettingsClose').click();
  await electronApp.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu().items.find(item => item.label === 'View').submenu.items.find(item => item.label === 'Toggle Light/Dark Mode');
    if (item.accelerator !== 'CmdOrCtrl+Shift+D') throw new Error('Theme shortcut is missing');
    item.click();
  });
  await expect.poll(async () => page.evaluate(async () => ({
    source: document.documentElement.dataset.appThemeSource || '',
    savedSource: (await window.electronAPI.readAppSettings()).appearance.themeSource,
  }))).toEqual({
    source: '',
    savedSource: 'signboard',
  });
});

test('opens Planner Agenda from an active editor view shortcut after closing the editor', async ({ page }) => {
  await openFirstCardInEditor(page);

  await page.keyboard.press(getShortcut('5'));

  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect(page.locator('#plannerOverlay')).toBeVisible();
  await expect(page.locator('.planner-agenda')).toBeVisible();
});

test('cycles board color schemes without closing an active editor', async ({ page }) => {
  await openFirstCardInEditor(page);

  await page.keyboard.press(getColorCycleShortcut());

  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toBeVisible();
  await expect.poll(async () => {
    return await page.evaluate(() => document.documentElement.dataset.boardColorScheme || '');
  }).toBe('lavender');
  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.board.readBoardSettings(window.boardRoot);
      return settings.colorScheme;
    });
  }).toBe('lavender');
});

test('moves the active card to the top of the next list from the editor arrow', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);

  await page.locator('#cardEditorMoveListLink').click();

  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '001-Doing-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).sort();
  }).toEqual([
    '000-plan-release-stock.md',
    '001-polish-copy-stock.md',
  ]);
  await expect(page.locator('.list').nth(1).locator('.card').first()).toContainText('Plan release notes');
});

test('moves the active card to the top of the previous list from the keyboard shortcut', async ({ page, boardRoot }) => {
  await openCardInEditor(page, 1, 0);

  await page.keyboard.press(getShortcut('Shift+['));

  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '000-To-do-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).sort();
  }).toEqual([
    '000-polish-copy-stock.md',
    '001-plan-release-stock.md',
  ]);
  await expect(page.locator('.list').first().locator('.card').first()).toContainText('Polish homepage copy');
});

test('moves the active card to the top of the selected list from the editor dropdown', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);

  await page.locator('#cardEditorListSelect').selectOption({ label: 'Doing' });

  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '001-Doing-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).sort();
  }).toEqual([
    '000-plan-release-stock.md',
    '001-polish-copy-stock.md',
  ]);
  await expect(page.locator('.list').nth(1).locator('.card').first()).toContainText('Plan release notes');
});

test('keeps editor list controls and saved notes correct after repeated moves', async ({ page, boardRoot }) => {
  await openCardInEditor(page, 1, 0);
  const select = page.locator('#cardEditorListSelect');
  const cardPath = page.locator('#cardEditorCardPath');
  const doing = path.join(boardRoot, '001-Doing-stock', '000-polish-copy-stock.md');
  const done = path.join(boardRoot, '002-Done-stock', '000-polish-copy-stock.md');
  const before = await cardFrontmatter.readCard(doing);

  await expect(select).toHaveValue(`${normalizeBoardRoot(boardRoot)}001-Doing-stock`);
  await select.selectOption({ label: 'Done' });
  await expect(cardPath).toHaveValue(done);
  await expect(select).toHaveValue(`${normalizeBoardRoot(boardRoot)}002-Done-stock`);
  await expect(page.locator('#cardEditorMoveListLink')).toHaveAttribute('aria-label', 'Move to previous list');

  await page.locator('#cardEditorMoveListLink').click();
  await expect(cardPath).toHaveValue(doing);
  await expect(select).toHaveValue(`${normalizeBoardRoot(boardRoot)}001-Doing-stock`);
  await page.keyboard.press(getShortcut('Shift+]'));
  await expect(cardPath).toHaveValue(done);

  const body = `${before.body}\nSaved after moving twice on native paths.`;
  await setEditorBody(page, body);
  await page.locator('#cardEditorClose').click();
  await expect.poll(async () => (await cardFrontmatter.readCard(done)).body.trim()).toBe(body.trim());
  const after = await cardFrontmatter.readCard(done);
  expect(after.frontmatter.title).toBe(before.frontmatter.title);
  expect(after.frontmatter.labels).toEqual(before.frontmatter.labels);
  await expect(page.locator('.list').nth(2).locator('.card').first()).toContainText('Polish homepage copy');
});

test('rejects top-of-list card moves outside the active board', async ({ page, boardRoot }) => {
  const outsideBoardPath = path.dirname(boardRoot);

  const result = await page.evaluate(async (targetListPath) => {
    const cardPath = `${window.boardRoot}000-To-do-stock/000-plan-release-stock.md`;
    try {
      await window.board.moveCardToTop(cardPath, targetListPath);
      return { ok: true, message: '' };
    } catch (error) {
      return { ok: false, message: String(error && error.message ? error.message : error) };
    }
  }, outsideBoardPath);

  expect(result.ok).toBe(false);
  expect(result.message).toContain('UNAUTHORIZED_PATH');
});

test('keeps card move shortcuts inert at the outermost lists', async ({ page, boardRoot }) => {
  await openCardInEditor(page, 0, 0);
  const leftmostPath = await page.locator('#cardEditorCardPath').inputValue();

  await page.keyboard.press(getShortcut('Shift+['));

  await expect(page.locator('#cardEditorCardPath')).toHaveValue(leftmostPath);
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '000-To-do-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).sort();
  }).toEqual(['000-plan-release-stock.md']);

  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  await openCardInEditor(page, 2, 0);
  const rightmostPath = await page.locator('#cardEditorCardPath').inputValue();

  await page.keyboard.press(getShortcut('Shift+]'));

  await expect(page.locator('#cardEditorCardPath')).toHaveValue(rightmostPath);
  await expect.poll(async () => {
    const entries = await fs.readdir(path.join(boardRoot, '002-Done-stock'));
    return entries.filter((entry) => entry.endsWith('.md')).sort();
  }).toEqual(['000-ship-beta-stock.md']);
});

test('archives the active card from the hard-to-press shortcut', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);

  await page.keyboard.press(getArchiveCardShortcut());

  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, 'XXX-Archive', '000-plan-release-stock.md'));
  }).toBe(true);
  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md'));
  }).toBe(false);
});

test('opens the archive browser from the keyboard shortcut', async ({ page }) => {
  await page.keyboard.press(getShortcut('Shift+A'));

  await expect(page.locator('#modalArchiveBrowser')).toBeVisible();
  await expect(page.locator('#archiveBrowserSearchInput')).toBeFocused();
});

test('keeps Archive open when requested before the card archive finishes', async ({ page, electronApp }) => {
  await openFirstCardInEditor(page);
  await page.evaluate(() => {
    const original = archiveActiveEditorCard;
    archiveActiveEditorCard = async () => {
      try { return await original(); }
      finally { window.__archiveActionFinished = true; }
    };
  });
  await electronApp.evaluate(() => {
    const promises = process.getBuiltinModule('fs').promises;
    const original = promises.rename;
    globalThis.__archiveOriginalRename = original;
    promises.rename = async (from, to) => {
      const result = await original(from, to);
      if (!globalThis.__releaseArchiveRename && String(to).includes('XXX-Archive') && String(to).endsWith('.md')) {
        await new Promise((resolve) => { globalThis.__releaseArchiveRename = resolve; });
      }
      return result;
    };
  });
  try {
    await page.keyboard.press(getArchiveCardShortcut());
    await expect.poll(() => electronApp.evaluate(() => typeof globalThis.__releaseArchiveRename)).toBe('function');
    await page.keyboard.press(getShortcut('Shift+A'));
    // Let the shortcut handler reach its first modal-close await before IPC completes.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await electronApp.evaluate(() => globalThis.__releaseArchiveRename());
    await expect.poll(() => page.evaluate(() => window.__archiveActionFinished)).toBe(true);
    await expect(page.locator('#modalEditCard')).toBeHidden();
    await expect(page.locator('#modalArchiveBrowser')).toBeVisible();
    await page.locator('#archiveBrowserSearchInput').fill('release');
    await expect(page.locator('.archive-browser-row').filter({ hasText: 'Plan release notes' })).toBeVisible();
  } finally {
    await electronApp.evaluate(() => {
      globalThis.__releaseArchiveRename?.();
      process.getBuiltinModule('fs').promises.rename = globalThis.__archiveOriginalRename;
      delete globalThis.__archiveOriginalRename;
      delete globalThis.__releaseArchiveRename;
    });
  }
});

test('navigates archive browser results from search with the keyboard', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);
  await page.keyboard.press(getArchiveCardShortcut());
  await expect.poll(async () => {
    return await pathExists(path.join(boardRoot, 'XXX-Archive', '000-plan-release-stock.md'));
  }).toBe(true);

  await page.keyboard.press(getShortcut('Shift+A'));
  const searchInput = page.locator('#archiveBrowserSearchInput');
  const archiveRow = page.locator('.archive-browser-row').filter({ hasText: 'Plan release notes' });

  await expect(searchInput).toBeFocused();
  await searchInput.fill('release');
  await page.keyboard.press('Enter');
  await expect(archiveRow).toBeFocused();
  await expect(page.locator('#archiveBrowserDetail')).toContainText('Plan release notes');

  await page.keyboard.press('Escape');
  await expect(searchInput).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(searchInput).toHaveValue('');
});

test('keeps the editor scroll position when toggling a task checkbox control', async ({ page }) => {
  await openFirstCardInEditor(page);

  const taskLines = Array.from({ length: 40 }, (_, index) => `- [ ] Task ${index + 1}`).join('\n');
  await setEditorBody(page, taskLines);

  const textarea = page.locator('#cardEditorOverType .overtype-input');
  const visibleCheckboxes = page.locator('#cardEditorOverType .task-line-checkbox-control');
  await expect(visibleCheckboxes.first()).toBeVisible();

  const initialScrollTop = await textarea.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event('scroll', { bubbles: true }));
    return element.scrollTop;
  });

  expect(initialScrollTop).toBeGreaterThan(0);

  await expect(visibleCheckboxes.last()).toBeVisible();
  await visibleCheckboxes.last().click();
  await page.waitForTimeout(150);

  const finalScrollTop = await textarea.evaluate((element) => element.scrollTop);
  expect(finalScrollTop).toBeGreaterThan(initialScrollTop - 10);
});

test('shows Markdown emphasis in italics while editing card notes', async ({ page }) => {
  await openFirstCardInEditor(page);
  const editor = page.locator('#cardEditorOverType');
  await editor.locator('.overtype-input').fill('Normal *italic* and _also italic_');
  const preview = editor.locator('.overtype-preview');
  const emphasis = preview.locator('em');
  await expect(emphasis).toHaveCount(2);
  for (const span of await emphasis.all()) {
    await expect(span).toHaveCSS('font-style', 'italic');
    await expect(span).toHaveCSS('color', await preview.evaluate((node) => getComputedStyle(node).color));
    await expect(span.locator('.syntax-marker').first()).toHaveCSS('font-style', 'normal');
  }
});

test('displays literal angle brackets in inline code while typing and after reopening', async ({ page, boardRoot }) => {
  await openFirstCardInEditor(page);
  const input = page.locator('#cardEditorOverType .overtype-input');
  const preview = page.locator('#cardEditorOverType .overtype-preview');
  await input.fill('``');
  await input.evaluate((node) => node.setSelectionRange(1, 1));
  await page.keyboard.insertText('<');
  await expect(preview.locator('code')).toHaveText('`<`');
  await page.keyboard.insertText('?php echo "A & B"; ?>');
  const inline = '`<?php echo "A & B"; ?>`';
  await expect(input).toHaveValue(inline);
  await expect(preview.locator('code')).toHaveText(inline);

  const samples = [inline, '``<demo-tag> &lt; ` &amp;``', '`x < y && y > 0`'];
  const body = samples.join(' and ') + '\n```html\n<demo-tag> &lt;\n```';
  await input.fill(body);
  const checkPreview = async () => {
    await expect(preview.locator('code')).toHaveText([...samples, '<demo-tag> &lt;']);
    await expect(preview.locator('demo-tag')).toHaveCount(0);
  };
  await checkPreview();
  await page.locator('#cardEditorClose').click();
  const cardPath = path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md');
  await expect.poll(async () => (await cardFrontmatter.readCard(cardPath)).body.trimEnd()).toBe(body);
  await openFirstCardInEditor(page);
  await checkPreview();
});

test('keeps bold-at-start list items aligned with editor caret metrics', async ({ page }) => {
  await openFirstCardInEditor(page);

  const boldWord = 'AlignmentRegressionMarker';
  const body = [
    `- **${boldWord}** unordered list text`,
    `- [ ] **${boldWord}** task list text`,
    `1. **${boldWord}** ordered list text`,
  ].join('\n');
  await setEditorBody(page, body);

  const measurements = await page.evaluate(async ({ source, word }) => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));

    const textarea = document.querySelector('#cardEditorOverType .overtype-input');
    const wrapper = document.querySelector('#cardEditorOverType .overtype-wrapper');
    const preview = document.querySelector('#cardEditorOverType .overtype-preview');
    if (!(textarea instanceof HTMLTextAreaElement) || !(wrapper instanceof HTMLElement) || !(preview instanceof HTMLElement)) {
      throw new Error('Card editor OverType layers were not available.');
    }

    function setMirrorStyle(element, property, value) {
      element.style.setProperty(property, value, 'important');
    }

    function createTextareaMirror() {
      const style = window.getComputedStyle(textarea);
      const mirror = document.createElement('div');

      setMirrorStyle(mirror, 'position', 'absolute');
      setMirrorStyle(mirror, 'top', '0');
      setMirrorStyle(mirror, 'left', '0');
      setMirrorStyle(mirror, 'visibility', 'hidden');
      setMirrorStyle(mirror, 'pointer-events', 'none');
      setMirrorStyle(mirror, 'white-space', 'pre-wrap');
      setMirrorStyle(mirror, 'word-wrap', 'break-word');
      setMirrorStyle(mirror, 'overflow-wrap', 'break-word');
      setMirrorStyle(mirror, 'box-sizing', 'border-box');
      setMirrorStyle(mirror, 'width', `${Math.max(textarea.clientWidth, 1)}px`);
      setMirrorStyle(mirror, 'padding', style.padding);
      setMirrorStyle(mirror, 'margin', '0');
      setMirrorStyle(mirror, 'border', '0');
      setMirrorStyle(mirror, 'font', style.font);
      setMirrorStyle(mirror, 'font-feature-settings', style.fontFeatureSettings);
      setMirrorStyle(mirror, 'font-kerning', style.fontKerning);
      setMirrorStyle(mirror, 'font-stretch', style.fontStretch);
      setMirrorStyle(mirror, 'font-variant', style.fontVariant);
      setMirrorStyle(mirror, 'font-variant-ligatures', style.fontVariantLigatures);
      setMirrorStyle(mirror, 'line-height', style.lineHeight);
      setMirrorStyle(mirror, 'letter-spacing', style.letterSpacing);
      setMirrorStyle(mirror, 'text-rendering', style.textRendering);
      setMirrorStyle(mirror, 'text-indent', style.textIndent);
      setMirrorStyle(mirror, 'text-transform', style.textTransform);
      setMirrorStyle(mirror, 'text-align', style.textAlign);
      setMirrorStyle(mirror, 'direction', style.direction);
      setMirrorStyle(mirror, 'tab-size', style.tabSize);
      setMirrorStyle(mirror, 'word-spacing', style.wordSpacing);
      setMirrorStyle(mirror, '-webkit-text-size-adjust', '100%');

      wrapper.appendChild(mirror);
      return mirror;
    }

    function measureTextareaOffset(offset) {
      const text = String(textarea.value || '');
      const safeOffset = Math.max(0, Math.min(text.length, offset));
      const mirror = createTextareaMirror();

      try {
        mirror.appendChild(document.createTextNode(text.slice(0, safeOffset)));

        const marker = document.createElement('span');
        marker.textContent = '\u200b';
        marker.style.display = 'inline';
        marker.style.padding = '0';
        marker.style.margin = '0';
        marker.style.border = '0';
        marker.style.lineHeight = 'inherit';
        mirror.appendChild(marker);

        if (safeOffset < text.length) {
          mirror.appendChild(document.createTextNode(text.slice(safeOffset)));
        }

        const markerRect = marker.getBoundingClientRect();
        const wrapperRect = wrapper.getBoundingClientRect();
        return markerRect.left - wrapperRect.left;
      } finally {
        mirror.remove();
      }
    }

    function getWordTextNode(strong, expectedWord) {
      return Array.from(strong.childNodes).find((node) => (
        node.nodeType === Node.TEXT_NODE &&
        String(node.nodeValue || '').includes(expectedWord)
      ));
    }

    function measurePreviewTextNodeOffset(textNode, offset) {
      const range = document.createRange();
      const safeOffset = Math.max(0, Math.min(String(textNode.nodeValue || '').length, offset));

      try {
        range.setStart(textNode, 0);
        range.setEnd(textNode, safeOffset);
        const rects = Array.from(range.getClientRects()).filter((rect) => (
          rect && Number.isFinite(rect.right) && rect.width >= 0 && rect.height > 0
        ));
        const rect = rects[rects.length - 1];
        if (!rect) {
          throw new Error('Unable to measure preview text range.');
        }

        const wrapperRect = wrapper.getBoundingClientRect();
        return rect.right - wrapperRect.left;
      } finally {
        if (typeof range.detach === 'function') {
          range.detach();
        }
      }
    }

    const lines = source.split('\n');
    const lineStarts = [];
    let cursor = 0;
    for (const line of lines) {
      lineStarts.push(cursor);
      cursor += line.length + 1;
    }

    const strongElements = Array.from(preview.querySelectorAll('li strong'));
    const compareOffsetWithinWord = word.length - 3;

    return strongElements.map((strong, index) => {
      const textNode = getWordTextNode(strong, word);
      if (!textNode) {
        throw new Error(`Unable to find bold word text node for list item ${index}.`);
      }

      const line = lines[index];
      const wordStart = line.indexOf(word);
      if (wordStart < 0) {
        throw new Error(`Unable to find bold word in source line ${index}.`);
      }

      const rawOffset = lineStarts[index] + wordStart + compareOffsetWithinWord;
      const previewLeft = measurePreviewTextNodeOffset(textNode, compareOffsetWithinWord);
      const textareaLeft = measureTextareaOffset(rawOffset);

      return {
        index,
        previewLeft,
        textareaLeft,
        delta: Math.abs(previewLeft - textareaLeft),
      };
    });
  }, { source: body, word: boldWord });

  expect(measurements).toHaveLength(3);
  for (const measurement of measurements) {
    expect(measurement.delta, JSON.stringify(measurement)).toBeLessThan(1.5);
  }
});

test('closes the task due date picker when clearing a task due date', async ({ page }) => {
  await openFirstCardInEditor(page);

  await setEditorBody(page, '- [ ] (due: 2026-04-20) Follow up with beta testers');
  await expect(page.locator('#cardEditorOverType .task-line-date-control.has-due')).toHaveCount(1);

  await page.locator('#cardEditorOverType .task-line-date-control.has-due').click();
  await expect(page.locator('.card-date-popover')).toBeVisible();
  await page.locator('.card-date-popover-row[data-field="due"] .card-date-popover-field').click();
  const datepickerPopup = page.locator('.sb-themed-fdatepicker');
  await expect(datepickerPopup).toBeVisible();

  await datepickerPopup.getByRole('button', { name: 'Clear' }).click();

  await expect(datepickerPopup).toBeHidden();
  await expect(page.locator('#cardEditorOverType .task-line-date-control.has-due')).toHaveCount(0);
  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue(/^- \[ \] Follow up with beta testers$/);

  await page.locator('#cardEditorOverType .task-line-date-control').click();
  await expect(page.locator('.card-date-popover')).toBeVisible();
  await page.locator('.card-date-popover-row[data-field="due"] .card-date-popover-field').click();
  await expect(datepickerPopup).toBeVisible();
});

test('keeps the task date popover anchored after choosing a task start date', async ({ page }) => {
  await openFirstCardInEditor(page);

  await setEditorBody(page, '- [ ] This task needs a start date');
  const dateButton = page.locator('#cardEditorOverType .task-line-date-control').first();
  await expect(dateButton).toBeVisible();

  await dateButton.click();
  const datePopover = page.locator('.card-date-popover');
  await expect(datePopover).toBeVisible();
  const initialPopoverBox = await datePopover.boundingBox();
  expect(initialPopoverBox).toBeTruthy();

  await page.locator('.card-date-popover-row[data-field="start"] .card-date-popover-field').click();
  const datepickerPopup = page.locator('.sb-themed-fdatepicker');
  await expect(datepickerPopup).toBeVisible();
  await datepickerPopup.getByRole('button', { name: 'Today' }).click();

  await expect(datepickerPopup).toBeHidden();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue(/\(start: \d{4}-\d{2}-\d{2}\)/);
  await expect(datePopover).toBeVisible();
  await page.waitForTimeout(100);

  const finalPopoverBox = await datePopover.boundingBox();
  expect(finalPopoverBox).toBeTruthy();
  expect(Math.abs(finalPopoverBox.x - initialPopoverBox.x)).toBeLessThan(12);
  expect(Math.abs(finalPopoverBox.y - initialPopoverBox.y)).toBeLessThan(12);
});

test('opens raw card body URLs without rewriting the body', async ({ page }) => {
  await openFirstCardInEditor(page);

  const body = [
    '- June 10, 11:02 - Adding the nerdpress-team.md to the repo',
    '',
    'Repo URL: https://example.com/docs?item=1.',
    'Then keep editing.',
  ].join('\n');
  await setEditorBody(page, body);

  const textarea = page.locator('#cardEditorOverType .overtype-input');
  const urlText = page
    .locator('#cardEditorOverType .card-editor-body-url-text')
    .filter({ hasText: 'https://example.com/docs?item=1' })
    .first();
  await expect(urlText).toBeVisible();
  await expect(urlText).toHaveAttribute('data-url', 'https://example.com/docs?item=1');

  const urlBox = await urlText.boundingBox();
  if (!urlBox) {
    throw new Error('Unable to measure raw URL text in the card editor.');
  }

  await page.mouse.click(urlBox.x + (urlBox.width / 2), urlBox.y + (urlBox.height / 2));
  const openUrlButton = page.locator('#cardEditorOverType .card-editor-body-url-open');
  await expect(openUrlButton).toBeVisible();
  await expect(openUrlButton).toHaveAttribute('data-url', 'https://example.com/docs?item=1');
  const openUrlButtonBox = await openUrlButton.boundingBox();
  if (!openUrlButtonBox) {
    throw new Error('Unable to measure raw URL open button in the card editor.');
  }
  expect(openUrlButtonBox.x).toBeGreaterThan(urlBox.x + urlBox.width - 2);
  expect(openUrlButtonBox.y).toBeGreaterThan(urlBox.y - 10);

  await page.evaluate(() => {
    const statusRegion = document.getElementById('signboardStatusRegion');
    if (statusRegion) {
      statusRegion.textContent = '';
    }
  });
  const linkOpenModifier = usesMetaModifier ? 'Meta' : 'Control';
  try {
    await page.keyboard.down(linkOpenModifier);
    await page.mouse.click(urlBox.x + (urlBox.width / 2), urlBox.y + (urlBox.height / 2));
  } finally {
    await page.keyboard.up(linkOpenModifier);
  }
  await expect(page.locator('#signboardStatusRegion')).toHaveText('Opened example.com in your browser.');
  await expect(textarea).toHaveValue(body);

  await page.evaluate(() => {
    const statusRegion = document.getElementById('signboardStatusRegion');
    if (statusRegion) {
      statusRegion.textContent = '';
    }
  });
  await openUrlButton.click();
  await expect(page.locator('#signboardStatusRegion')).toHaveText('Opened example.com in your browser.');
  await expect(textarea).toHaveValue(body);
});

test('persists the app tooltip toggle and suppresses tooltips when disabled', async ({ page }) => {
  const supportButton = page.locator('#openCommercialLicenseModal');
  const tooltip = page.locator('#sbTooltip');

  await openBoardMenu(page);
  await supportButton.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText(/Sponsor Signboard/i);

  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();

  const tooltipsToggle = page.locator('#boardSettingsTooltipsToggle');
  await expect(tooltipsToggle).toBeChecked();
  await page.locator('label[for="boardSettingsTooltipsToggle"]').click();
  await expect(tooltipsToggle).not.toBeChecked();
  await page.locator('#boardSettingsClose').click();
  await expect(page.locator('#modalBoardSettings')).toBeHidden();

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.electronAPI.readAppSettings();
      return settings.tooltipsEnabled;
    });
  }).toBe(false);

  await openBoardMenu(page);
  await supportButton.hover();
  await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
  await expect(tooltip).not.toHaveClass(/is-visible/);

  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.electronAPI.readAppSettings();
      return settings.tooltipsEnabled;
    });
  }).toBe(false);
});

test('persists the global quick add shortcut setting', async ({ page }) => {
  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  // Finish the initial appearance migration save before editing another field;
  // its response redraws these controls and can otherwise race fill()/blur().
  await page.evaluate(() => flushAppSettingsSave());

  const shortcutInput = page.locator('#boardSettingsQuickAddShortcut');
  const shortcutStatus = page.locator('#boardSettingsQuickAddShortcutStatus');

  await expect(shortcutInput).toHaveValue('');
  await expect(shortcutStatus).toContainText('Disabled');

  await shortcutInput.fill(' CommandOrControl + Shift + Space ');
  await shortcutInput.blur();

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.electronAPI.readAppSettings();
      return settings.quickAdd.globalShortcut;
    });
  }).toBe('CommandOrControl+Shift+Space');
  await expect(shortcutInput).toHaveValue('CommandOrControl+Shift+Space');
});

test('persists AI assistance settings and shows the card editor Smart Card Actions menu', async ({ page }) => {
  const fakeOllama = await startFakeOllamaServer([
    {
      name: 'llama3.2:latest',
      model: 'llama3.2:latest',
      details: { parameter_size: '3.2B' },
    },
    {
      name: 'qwen2.5:7b',
      model: 'qwen2.5:7b',
      details: { parameter_size: '7.6B' },
    },
  ]);

  try {
    await page.evaluate(async (ollamaUrl) => {
      const current = await window.electronAPI.readAppSettings();
      await window.electronAPI.updateAppSettings({
        ai: {
          ...current.ai,
          enabled: false,
          ollama: {
            ...current.ai.ollama,
            url: ollamaUrl,
            model: 'llama3.2',
          },
        },
      });
      if (typeof loadAppSettings === 'function') {
        await loadAppSettings();
      }
    }, fakeOllama.url);

    await openBoardMenu(page);
    await page.locator('#openBoardSettings').click();
    await expect(page.locator('#modalBoardSettings')).toBeVisible();
    await page.locator('#boardSettingsNavSmartActions').click();
    await expect(page.locator('#boardSettingsPanelSmartActions')).toBeVisible();

    const aiToggle = page.locator('#boardSettingsAiToggle');
    const aiDetails = page.locator('#boardSettingsAiDetails');
    const aiUrlInput = page.locator('#boardSettingsAiOllamaUrl');
    const aiModelSelect = page.locator('#boardSettingsAiOllamaModel');
    const aiRefreshButton = page.locator('#btnRefreshAiOllamaModels');
    const aiStatus = page.locator('#boardSettingsAiOllamaStatus');

    await expect(aiToggle).not.toBeChecked();
    await expect(aiDetails).toBeHidden();
    await expect(aiDetails).toHaveAttribute('aria-hidden', 'true');

    await page.locator('label[for="boardSettingsAiToggle"]').click();
    await expect(aiToggle).toBeChecked();
    await expect(aiDetails).toBeVisible();
    await expect(aiDetails).toHaveAttribute('aria-hidden', 'false');
    await expect(aiUrlInput).toHaveValue(fakeOllama.url);
    await expect(aiStatus).toContainText(/Connected/);
    await expect(aiModelSelect).toContainText('qwen2.5:7b');
    await expect(aiModelSelect).toContainText('llama3.2:latest');
    await expect(page.locator('#boardSettingsAiTaskCount')).toHaveCount(0);

    await aiModelSelect.selectOption('qwen2.5:7b');
    await aiRefreshButton.click();
    await expect(aiStatus).toContainText(/Connected/);

    await expect.poll(async () => {
      return await page.evaluate(async () => {
        const settings = await window.electronAPI.readAppSettings();
        return {
          enabled: settings.ai.enabled,
          provider: settings.ai.provider,
          ollama: settings.ai.ollama,
          actionLabels: settings.ai.smartCardActions.map((action) => action.label),
        };
      });
    }).toEqual({
      enabled: true,
      provider: 'ollama',
      ollama: {
        url: fakeOllama.url,
        model: 'qwen2.5:7b',
      },
      actionLabels: defaultSmartCardActionLabels,
    });

    const actionRows = page.locator('#boardSettingsAiActionsList .board-settings-ai-action');
    await expect(actionRows).toHaveCount(defaultSmartCardActionLabels.length);
    await expect(actionRows.first()).toContainText('Generate new card title');
    await expect(actionRows.first().locator('.board-settings-ai-action-details')).toBeHidden();
    const quickActionSettingsRow = actionRows.filter({ hasText: 'Quick Smart Action' });
    await expect(quickActionSettingsRow).toContainText('Built in - One-off');
    await expect(quickActionSettingsRow.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    const questionActionSettingsRow = actionRows.filter({ hasText: 'Question the Card' });
    await expect(questionActionSettingsRow).toContainText('Built in - Read-only');
    await expect(questionActionSettingsRow.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await actionRows.first().getByRole('button', { name: 'Edit' }).click();
    await expect(actionRows.first().locator('.board-settings-ai-action-details')).toBeVisible();

    await page.locator('#btnAddAiSmartCardAction').click();
    await expect(actionRows.first()).toContainText('Custom action 1');
    await expect(actionRows.first().locator('.board-settings-ai-action-details')).toBeVisible();
    const customActionTarget = actionRows.first().locator('select[data-smart-action-field="target"]');
    await expect(customActionTarget).toHaveValue('content');
    expect(await customActionTarget.evaluate((element) => getComputedStyle(element).backgroundImage)).not.toBe('none');
    await customActionTarget.selectOption('labels');
    await expect.poll(async () => {
      return await page.evaluate(async () => {
        const settings = await window.electronAPI.readAppSettings();
        const action = settings.ai.smartCardActions.find((candidate) => candidate.label === 'Custom action 1');
        return action ? action.target : '';
      });
    }).toBe('labels');
    await expect(actionRows.first().getByRole('button', { name: 'Move Custom action 1 down' })).toHaveCount(0);
    const customActionDragHandle = actionRows.first().getByRole('button', { name: 'Reorder Custom action 1' });
    await expect(customActionDragHandle).toBeVisible();
    await customActionDragHandle.focus();
    await page.keyboard.press('ArrowDown');
    await expect(actionRows.first()).toContainText('Generate new card title');
    await expect(actionRows.nth(1)).toContainText('Custom action 1');

    await page.locator('#boardSettingsClose').click();
    await expect(page.locator('#modalBoardSettings')).toBeHidden();

    await openFirstCardInEditor(page);
    const aiButton = page.locator('#cardEditorSmartActionsButton');
    await expect(aiButton).toBeVisible();
    await expect(aiButton).toHaveAttribute('aria-label', 'Smart Card Actions with qwen2.5:7b');
    await aiButton.click();
    const smartActionsPopover = page.locator('#cardEditorSmartActionsPopover');
    await expect(smartActionsPopover).toBeVisible();
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const modal = document.getElementById('modalEditCard');
        const popover = document.getElementById('cardEditorSmartActionsPopover');
        return {
          modalZIndex: Number.parseInt(window.getComputedStyle(modal).zIndex || '0', 10),
          popoverZIndex: Number.parseInt(window.getComputedStyle(popover).zIndex || '0', 10),
          popoverHidden: popover.classList.contains('hidden'),
        };
      });
    }).toEqual({
      modalZIndex: 50,
      popoverZIndex: 12020,
      popoverHidden: false,
    });
    for (const label of defaultSmartCardActionLabels) {
      await expect(smartActionsPopover).toContainText(label);
    }

    const summaryIconClass = await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('.card-editor-smart-action-button'))
        .find((element) => element.textContent.includes('Generate card summary'));
      const icon = button ? button.querySelector('svg') : null;
      return icon ? String(icon.getAttribute('class') || '') : '';
    });
    expect(summaryIconClass).toContain('feather-pen-tool');

    const settingsShortcut = smartActionsPopover.getByRole('button', { name: 'Open Smart Actions settings' });
    await expect(settingsShortcut).toBeVisible();
    const quickSmartActionButton = smartActionsPopover.locator('.card-editor-smart-action-button').filter({ hasText: 'Quick Smart Action' });
    await expect(quickSmartActionButton).toBeVisible();
    await quickSmartActionButton.click();
    await expect(page.locator('#cardEditorQuickSmartActionPrompt')).toBeVisible();
    await expect(page.locator('#cardEditorQuickSmartActionTarget')).toHaveValue('content');
    expect(await page.locator('#cardEditorQuickSmartActionTarget').evaluate((element) => getComputedStyle(element).backgroundImage)).not.toBe('none');
    await smartActionsPopover.getByRole('button', { name: 'Back' }).click();
    const questionCardButton = smartActionsPopover.locator('.card-editor-smart-action-button').filter({ hasText: 'Question the Card' });
    await expect(questionCardButton).toBeVisible();
    await questionCardButton.click();
    await expect(page.locator('#cardEditorQuestionCardPrompt')).toBeVisible();
    await expect(page.locator('#cardEditorQuestionCardTarget')).toHaveCount(0);
    await smartActionsPopover.getByRole('button', { name: 'Back' }).click();
    await expect(settingsShortcut).toBeVisible();
    await settingsShortcut.click();
    await expect(page.locator('#modalEditCard')).toBeHidden();
    await expect(page.locator('#modalBoardSettings')).toBeVisible();
    await expect(page.locator('#boardSettingsNavSmartActions')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#boardSettingsPanelSmartActions')).toHaveClass(/is-active/);
  } finally {
    await fakeOllama.close();
  }
});

test('inserts generated Smart Card Action summaries at the top of the card body', async ({ page }) => {
  await openFirstCardInEditor(page);

  await setEditorBody(page, 'Existing card notes.\n\n- [ ] Keep this task');
  await page.evaluate(async () => {
    await window.insertCardEditorSmartSummary('Generated overview.\n\nSecond sentence.\n\n---\nEnd generated summary');
  });

  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue([
    'Generated overview.',
    '',
    'Second sentence.',
    '',
    '---',
    'End generated summary',
    '',
    'Existing card notes.',
    '',
    '- [ ] Keep this task',
  ].join('\n'));
});

test('anchors Smart Card Action results and refreshes generated task controls', async ({ page }) => {
  await page.evaluate(async () => {
    const current = await window.electronAPI.readAppSettings();
    await window.electronAPI.updateAppSettings({
      ai: {
        ...current.ai,
        enabled: true,
        ollama: {
          ...current.ai.ollama,
          model: 'llama3.2',
        },
        smartCardActions: current.ai.smartCardActions,
      },
    });
    if (typeof loadAppSettings === 'function') {
      await loadAppSettings();
    }
  });

  await openFirstCardInEditor(page);

  const aiButton = page.locator('#cardEditorSmartActionsButton');
  await expect(aiButton).toBeVisible();
  await aiButton.click();

  const smartActionsPopover = page.locator('#cardEditorSmartActionsPopover');
  await expect(smartActionsPopover).toBeVisible();

  const assertPopoverAboveButton = async () => {
    const geometry = await page.evaluate(() => {
      const button = document.getElementById('cardEditorSmartActionsButton');
      const popover = document.getElementById('cardEditorSmartActionsPopover');
      const buttonRect = button.getBoundingClientRect();
      const popoverRect = popover.getBoundingClientRect();
      return {
        buttonTop: buttonRect.top,
        popoverBottom: popoverRect.bottom,
        popoverLeft: popoverRect.left,
        popoverRight: popoverRect.right,
        viewportWidth: window.innerWidth,
      };
    });
    expect(geometry.popoverBottom).toBeLessThanOrEqual(geometry.buttonTop - 4);
    expect(geometry.popoverLeft).toBeGreaterThanOrEqual(7);
    expect(geometry.popoverRight).toBeLessThanOrEqual(geometry.viewportWidth - 7);
  };

  await assertPopoverAboveButton();

  await page.evaluate(() => {
    const popover = document.getElementById('cardEditorSmartActionsPopover');
    window.renderCardEditorSmartTasksResult(
      popover,
      { id: 'generate-task-list', type: 'tasks', label: 'Generate task list' },
      {
        actionType: 'tasks',
        tasks: [
          '(due: 2026-03-10) Prepare launch checklist',
          'Draft handoff notes',
        ],
      },
    );
  });
  await expect(smartActionsPopover).toContainText('Suggested tasks');
  await assertPopoverAboveButton();

  await smartActionsPopover.getByRole('button', { name: 'Back' }).click();
  await expect(smartActionsPopover).toContainText('Smart Card Actions');
  await assertPopoverAboveButton();

  await page.evaluate(async () => {
    await window.insertCardEditorSmartTasks([
      '(due: 2026-03-10) Prepare launch checklist',
      'Draft handoff notes',
    ]);
  });

  await expect(page.locator('#cardEditorOverType .task-line-checkbox-control')).toHaveCount(2);
  await expect(page.locator('#cardEditorOverType .task-line-date-control.has-due')).toHaveCount(1);
});

test('merges auto-label Smart Card Action suggestions with existing card labels', async ({ page }) => {
  await openFirstCardInEditor(page);

  const result = await page.evaluate(async () => {
    const suggestions = window.getCardEditorSmartLabelSuggestions([
      'Launch',
      'Content',
      'Missing Label',
      'content',
    ]);
    const applied = await window.applyCardEditorSmartLabels(suggestions);
    const cardPath = document.getElementById('cardEditorCardPath').value;
    const card = await window.board.readCard(cardPath);
    return {
      suggestedNames: suggestions.map((label) => label.name),
      applied,
      editorLabels: window.getEditorFrontmatter().labels,
      diskLabels: card.frontmatter.labels,
    };
  });

  expect(result.suggestedNames).toEqual(['Content']);
  expect(result.applied).toBe(true);
  expect(result.editorLabels.sort()).toEqual(['content', 'launch']);
  expect(result.diskLabels.sort()).toEqual(['content', 'launch']);
  await expect(page.locator('#cardEditorCardLabels .card-label-chip')).toContainText(['Launch', 'Content']);
});

test('publishes the External Published Calendar and respects board opt-out', async ({ page, boardRoot, request }) => {
  const calendarPort = await getAvailableLoopbackPort();
  await cardFrontmatter.updateFrontmatter(
    path.join(boardRoot, '000-To-do-stock', '000-plan-release-stock.md'),
    { due: '2026-04-05' },
  );

  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavNotifications').click();
  await expect(page.locator('#boardSettingsPanelNotifications')).toBeVisible();

  const calendarToggle = page.locator('#boardSettingsExternalCalendarToggle');
  const calendarStatus = page.locator('#boardSettingsExternalCalendarStatus');
  const calendarPortGroup = page.locator('#boardSettingsExternalCalendarPortGroup');
  const calendarPortInput = page.locator('#boardSettingsExternalCalendarPort');
  const calendarUrlGroup = page.locator('#boardSettingsExternalCalendarUrlGroup');
  const calendarUrlInput = page.locator('#boardSettingsExternalCalendarUrl');

  await expect(calendarToggle).not.toBeChecked();
  await expect(calendarPortGroup).toBeHidden();
  await expect(calendarPortGroup).toHaveAttribute('aria-hidden', 'true');
  await expect(calendarUrlGroup).toBeHidden();
  await expect(calendarUrlGroup).toHaveAttribute('aria-hidden', 'true');

  await page.locator('label[for="boardSettingsExternalCalendarToggle"]').click();
  await expect(calendarToggle).toBeChecked();
  await expect(calendarPortGroup).toBeVisible();
  await expect(calendarPortGroup).toHaveAttribute('aria-hidden', 'false');
  await expect(calendarUrlGroup).toBeVisible();
  await expect(calendarUrlGroup).toHaveAttribute('aria-hidden', 'false');

  await calendarPortInput.fill(String(calendarPort));
  await calendarPortInput.press('Enter');
  await expect(calendarPortInput).toHaveValue(String(calendarPort));

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.electronAPI.readAppSettings();
      return {
        enabled: settings.externalPublishedCalendar.enabled,
        port: settings.externalPublishedCalendar.port,
        running: settings.externalPublishedCalendarStatus.running,
        url: settings.externalPublishedCalendarStatus.url,
      };
    });
  }).toMatchObject({
    enabled: true,
    port: calendarPort,
    running: true,
  });

  await expect(calendarStatus).toContainText('Publishing');
  await expect(calendarUrlInput).toHaveValue(new RegExp(`http://127\\.0\\.0\\.1:${calendarPort}/external-published-calendar/.+\\.ics`));

  const calendarUrl = await calendarUrlInput.inputValue();
  const response = await request.get(calendarUrl);
  expect(response.ok()).toBe(true);
  const feed = await response.text();
  expect(feed).toContain('BEGIN:VCALENDAR');
  expect(feed).toContain('SUMMARY:Plan release notes');

  await page.locator('#boardSettingsNavWorkflow').click();
  const includeToggle = page.locator('#boardSettingsExternalCalendarIncludeToggle');
  await expect(includeToggle).toBeChecked();
  await page.locator('label[for="boardSettingsExternalCalendarIncludeToggle"]').click();
  await expect(includeToggle).not.toBeChecked();
  await page.locator('#boardSettingsClose').click();
  await expect(page.locator('#modalBoardSettings')).toBeHidden();

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.board.readBoardSettings(window.boardRoot);
      return settings.externalPublishedCalendar.include;
    });
  }).toBe(false);

  const optedOutResponse = await request.get(calendarUrl);
  expect(optedOutResponse.ok()).toBe(true);
  const optedOutFeed = await optedOutResponse.text();
  expect(optedOutFeed).not.toContain('SUMMARY:Plan release notes');
});

test('opens the sponsorship modal from the fixed pill button', async ({ page }) => {
  const sponsorButton = page.locator('#openSponsorPillButton');

  await expect(sponsorButton).toBeVisible();
  await expect(sponsorButton).toHaveText(/Sponsor/);

  await sponsorButton.click();

  await expect(page.locator('#modalCommercialLicense')).toBeVisible();
  await expect(page.locator('#commercialLicenseTitle')).toHaveText(/Sponsor Signboard/);
});

test('hides the fixed sponsor pill on compact windows', async ({ page }) => {
  const sponsorButton = page.locator('#openSponsorPillButton');

  await expect(sponsorButton).toBeVisible();
  await page.setViewportSize({ width: 970, height: 720 });

  await expect(sponsorButton).toBeHidden();
});

test('persists a label color change committed from the settings picker', async ({ page }) => {
  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavLabels').click();

  const labelColorInput = page.locator('#boardSettingsLabels input[type="color"]').first();
  await expect(labelColorInput).toHaveValue('#fb923c');
  const expectedDarkColor = await page.evaluate(() => {
    return createReadableLabelColors('#0ea5e9', '#fb923c').colorDark;
  });

  await labelColorInput.evaluate((element) => {
    element.value = '#0ea5e9';
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });

  await page.locator('#boardSettingsClose').click();
  await expect(page.locator('#modalBoardSettings')).toBeHidden();

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.board.readBoardSettings(window.boardRoot);
      return settings.labels[0].colorLight;
    });
  }).toBe('#0ea5e9');

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.board.readBoardSettings(window.boardRoot);
      return settings.labels[0].colorDark;
    });
  }).toBe(expectedDarkColor);
});

test('persists board workflow completed-list settings', async ({ page }) => {
  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavWorkflow').click();
  await expect(page.locator('#boardSettingsPanelWorkflow')).toBeVisible();

  const autoDetectToggle = page.locator('#boardSettingsAutoDetectCompletedListsToggle');
  const doneCheckbox = page
    .locator('#boardSettingsWorkflowLists .board-workflow-list-row')
    .filter({ hasText: 'Done' })
    .locator('input');

  await expect(autoDetectToggle).toBeChecked();
  await expect(doneCheckbox).toBeChecked();

  await page.locator('label[for="boardSettingsAutoDetectCompletedListsToggle"]').click();
  await expect(autoDetectToggle).not.toBeChecked();
  await expect(doneCheckbox).not.toBeChecked();

  await doneCheckbox.check();
  await page.locator('#boardSettingsClose').click();
  await expect(page.locator('#modalBoardSettings')).toBeHidden();

  await expect.poll(async () => {
    return await page.evaluate(async () => {
      const settings = await window.board.readBoardSettings(window.boardRoot);
      return settings.workflow;
    });
  }).toEqual({
    autoDetectCompletedLists: false,
    completedListNames: ['002-Done-stock'],
    ignoredCompletedListNames: [],
  });
});

test('shows import controls and renders an import summary from the Settings import panel', async ({ page }) => {
  await page.evaluate(() => {
    window.__signboardImportOverrides = {
      pickImportSources: async () => ([
        { token: 'trello-token', path: '/tmp/example.json', kind: 'file' },
      ]),
      importTrello: async () => ({
        ok: true,
        importer: 'trello',
        sources: ['/tmp/example.json'],
        listsCreated: 2,
        cardsCreated: 3,
        labelsCreated: 1,
        archivedCards: 1,
        warnings: ['Imported comments may be incomplete.'],
      }),
    };
  });

  await openBoardMenu(page);
  await page.locator('#openBoardSettings').click();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await page.locator('#boardSettingsNavImport').click();

  await expect(page.locator('#boardSettingsPanelImport')).toBeVisible();
  await expect(page.locator('#btnImportBoardFromTrello')).toBeVisible();
  await expect(page.locator('#btnImportBoardFromObsidian')).toBeVisible();
  await expect(page.locator('#btnImportBoardFromTasksMd')).toBeVisible();

  await page.locator('#btnImportBoardFromTrello').click();

  await expect(page.locator('#boardSettingsImportStatus')).toContainText('Imported 1 source.');
  await expect(page.locator('#boardSettingsImportStatus')).toContainText('2 lists created.');
  await expect(page.locator('#boardSettingsImportWarnings')).toContainText('Imported comments may be incomplete.');
});

test('card links reopen a closed trusted board and reveal the desktop window', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Closed handoff board']);
  const targetBoard = boardRoots[1];
  await cardFrontmatter.writeCard(path.join(targetBoard, '000-To-do-stock', '004-handoff-Hd123.md'), {
    frontmatter: { title: 'Closed board handoff card', signboard_id: 'Hd123' },
    body: 'A disposable card for the terminal handoff.',
  });
  await page.evaluate(async (root) => { await closeBoardTab(root); }, normalizeBoardRoot(targetBoard));
  await expect(page.locator('#boardName')).toHaveText(path.basename(boardRoot));
  expect(await page.evaluate((root) => getStoredOpenBoards().includes(root), normalizeBoardRoot(targetBoard))).toBe(false);
  await electronApp.evaluate(({ app, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].hide();
    app.emit('open-url', { preventDefault() {} }, 'signboard://open-card?id=Hd123');
  });
  await expect(page.locator('#cardEditorTitle')).toHaveText('Closed board handoff card');
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#boardName')).toHaveText('Closed handoff board');
  expect(await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);

});

test('second-instance card links without an argument separator reach the existing desktop', async ({ electronApp, page, boardRoot, userDataDir }) => {
  await cardFrontmatter.writeCard(path.join(boardRoot, '000-To-do-stock', '004-second-link-Sc123.md'), {
    frontmatter: { title: 'Second instance handoff', signboard_id: 'Sc123' },
    body: 'Disposable second-instance protocol regression.',
  });
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  const args = ['.', 'signboard://open-card?id=Sc123'];
  if (process.platform === 'linux') args.push('--ozone-platform=x11');
  const child = spawn(electronBinary, args, {
    cwd: repoRoot,
    env: { ...process.env, SIGNBOARD_USER_DATA_DIR: userDataDir, SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const exited = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code));
  });
  try {
    await expect(page.locator('#cardEditorTitle')).toHaveText('Second instance handoff');
    await expect(page.locator('#modalEditCard')).toBeVisible();
    expect(await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);
    await expect.poll(() => child.exitCode).toBe(0);
    expect(await exited, output).toBe(0);
    expect(output).not.toContain('Unknown command group');
  } catch (error) {
    console.error(`Second-instance exit ${child.exitCode}; output: ${output}`);
    throw error;
  } finally {
    if (child.exitCode === null) child.kill();
    await exited;
  }
});

test('cold-start card links without an argument separator wait for demo workspace restoration', async ({ userDataDir, boardRoot }) => {
  const targetBoard = await createFixtureBoardAt(path.dirname(boardRoot), 'Cold handoff board');
  await cardFrontmatter.writeCard(path.join(targetBoard, '000-To-do-stock', '004-handoff-Hd456.md'), {
    frontmatter: { title: 'Cold start handoff card', signboard_id: 'Hd456' },
    body: 'Startup must not restore another board over this card.',
  });
  await fs.writeFile(path.join(userDataDir, 'trusted-board-roots.json'), JSON.stringify([boardRoot, targetBoard]));
  const launch = (args = []) => launchElectron({
    executablePath: electronBinary,
    args: ['.', ...args],
    cwd: repoRoot,
    env: { ...process.env, SIGNBOARD_USER_DATA_DIR: userDataDir, SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1' },
  });
  let app;
  try {
    app = await launch();
    await seedBoardState(await app.firstWindow(), boardRoot);
    await app.close();
    app = null;
    app = await launch(['signboard://open-card?id=Hd456']);
    const page = await app.firstWindow();
    await expect(page.locator('#cardEditorTitle')).toHaveText('Cold start handoff card');
    await expect(page.locator('#modalEditCard')).toBeVisible();
    await expect(page.locator('#boardName')).toHaveText('Cold handoff board');
    expect(await page.evaluate(() => getStoredActiveBoard())).toBe(normalizeBoardRoot(targetBoard));
  } finally {
    if (app) await app.close();
  }
});


test('cleans up board panning after cancellation, lost capture, and blur', async ({ page, boardRoot }) => {
  await addBoardListColumns(page, boardRoot, 9);
  for (const eventType of ['pointercancel', 'lostpointercapture', 'blur']) {
    await page.evaluate(() => { document.getElementById('board').scrollLeft = 0; });
    const origin = await measureBoardPanOrigin(page);
    await page.mouse.move(origin.x, origin.y);
    await page.mouse.down();
    await page.mouse.move(origin.x - 40, origin.y);
    await expect(page.locator('#board')).toHaveClass(/board-panning/);
    await page.evaluate((type) => {
      if (type === 'blur') window.dispatchEvent(new Event('blur'));
      else document.getElementById('board').dispatchEvent(new PointerEvent(type, { pointerId: boardPanState.pointerId }));
    }, eventType);
    await expect(page.locator('#board')).not.toHaveClass(/board-panning/);
    await page.mouse.up();
  }
});

test('board panning ignores touch, pen, secondary buttons, and boards without overflow', async ({ page, boardRoot }) => {
  const fire = async (pointerType, button) => page.evaluate(({ pointerType, button }) => {
    document.getElementById('board').dispatchEvent(new PointerEvent('pointerdown', { pointerType, button, pointerId: 999 }));
    return boardPanState.pointerId;
  }, { pointerType, button });
  await page.setViewportSize({ width: 1600, height: 900 });
  expect(await page.evaluate(() => document.getElementById('board').scrollWidth > document.getElementById('board').clientWidth)).toBe(false);
  expect(await fire('mouse', 0)).toBe(null);
  await addBoardListColumns(page, boardRoot, 9);
  for (const [type, button] of [['touch', 0], ['pen', 0], ['mouse', 1], ['mouse', 2]]) {
    expect(await fire(type, button)).toBe(null);
  }
  const origin = await measureBoardPanOrigin(page);
  await page.mouse.move(origin.x, origin.y);
  await page.mouse.down();
  await page.mouse.move(origin.x - 100, origin.y);
  await page.mouse.move(origin.x - 120, 5);
  await page.mouse.up();
  await expect(page.locator('#board')).not.toHaveClass(/board-panning/);
});

test('warns about partial board reads in Kanban, Table, and Planner and clears on recovery', async ({ page }) => {
  await page.evaluate(() => {
    window.testOriginalSnapshot = readBoardSnapshotForRender;
    readBoardSnapshotForRender = async (...args) => {
      const snapshot = await window.testOriginalSnapshot(...args);
      return { ...snapshot, ok: false, errors: [{ code: 'EACCES', message: 'Unreadable fixture' }] };
    };
  });
  await page.evaluate(() => renderBoard());
  await expect(page.locator('#boardReadWarning')).toBeVisible();
  await expect(page.locator('.list .card').first()).toBeVisible();
  await page.keyboard.press(getShortcut('Alt+1'));
  await expect(page.locator('#boardReadWarning')).toBeVisible();
  await page.keyboard.press(getShortcut('2'));
  await expect(page.locator('.planner-source-warning')).toContainText(['Some cards may be missing']);
  await page.evaluate(() => { readBoardSnapshotForRender = window.testOriginalSnapshot; });
  await page.keyboard.press(getShortcut('1'));
  await expect(page.locator('#boardReadWarning')).toHaveCount(0);
});

test('card links reopen the application after its last window closes', async ({ userDataDir, boardRoot }) => {
  await cardFrontmatter.writeCard(path.join(boardRoot, '000-To-do-stock', '004-reopen-Rp123.md'), {
    frontmatter: { title: 'Reopened application card', signboard_id: 'Rp123' }, body: 'Disposable link test',
  });
  await fs.writeFile(path.join(userDataDir, 'trusted-board-roots.json'), JSON.stringify([boardRoot]));
  const launch = (args = []) => launchElectron({ executablePath: electronBinary, args: ['.', ...args], cwd: repoRoot,
    env: { ...process.env, SIGNBOARD_USER_DATA_DIR: userDataDir, SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1' } });
  let app = await launch();
  try {
    await seedBoardState(await app.firstWindow(), boardRoot);
    const closed = app.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => { setImmediate(() => BrowserWindow.getAllWindows()[0].close()); });
    await closed;
    app = await launch(['signboard://open-card?id=Rp123']);
    const page = await app.firstWindow();
    await expect(page.locator('#cardEditorTitle')).toHaveText('Reopened application card');
    await expect(page.locator('#modalEditCard')).toBeVisible();
  } finally { await app.close(); }
});

test('color scheme search filters names and applies only a chosen result', async ({ page }, testInfo) => {
  await expect(page.locator('#board')).toBeVisible();
  await page.keyboard.press(getShortcut('Shift+T'));
  const search = page.getByRole('combobox', { name: 'Color scheme', exact: true });
  const options = page.locator('#boardColorSchemeOptions [role="option"]');
  const initialScheme = await page.evaluate(() => getBoardColorScheme());
  await expect(search).toBeFocused();
  await expect(options).toHaveCount(51);
  await search.fill('  nIgHt  ');
  const names = await options.allTextContents();
  expect(names.length).toBeGreaterThan(1);
  expect(names.every(name => name.toLowerCase().includes('night'))).toBe(true);
  await search.press('ArrowDown');
  const activeName = await page.locator('.board-color-scheme-option.is-active').textContent();
  expect(await page.evaluate(() => getBoardColorScheme())).toBe(initialScheme);
  await page.screenshot({ path: testInfo.outputPath('scheme-search.png') });
  await search.press('Enter');
  await expect(search).toHaveValue(activeName);
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  const chosenScheme = await page.evaluate(() => getBoardColorScheme());
  await expect.poll(() => page.evaluate(async () => (await window.board.readBoardSettings(window.boardRoot)).colorScheme)).toBe(chosenScheme);

  await search.fill('no such scheme');
  await expect(options).toHaveCount(0);
  await expect(page.locator('#boardColorSchemeStatus')).toHaveText('No color schemes found.');
  await search.press('Enter');
  expect(await page.evaluate(() => getBoardColorScheme())).toBe(chosenScheme);
  await search.press('Escape');
  await expect(search).toHaveValue(activeName);
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await expect(search).toBeFocused();
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await search.press('ArrowDown');
  await expect(options).toHaveCount(51);
  await expect(page.locator('#boardColorSchemeOptions [aria-selected="true"]')).toHaveText(activeName);
  await search.fill('lavender');
  await search.press('Tab');
  await expect(search).toHaveValue(activeName);
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => getBoardColorScheme())).toBe(chosenScheme);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalBoardSettings')).toBeHidden();

  // The shortcut also routes an already-open Settings modal to Appearance.
  await page.keyboard.press(getShortcut('Comma'));
  await expect(page.locator('#boardSettingsPanelApp')).toBeVisible();
  await page.keyboard.press(getShortcut('Shift+T'));
  await expect(search).toBeFocused();
  await expect(options).toHaveCount(51);
  await search.fill('lavender');
  await page.getByRole('option', { name: 'Lavender', exact: true }).click();
  await expect(search).toHaveValue('Lavender');
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await window.board.readBoardSettings(window.boardRoot)).colorScheme)).toBe('lavender');
});

test('color scheme shortcut keeps the search focused while Settings is still opening', async ({ page }) => {
  await expect(page.locator('#board')).toBeVisible();
  await page.evaluate(async () => {
    await openBoardSettingsFromShortcut();
    await openBoardSettingsFromShortcut('colors'); // Before the focus set by opening Settings.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const search = page.getByRole('combobox', { name: 'Color scheme', exact: true });
  await expect(search).toBeFocused();

  // Both shortcuts can also be waiting for the same settings before either opens.
  await page.evaluate(() => closeBoardSettingsModal());
  await expect(page.locator('#modalBoardSettings')).toBeHidden();
  await page.evaluate(async () => {
    openBoardSettingsModal();
    openBoardSettingsModal({ panel: 'colors', initialFocus: '#boardColorSchemeSearch' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(search).toBeFocused();

  // Once Settings is open, the search is focused at once and gets the next key.
  await page.evaluate(() => closeBoardSettingsModal());
  await expect(page.locator('#modalBoardSettings')).toBeHidden();
  const focused = await page.evaluate(async () => {
    await openBoardSettingsFromShortcut();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    openBoardSettingsFromShortcut('colors');
    return document.activeElement.id;
  });
  expect(focused).toBe('boardColorSchemeSearch');
});

test('native color scheme command closes a Planner card and targets the selected board', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Other Board']);
  const sourceRoot = normalizeBoardRoot(boardRoots[0]);
  const cardRoot = normalizeBoardRoot(boardRoots[1]);
  const cardPath = path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md');
  await page.evaluate(async ({ cardRoot, cardPath }) => {
    await openPlannerView();
    await openPlannerCard({ boardRoot: cardRoot, cardPath });
  }, { cardRoot, cardPath });
  await expect(page.locator('#modalEditCard')).toBeVisible();
  const accelerator = await electronApp.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu().items.find(item => item.label === 'View').submenu.items.find(item => item.label === 'Choose Color Scheme...');
    item.click();
    return item.accelerator;
  });
  expect(accelerator).toBe('CmdOrCtrl+Shift+T');
  const search = page.getByRole('combobox', { name: 'Color scheme', exact: true });
  await expect(search).toBeFocused();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  expect(await page.evaluate(() => window.boardRoot)).toBe(sourceRoot);
  expect(await page.evaluate(() => getStoredActiveBoard())).toBe(sourceRoot);
  const foreignScheme = await page.evaluate(async root => (await window.board.readBoardSettings(root)).colorScheme, cardRoot);
  await search.fill('tokyo night');
  await search.press('Enter');
  await expect.poll(() => page.evaluate(async root => (await window.board.readBoardSettings(root)).colorScheme, sourceRoot)).toBe('tokyo-night');
  expect(await page.evaluate(async root => (await window.board.readBoardSettings(root)).colorScheme, cardRoot)).toBe(foreignScheme);
  await search.press('Escape');
  await expect(page.locator('#modalBoardSettings')).toBeHidden();
  await expect(page.locator('#plannerOverlay')).toBeVisible();
});

test('Appearance previews choose Light Dark and Auto and preserve the preference', async ({ electronApp, page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press(getShortcut('Comma'));
  await page.locator('#boardSettingsNavColors').click();
  const light = page.getByRole('radio', { name: 'Light', exact: true });
  const dark = page.getByRole('radio', { name: 'Dark', exact: true });
  const auto = page.getByRole('radio', { name: 'Auto', exact: true });
  const schemeSearch = page.getByRole('combobox', { name: 'Color scheme', exact: true });
  await expect(schemeSearch).toHaveValue('Current colors');
  await schemeSearch.click();
  await expect(page.locator('#boardColorSchemeOptions [role="option"]')).toHaveCount(51);
  await expect(page.locator('#boardSettingsOmarchyThemeStatus')).toContainText('Detected');
  await schemeSearch.fill('tokyo');
  await page.getByRole('option', { name: 'Tokyo Night', exact: true }).click();
  await expect.poll(() => page.evaluate(async () => (await window.board.readBoardSettings(window.boardRoot)).colorScheme)).toBe('tokyo-night');
  await page.screenshot({ path: testInfo.outputPath('appearance-light.png') });
  await dark.locator('#boardThemeDarkPreview').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: testInfo.outputPath('appearance-dark.png') });
  await expect(page.locator('#modalBoardSettings')).toBeVisible();
  await auto.click();
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', '');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: testInfo.outputPath('appearance-auto.png') });
  await expect.poll(() => page.evaluate(async () => (await window.electronAPI.readAppSettings()).appearance.mode)).toBe('auto');
  await page.locator('#boardSettingsClose').click();
  await page.reload();
  await expect.poll(() => page.evaluate(() => getAppAppearanceMode())).toBe('auto');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press(getShortcut('Comma'));
  await page.locator('#boardSettingsNavColors').click();
  await auto.focus();
  await page.keyboard.press('Home');
  await expect(light).toBeFocused();
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', '');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', '');
  await page.locator('#boardSettingsClose').click();
  await electronApp.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu().items.find(item => item.label === 'View').submenu.items.find(item => item.label === 'Toggle Light/Dark Mode');
    if (item.accelerator !== 'CmdOrCtrl+Shift+D') throw new Error('Theme shortcut is missing');
    item.click();
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(async () => (await window.electronAPI.readAppSettings()).appearance.mode)).toBe('dark');
  await expect(page.locator('#themeToggle')).toHaveCount(0);
});

test('Appearance migrates an existing dark choice without changing the board scheme', async ({ page }) => {
  await page.evaluate(async () => {
    await flushAppSettingsSave();
    await window.electronAPI.updateAppSettings({ appearance: { themeSource: 'signboard', mode: '' } });
    localStorage.setItem('theme', 'dark');
    await window.board.updateBoardSettings(window.boardRoot, { colorScheme: 'harvest' });
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(async () => (await window.electronAPI.readAppSettings()).appearance.mode)).toBe('dark');
  await expect.poll(() => page.evaluate(() => getBoardColorScheme())).toBe('harvest');
});

test('Planner card editing preserves the Kanban board its scheme and filters', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Roadmap Board']);
  const sourceRoot = normalizeBoardRoot(boardRoots[0]);
  const cardRoot = normalizeBoardRoot(boardRoots[1]);
  const cardPath = path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md');
  // This tests editor context, not calendar-edge layout. Keep the fixture in a
  // middle row so month-end dates do not place its click under the fixed dock.
  await cardFrontmatter.updateFrontmatter(cardPath, { due: formatLocalIsoDate(getCurrentMonthDate(15)) });
  await page.evaluate(async ({ sourceRoot, cardRoot }) => {
    await window.board.updateBoardSettings(sourceRoot, { colorScheme: 'lavender' });
    await window.board.updateBoardSettings(cardRoot, { colorScheme: 'cozy-blush' });
    await renderBoard();
    setBoardSearchQuery('release');
    getBoardLabelState().activeDateFilter = 'today';
    await openPlannerView();
  }, { sourceRoot, cardRoot });
  const planner = page.locator('#plannerOverlay');
  await expect(planner).toBeVisible();
  const plannerBackground = await planner.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(plannerBackground).toBe('rgb(242, 245, 236)');
  const entry = page.locator('.planner-calendar-card').filter({ hasText: 'Polish homepage copy' });
  const frame = entry.locator('.board-temporal-card-frame');
  const frameBackground = await frame.evaluate(el => getComputedStyle(el).backgroundColor);
  const dueColor = await planner.evaluate(el => getComputedStyle(el).getPropertyValue('--due-date-today-color'));
  await entry.click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorListSelect')).toHaveValue(`${cardRoot}001-Doing-stock`);
  expect(await page.evaluate(() => getStoredActiveBoard())).toBe(sourceRoot);
  expect(await planner.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(plannerBackground);
  await expect.poll(() => frame.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(frameBackground);
  expect(await planner.evaluate(el => getComputedStyle(el).getPropertyValue('--due-date-today-color'))).toBe(dueColor);
  const notes = page.locator('#cardEditorOverType .overtype-input');
  await notes.fill('Saved from Planner to the Roadmap card.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.boardRoot)).toBe(sourceRoot);
  await expect.poll(async () => (await cardFrontmatter.readCard(cardPath)).body).toContain('Saved from Planner');
  expect(await page.evaluate(() => getBoardSearchQuery())).toBe('release');
  expect(await page.evaluate(() => getBoardLabelState().activeDateFilter)).toBe('today');
  expect(await planner.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(plannerBackground);
  // A workspace shortcut from an open foreign card must also restore first.
  await entry.click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await page.keyboard.press(getShortcut('1'));
  await expect(planner).toBeHidden();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  expect(await page.evaluate(() => window.boardRoot)).toBe(sourceRoot);
  expect(await page.evaluate(() => getStoredActiveBoard())).toBe(sourceRoot);
  expect(await page.evaluate(() => getBoardColorScheme())).toBe('lavender');
  // Watch authorization verifies that main-process operations returned too.
  expect(await page.evaluate(async () => (await window.board.startBoardWatch(window.boardRoot)).ok)).toBe(true);
});

test('Planner restores the selected board after a failed card open or same-board switch', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Other Board']);
  const sourceRoot = normalizeBoardRoot(boardRoots[0]);
  const cardRoot = normalizeBoardRoot(boardRoots[1]);
  const cardPath = path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md');
  const result = await page.evaluate(async ({ sourceRoot, cardRoot, cardPath }) => {
    await openPlannerView();
    let failed = false;
    try {
      await openPlannerCard({ boardRoot: cardRoot, cardPath: `${cardRoot}001-Doing-stock/missing.md` });
    } catch { failed = true; }
    const recovered = failed && window.boardRoot === sourceRoot && !getPlannerState().cardContext;
    await openPlannerCard({ boardRoot: cardRoot, cardPath });
    await switchToBoardPath(sourceRoot);
    closePlannerView();
    return {
      recovered,
      root: window.boardRoot,
      name: document.getElementById('boardName').textContent,
      canWatch: (await window.board.startBoardWatch(sourceRoot)).ok,
      context: getPlannerState().cardContext,
    };
  }, { sourceRoot, cardRoot, cardPath });
  expect(result.recovered).toBe(true);
  expect(result.root).toBe(sourceRoot);
  expect(result.name).toBe(path.basename(boardRoots[0]));
  expect(result.canWatch).toBe(true);
  expect(result.context).toBeNull();
  await expect(page.locator('#modalEditCard')).toBeHidden();
  await expect(page.locator('#plannerOverlay')).toBeHidden();
});

test('Planner label settings update the card board and restore the selected board', async ({ electronApp, boardRoot }) => {
  const { page, boardRoots } = await prepareOpenBoardsPage(electronApp, boardRoot, ['Other Board']);
  const sourceRoot = normalizeBoardRoot(boardRoots[0]);
  const cardRoot = normalizeBoardRoot(boardRoots[1]);
  const cardPath = path.join(boardRoots[1], '001-Doing-stock', '000-polish-copy-stock.md');
  const originalLabels = await page.evaluate(async root => (await window.board.readBoardSettings(root)).labels, sourceRoot);
  for (const closeMethod of ['button', 'escape']) {
    await page.evaluate(async ({ cardRoot, cardPath }) => {
      await openPlannerView();
      await openPlannerCard({ boardRoot: cardRoot, cardPath });
    }, { cardRoot, cardPath });
    await page.locator('#cardEditorSetLabelsLink').click();
    await page.locator('.card-label-popover').getByRole('button', { name: 'Open label settings' }).click();
    await expect(page.locator('#modalEditCard')).toBeHidden();
    await expect(page.locator('#boardSettingsPanelLabels')).toBeVisible();
    expect(await page.evaluate(() => window.boardRoot)).toBe(cardRoot);
    expect(await page.evaluate(() => getStoredActiveBoard())).toBe(sourceRoot);
    const labelName = `Other board ${closeMethod}`;
    await page.locator('#boardSettingsLabels .board-settings-label-name').first().fill(labelName);
    if (closeMethod === 'button') await page.locator('#boardSettingsClose').click();
    else await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => window.boardRoot)).toBe(sourceRoot);
    await expect.poll(() => page.evaluate(async root => (await window.board.readBoardSettings(root)).labels[0].name, cardRoot)).toBe(labelName);
    expect(await page.evaluate(async root => (await window.board.readBoardSettings(root)).labels, sourceRoot)).toEqual(originalLabels);
    expect(await page.evaluate(() => getPlannerState().cardContext)).toBeNull();
  }
});

test('opening another card and setting a start date never carries over the previous card body', async ({ page, boardRoot }) => {
  const listPath = path.join(boardRoot, '000-To-do-stock');
  const firstCardPath = path.join(listPath, '000-plan-release-stock.md');
  const secondCardPath = path.join(listPath, '001-second-card-ab123.md');
  const emptyCardPath = path.join(listPath, '002-empty-card-cd456.md');

  const firstBody = 'First card unique body content.\n- [ ] First task';
  const secondBody = 'Second card completely separate notes.\n- [ ] Second task';

  await cardFrontmatter.writeCard(firstCardPath, {
    frontmatter: { title: 'First card', due: '2026-04-05' },
    body: firstBody,
  });
  await cardFrontmatter.writeCard(secondCardPath, {
    frontmatter: { title: 'Second card' },
    body: secondBody,
  });
  await cardFrontmatter.writeCard(emptyCardPath, {
    frontmatter: { title: 'Empty body card' },
    body: '',
  });

  await page.evaluate(async () => {
    await renderBoard();
  });

  // 1) Open the first card and close it so OverType.destroyAll() runs.
  await page.locator('.card').filter({ hasText: 'First card' }).click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue(firstBody);
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  // 2) Open the second card, verify its own body loaded (not the first card's),
  //    wait past the autosave debounce, and set a start date in the editor.
  await page.locator('.card').filter({ hasText: 'Second card' }).click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue(secondBody);
  await page.waitForTimeout(450);

  await page.locator('#cardEditorSetDatesLink').click();
  await expect(page.locator('.card-date-popover')).toBeVisible();
  await page.locator('.card-date-popover-row[data-field="start"] .card-date-popover-field').click();
  const datepickerPopup = page.locator('.sb-themed-fdatepicker');
  await expect(datepickerPopup).toBeVisible();
  await datepickerPopup.getByRole('button', { name: 'Today' }).click();
  await expect(datepickerPopup).toBeHidden();
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  // 3) Open the empty-body card, wait past debounce, and close it.
  await page.locator('.card').filter({ hasText: 'Empty body card' }).click();
  await expect(page.locator('#modalEditCard')).toBeVisible();
  await expect(page.locator('#cardEditorOverType .overtype-input')).toHaveValue('');
  await page.waitForTimeout(450);
  await page.locator('#cardEditorClose').click();
  await expect(page.locator('#modalEditCard')).toBeHidden();

  const [firstAfter, secondAfter, emptyAfter] = await Promise.all([
    cardFrontmatter.readCard(firstCardPath),
    cardFrontmatter.readCard(secondCardPath),
    cardFrontmatter.readCard(emptyCardPath),
  ]);
  expect(firstAfter.body).toBe(firstBody);
  expect(secondAfter.body).toBe(secondBody);
  expect(secondAfter.frontmatter.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(emptyAfter.body).toBe('');
});
