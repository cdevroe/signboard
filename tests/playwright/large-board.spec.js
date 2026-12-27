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

const test = base.extend({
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
  page: async ({ boardRoot }, use) => {
    const userDataDir = path.join(path.dirname(boardRoot), 'profile');
    await fs.mkdir(userDataDir);
    await fs.writeFile(path.join(userDataDir, 'trusted-board-roots.json'), JSON.stringify([boardRoot]));
    const virtualDisplay = process.platform === 'linux' && process.env.SIGNBOARD_PLAYWRIGHT_VIRTUAL_DESKTOP === '1';
    const app = await electron.launch({
      executablePath: require('electron'),
      args: [...(virtualDisplay ? ['--ozone-platform=x11'] : []), '.'],
      cwd: path.resolve(__dirname, '../..'),
      env: { ...process.env, SIGNBOARD_USER_DATA_DIR: userDataDir, SIGNBOARD_TEST_DISABLE_FAVICON_FETCH: '1' },
    });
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
    await app.close();
  },
});

// Cards written moments ago are read again on every redraw. Get past that.
async function waitUntilUnchanged(page) {
  await page.waitForTimeout(2600);
  await page.evaluate(() => renderBoard());
}

test('search and keyboard navigation reach cards that start off screen', async ({ page }) => {
  await page.locator('#boardSearchInput').fill('0-19');
  await page.locator('#boardSearchInput').press('ArrowUp');
  await expect(page.locator('.card-title-button:focus')).toHaveText('Card 0-199');
  await expect(page.locator('.card-title-button:focus')).toBeInViewport();
  await expect(page.locator('.card:not(.card-filtered-out)')).toHaveCount(11); // 19 and 190-199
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
