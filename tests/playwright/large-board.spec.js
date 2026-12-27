const fs = require('fs').promises;
const os = require('os');
const path = require('path');
const { test: base, expect, _electron: electron } = require('@playwright/test');

const CARDS_PER_LIST = 200;
const LISTS = ['000-To-do-stock', '001-Doing-stock'];

function cardFile(list, index) {
  return path.join(LISTS[list], `${String(index).padStart(3, '0')}-card-${list}${String(index).padStart(4, '0')}.md`);
}

// Labels and a task make these cards taller than the estimate for off-screen cards.
function cardText(list, index) {
  return `---\ntitle: Card ${list}-${index}\ndue: 2026-04-05\nlabels: [one, two]\n---\nNotes for card ${list}-${index}\n- [ ] Task\n`;
}

// Reports the same old timestamps for every card, like an edit that restores them,
// and lets a test break the folder watchers.
const FREEZE_CARD_TIMESTAMPS = `
  const fs = require('fs');
  const stat = fs.stat;
  const changedAt = Date.now() - 72 * 60 * 60 * 1000;
  fs.stat = (target, done) => stat(target, (error, stats) => {
    if (stats && String(target).endsWith('.md')) Object.assign(stats, { mtimeMs: changedAt, ctimeMs: changedAt });
    done(error, stats);
  });
  const watch = fs.watch;
  global.testWatchers = [];
  fs.watch = (...args) => {
    const watcher = watch(...args);
    global.testWatchers.push(watcher);
    return watcher;
  };
`;

const test = base.extend({
  freezeCardTimestamps: [false, { option: true }],
  boardRoot: async ({}, use) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-large-board-'));
    const boardRoot = path.join(root, 'Large Board');
    for (const [list, listName] of LISTS.entries()) {
      await fs.mkdir(path.join(boardRoot, listName), { recursive: true });
      await Promise.all(Array.from({ length: CARDS_PER_LIST }, (_, index) => (
        fs.writeFile(path.join(boardRoot, cardFile(list, index)), cardText(list, index)))));
    }
    await use(boardRoot);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  },
  app: async ({ boardRoot, freezeCardTimestamps }, use) => {
    const userDataDir = path.join(path.dirname(boardRoot), 'profile');
    await fs.mkdir(userDataDir);
    await fs.writeFile(path.join(userDataDir, 'trusted-board-roots.json'), JSON.stringify([boardRoot]));
    const preload = path.join(userDataDir, 'freeze-card-timestamps.js');
    await fs.writeFile(preload, FREEZE_CARD_TIMESTAMPS);
    const virtualDisplay = process.platform === 'linux' && process.env.SIGNBOARD_PLAYWRIGHT_VIRTUAL_DESKTOP === '1';
    const app = await electron.launch({
      executablePath: require('electron'),
      args: [...(virtualDisplay ? ['--ozone-platform=x11'] : []), ...(freezeCardTimestamps ? ['-r', preload] : []), '.'],
      cwd: path.resolve(__dirname, '../..'),
      env: { ...process.env, SIGNBOARD_USER_DATA_DIR: userDataDir, SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1' },
    });
    await use(app);
    await app.close();
  },
  page: async ({ app, boardRoot }, use) => {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.waitForSelector('#board');
    await page.evaluate((root) => {
      localStorage.setItem('activeBoardPath', root);
      localStorage.setItem('boardPath', root);
      localStorage.setItem('openBoardPaths', JSON.stringify([root]));
    }, `${boardRoot.replace(/\\/g, '/')}/`);
    await page.reload();
    await expect(page.locator('.list')).toHaveCount(LISTS.length);
    await use(page);
  },
});

// Cards written moments ago are read again on every redraw. Get past that.
async function waitUntilUnchanged(page) {
  await page.waitForTimeout(2600);
  await page.evaluate(() => renderBoard());
}

