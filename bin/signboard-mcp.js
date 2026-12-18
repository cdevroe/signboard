#!/usr/bin/env node

const fs = require('fs').promises;
const path = require('path');
const packageJson = require('../package.json');
const {
  OPEN_BOARDS_STATE_FILE,
  TRUSTED_BOARD_ROOTS_FILE,
  getDefaultDesktopUserDataDir,
  readDesktopOpenBoardsState,
  readDesktopTrustedBoardRoots,
} = require('../lib/boardDiscovery');
const { startSignboardMcpServer } = require('../lib/mcpServer');

async function statSignature(filePath) {
  try {
    const stats = await fs.stat(filePath);
    return `${stats.mtimeMs}:${stats.size}`;
  } catch {
    return 'missing';
  }
}

async function runMcpServer() {
  const userDataDir = getDefaultDesktopUserDataDir();
  const trustedPath = userDataDir ? path.join(userDataDir, TRUSTED_BOARD_ROOTS_FILE) : '';
  const openBoardsPath = userDataDir ? path.join(userDataDir, OPEN_BOARDS_STATE_FILE) : '';

  let lastTrustedSig = trustedPath ? await statSignature(trustedPath) : '';
  let lastOpenSig = openBoardsPath ? await statSignature(openBoardsPath) : '';
  let [trustedBoardRoots, desktopOpenBoardsState] = await Promise.all([
    readDesktopTrustedBoardRoots(),
    readDesktopOpenBoardsState(),
  ]);

  const refreshDesktopState = async () => {
    if (!userDataDir) {
      return { trustedBoardRoots, desktopOpenBoardsState };
    }
    const [nextTrustedSig, nextOpenSig] = await Promise.all([
      statSignature(trustedPath),
      statSignature(openBoardsPath),
    ]);
    if (nextTrustedSig !== lastTrustedSig) {
      trustedBoardRoots = await readDesktopTrustedBoardRoots();
      lastTrustedSig = nextTrustedSig;
    }
    if (nextOpenSig !== lastOpenSig) {
      desktopOpenBoardsState = await readDesktopOpenBoardsState();
      lastOpenSig = nextOpenSig;
    }
    return { trustedBoardRoots, desktopOpenBoardsState };
  };

  await startSignboardMcpServer({
    appVersion: packageJson.version,
    trustedBoardRoots,
    desktopOpenBoardsState,
    refreshDesktopState,
  });
}

if (require.main === module) {
  runMcpServer().catch((error) => {
    console.error(error && error.stack ? error.stack : String(error));
    process.exit(1);
  });
}

module.exports = {
  runMcpServer,
};