test('a redraw keeps unchanged card elements and rebuilds the edited one', async ({ page, boardRoot }) => {
  await waitUntilUnchanged(page);
  await page.evaluate(() => {
    document.querySelectorAll('.card').forEach((card) => { card.markedBeforeRedraw = true; });
  });
  await fs.writeFile(path.join(boardRoot, cardFile(0, 3)), cardText(0, 3).replace('Card 0-3', 'Edited'));
  await fs.rm(path.join(boardRoot, cardFile(0, 5)));
  await expect(page.locator('.list').first().locator('.card').nth(3)).toContainText('Edited');
  await expect(page.locator('.list').first().locator('.card')).toHaveCount(CARDS_PER_LIST - 1);
  const rebuilt = await page.evaluate(() => (
    [...document.querySelectorAll('.card')].filter((card) => !card.markedBeforeRedraw).map((card) => card.querySelector('.card-title-button').textContent)
  ));
  expect(rebuilt).toEqual(['Edited']);

  // Cards that are no longer on screen must not stay in memory.
  await page.evaluate(() => { setActiveBoardView('table', { render: false }); return renderBoard(); });
  expect(await page.evaluate(() => getBoardRenderState().renderedBoard)).toBe(null);
});

for (const start of ['before', 'during']) {
  test(`a redraw that starts ${start} a drop never reuses the cards the drop updates`, async ({ app, page, boardRoot }) => {
    // Equal file names in both lists: the moved card takes the path its neighbour had.
    for (const [list, listName] of LISTS.entries()) {
      await fs.rename(path.join(boardRoot, cardFile(list, 0)), path.join(boardRoot, listName, '000-task.md'));
    }
    await waitUntilUnchanged(page);
    await app.evaluate(({ ipcMain }, delayed) => {
      const handle = ipcMain._invokeHandlers.get('board-call');
      ipcMain.removeHandler('board-call');
      ipcMain.handle('board-call', async (event, payload) => {
        const result = await handle(event, payload);
        if (payload.op === delayed) await new Promise((resolve) => setTimeout(resolve, 800));
        return result;
      });
    }, start === 'before' ? 'readBoardSnapshot' : 'reorderCardsInList');
    const reused = await page.evaluate(async (redrawFirst) => {
      const [from, to] = document.querySelectorAll('.list > .cards');
      const before = new Set(document.querySelectorAll('.card'));
      const item = from.firstElementChild;
      const drop = () => {
        to.prepend(item);
        return getBoardRenderState().activeSortables[1].options.onEnd({ item, from, to });
      };
      const first = redrawFirst ? renderBoard() : drop();
      await new Promise((resolve) => setTimeout(resolve, 400));
      await Promise.all([first, redrawFirst ? drop() : renderBoard()]);
      return [...document.querySelectorAll('.card')].filter((card) => before.has(card)).length;
    }, start === 'before');
    expect(reused).toBe(0);

    // The file watcher may start one more redraw, which replaces this one.
    await page.evaluate(() => renderBoard());
    await expect(async () => {
      const cards = await page.evaluate(() => Promise.all(
        [...document.querySelectorAll('.list > .cards')[1].children].slice(0, 3).map(async (card) => [
          card.querySelector('.card-title-button').textContent,
          (await window.board.readCard(card.dataset.path)).frontmatter.title,
        ]),
      ));
      expect(cards).toEqual(['Card 0-0', 'Card 1-0', 'Card 1-1'].map((title) => [title, title]));
    }).toPass({ timeout: 10000 });
  });
}

test('a redraw drops leftover drag styling and keeps lists with nearly equal names apart', async ({ page, boardRoot }) => {
  await waitUntilUnchanged(page);
  await page.evaluate(() => {
    document.querySelector('.card').classList.add('card-sortable--chosen'); // As an interrupted drag leaves it.
    return renderBoard();
  });
  await expect(page.locator('.card-sortable--chosen')).toHaveCount(0);

  test.skip(process.platform === 'win32', 'Windows folder names cannot end in a space.');
  await fs.mkdir(path.join(boardRoot, '002-Later-stock'));
  await fs.mkdir(path.join(boardRoot, '002-Later-stock '));
  await page.evaluate(async () => { await renderBoard(); await renderBoard(); });
  await expect(page.locator('.list')).toHaveCount(LISTS.length + 2);
});

test('search and keyboard navigation reach cards that start off screen', async ({ page }) => {
  await page.locator('#boardSearchInput').fill('0-19');
  await page.locator('#boardSearchInput').press('ArrowUp');
  await expect(page.locator('.card-title-button:focus')).toHaveText('Card 0-199');
  await expect(page.locator('.card-title-button:focus')).toBeInViewport();
  await expect(page.locator('.card:not(.card-filtered-out)')).toHaveCount(11); // 19 and 190-199
});

test('Table loads rows while scrolling and still selects, sorts and navigates every card', async ({ page, boardRoot }) => {
  await fs.writeFile(path.join(boardRoot, cardFile(1, 150)), cardText(1, 150).replace('Card 1-150', 'Aardvark'));
  await waitUntilUnchanged(page); // A late redraw would replace the rows and drop the focus.
  await page.evaluate(() => { setActiveBoardView('table', { render: false }); return renderBoard(); });
  const rows = page.locator('.board-table-row');
  await expect(page.locator('.board-table-summary')).toHaveText(`${CARDS_PER_LIST * 2} cards`);
  expect(await rows.count()).toBeLessThan(CARDS_PER_LIST * 2);

  await rows.last().scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(100);
  await expect(page.locator('.board-table')).toHaveAttribute('aria-rowcount', String(CARDS_PER_LIST * 2 + 1));
  await expect(rows.nth(99)).toHaveAttribute('aria-rowindex', '101');

  // Selecting redraws the table; the scroll position must survive.
  const target = page.locator('.board-table-row', { hasText: 'Card 0-90' });
  await target.locator('.board-table-select-checkbox').click();
  await expect(target).toHaveClass(/is-selected/);
  await expect(target).toBeInViewport();

  await page.getByLabel('Select visible cards').click();
  await expect(page.locator('.board-table-bulk-count')).toContainText(String(CARDS_PER_LIST * 2));

  await page.locator('#boardSearchInput').press('ArrowUp');
  await expect(page.locator('.board-table-card-title-button:focus')).toHaveText('Card 1-199');
  await page.getByLabel('Sort table cards').selectOption('title-asc');
  await expect(page.locator('.board-table-card-title-button').first()).toHaveText('Aardvark');
});

test('Table arrow keys cross the loaded rows without wrapping or loading everything', async ({ page }) => {
  await page.evaluate(() => { setActiveBoardView('table', { render: false }); return renderBoard(); });
  const pressOnRow = (index, key) => page.evaluate(async ([row, pressed]) => {
    const titles = () => [...document.querySelectorAll('.board-table-card-title-button')];
    const from = titles().at(row);
    const start = titles().indexOf(from);
    from.focus({ preventScroll: true });
    from.dispatchEvent(new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true }));
    while (document.activeElement === from) await new Promise((resolve) => setTimeout(resolve, 10));
    return { moved: titles().indexOf(document.activeElement) - start, rows: titles().length };
  }, [index, key]);

  const up = await pressOnRow(2, 'ArrowUp');
  expect(up.moved).toBe(-1);
  expect(up.rows).toBeLessThan(CARDS_PER_LIST * 2);
  const down = await pressOnRow(-1, 'ArrowDown');
  expect(down.moved).toBe(1);
  expect(down.rows).toBe(up.rows + 80);
  expect(down.rows).toBeLessThan(CARDS_PER_LIST * 2);

  // Move focus away to finish keyboard alignment before testing manual scrolling.
  await page.locator('#boardSearchInput').focus();
  const rows = page.locator('.board-table-row');
  await rows.last().scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(down.rows);
  await page.locator('.board-table-card-title-button').first().press('ArrowUp');
  await expect(page.locator('.board-table-card-title-button:focus')).toHaveText('Card 1-199');
  await page.locator('.board-table-card-title-button:focus').press('ArrowDown');
  await expect(page.locator('.board-table-card-title-button:focus')).toHaveText('Card 0-0');
});

test('closing a board releases the cards it had read', async ({ page }) => {
  const remembered = await page.evaluate(async () => {
    await renderBoard();
    const before = rememberedSnapshotLists.size;
    const reading = readBoardSnapshotForRender(window.boardRoot, { includeTaskItems: true }).catch(() => {});
    await Promise.all([closeBoardTab(window.boardRoot), reading]);
    return { before, after: rememberedSnapshotLists.size };
  });
  expect(remembered.before).toBeGreaterThan(0);
  expect(remembered.after).toBe(0);
});

test('a date change that could not be saved is gone after a redraw', async ({ page, boardRoot }) => {
  test.skip(process.platform === 'win32', 'Uses a read-only folder.');
  const dates = page.locator('.list').first().getByRole('button', { name: /^Due .*Change dates/ });
  await waitUntilUnchanged(page);
  const listPath = path.join(boardRoot, LISTS[0]);
  await fs.chmod(listPath, 0o555);
  try {
    await dates.first().click();
    const failed = page.waitForEvent('pageerror');
    await page.getByRole('button', { name: 'Clear due date' }).click();
    await failed;
    await page.evaluate(() => renderBoard());
    await expect(dates).toHaveCount(CARDS_PER_LIST);
  } finally {
    await fs.chmod(listPath, 0o755);
  }
});

test.describe('with card timestamps that never change', () => {
  test.use({ freezeCardTimestamps: true });

  const firstCard = (page, list) => page.locator('.list').nth(list).locator('.card-title-button').first();
  const edit = (boardRoot, list, listName, title) => fs.writeFile(
    path.join(boardRoot, listName, path.basename(cardFile(list, 0))),
    cardText(list, 0).replace(`Card ${list}-0`, title),
  );

  test('an edit of the same size made by another program shows up', async ({ page, boardRoot }) => {
    await waitUntilUnchanged(page);
    await edit(boardRoot, 0, LISTS[0], 'Edit 0-0');
    await expect(firstCard(page, 0)).toHaveText('Edit 0-0');

    // The lists change places. Later events must still be about the right one.
    await fs.rename(path.join(boardRoot, LISTS[0]), path.join(boardRoot, 'next'));
    await fs.rename(path.join(boardRoot, LISTS[1]), path.join(boardRoot, LISTS[0]));
    await fs.rename(path.join(boardRoot, 'next'), path.join(boardRoot, LISTS[1]));
    await expect(firstCard(page, 0)).toHaveText('Card 1-0');
    await waitUntilUnchanged(page);
    await edit(boardRoot, 1, LISTS[0], 'Edit 1-0');
    await expect(firstCard(page, 0)).toHaveText('Edit 1-0');
  });

  test('a redraw shows edits in lists that are not watched reliably', async ({ app, page, boardRoot }) => {
    test.skip(process.platform !== 'linux', 'Only Linux watches each list separately.');
    // Another folder takes the place of a list, but its watcher stays with the old one.
    const listPath = path.join(boardRoot, LISTS[0]);
    await fs.cp(listPath, path.join(boardRoot, '..', 'copy'), { recursive: true });
    await fs.rename(listPath, path.join(boardRoot, '..', 'old'));
    await fs.rename(path.join(boardRoot, '..', 'copy'), listPath);
    await waitUntilUnchanged(page);
    await edit(boardRoot, 0, LISTS[0], 'Edit 0-0');
    await page.evaluate(() => renderBoard());
    await expect(firstCard(page, 0)).toHaveText('Edit 0-0');

    await page.reload(); // Watch both lists from the start again.
    await expect(page.locator('.list')).toHaveCount(LISTS.length);
    await waitUntilUnchanged(page);
    await app.evaluate(() => global.testWatchers.forEach((watcher) => {
      watcher.close();
      watcher.emit('error', new Error('Injected watcher error'));
    }));
    await edit(boardRoot, 1, LISTS[1], 'Edit 1-0');
    await page.evaluate(() => renderBoard());
    await expect(firstCard(page, 1)).toHaveText('Edit 1-0');
  });
});
