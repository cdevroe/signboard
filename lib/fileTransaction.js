const fs = require('fs').promises;
const path = require('path');
const { AsyncLocalStorage } = require('node:async_hooks');

const transactionScope = new AsyncLocalStorage();

const STALE_LOCK_GRACE_MS = 30000;
const SHARING_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRYABLE_LOCK_CODES = new Set(['EEXIST', 'ENOENT', ...SHARING_ERRORS]);
const RELEASE_DELAYS_MS = [25, 75, 150, 300];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
};

function sameFile(left, right) {
  return left.ino !== 0n && left.ino === right.ino && left.dev === right.dev;
}

async function removeStaleLock(lockPath) {
  // A second contender may retire a stale reaper and take its place while
  // the first is checking the PID. Read and validate the same entry.
  const handle = await fs.open(lockPath, 'r');
  try {
    const stat = await handle.stat({ bigint: true });
    const owner = Number((await handle.readFile('utf8')).trim());
    const expired = !owner && Date.now() - Number(stat.mtimeMs) > STALE_LOCK_GRACE_MS;
    if (!expired && !(owner > 0 && !alive(owner))) return;
    const current = await fs.lstat(lockPath, { bigint: true });
    if (sameFile(stat, current) && stat.mtimeNs === current.mtimeNs) await fs.unlink(lockPath);
  } finally {
    await handle.close();
  }
}

// Check the open handle before every unlink, including the first. A path
// can be reused by another transaction in the same process.
async function releaseLock(handle, lockPath) {
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const owned = await handle.stat({ bigint: true });
        const current = await fs.lstat(lockPath, { bigint: true });
        if (!owned.ino) throw new Error('unknown file identity');
        if (!sameFile(owned, current)) {
          // The original may have moved with its parent directory.
          await handle.truncate(0);
          return;
        }
        await fs.unlink(lockPath);
        return;
      } catch (error) {
        if (error.code === 'ENOENT') {
          await handle.truncate(0).catch(() => {});
          return;
        }
        if (!SHARING_ERRORS.has(error.code) || attempt >= RELEASE_DELAYS_MS.length) throw error;
        await pause(RELEASE_DELAYS_MS[attempt]);
      }
    }
  } catch (error) {
    // The action may already have committed. Preserve its result and let
    // normal ownerless-lock recovery work while the MCP server stays alive.
    const cleared = await handle.truncate(0).then(() => true, () => false);
    const kind = lockPath.endsWith('.reap') ? 'reaper' : 'transaction';
    console.warn(`Signboard ${kind} lock cleanup failed (${error.code || 'unknown'}). ${cleared ? 'Owner cleared.' : 'Could not clear owner.'}`);
  } finally {
    await handle.close().catch(() => {});
  }
}

// Cooperating desktop/CLI/TUI writers serialize read-modify-write operations.
// Atomic replacement alone cannot protect a read from a concurrent writer.
async function withFileTransaction(filePath, action, { timeoutMs = 10000, createDirectory = true } = {}) {
  const lock = `${path.resolve(filePath)}.sb-lock`;
  // A read-modify-write may call a helper that locks the same file again.
  // Only reuse live locks in this call chain, never a concurrent writer's lock.
  const parent = transactionScope.getStore();
  for (let owner = parent; owner; owner = owner.parent) {
    if (owner.active && owner.lock === lock) return action();
  }
  const reapLock = `${lock}.reap`;
  if (createDirectory) await fs.mkdir(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  let handle;
  while (!handle) {
    try {
      handle = await fs.open(lock, 'wx', 0o600);
      await handle.writeFile(String(process.pid));
    } catch (error) {
      if (handle) {
        await releaseLock(handle, lock);
        handle = null;
      }
      const retryableAcquire = error && (
        error.code === 'EEXIST'
        || (process.platform === 'win32' && SHARING_ERRORS.has(error.code))
      );
      if (!retryableAcquire) throw error;
      // Only one contender may recover a dead owner's lock at a time.
      let reaper;
      try {
        reaper = await fs.open(reapLock, 'wx', 0o600);
        await reaper.writeFile(String(process.pid));
        await removeStaleLock(lock);
      } catch (failure) {
        if (failure && failure.code === 'EEXIST') {
          try {
            await removeStaleLock(reapLock);
          } catch (reapRecoveryError) {
            if (!reapRecoveryError || !RETRYABLE_LOCK_CODES.has(reapRecoveryError.code)) {
              throw reapRecoveryError;
            }
          }
        } else if (!failure || !RETRYABLE_LOCK_CODES.has(failure.code)) {
          throw failure;
        }
      } finally {
        if (reaper) await releaseLock(reaper, reapLock);
      }
      if (Date.now() >= deadline) throw new Error(`Another Signboard process is saving ${path.basename(filePath)}. Retry shortly.`);
      await pause(15 + Math.floor(Math.random() * 20));
    }
  }
  const owner = { lock, parent, active: true };
  try {
    return await transactionScope.run(owner, action);
  } finally {
    owner.active = false;
    await releaseLock(handle, lock);
  }
}

// Lock above the list directories before acquiring individual file locks.
// A card lock alone moves with its directory and cannot protect a rename.
function withBoardMutation(boardRoot, action) {
  return withFileTransaction(path.join(boardRoot, '.signboard-mutation'), action, { createDirectory: false });
}

function withCardTransaction(filePath, action, options = {}) {
  const list = path.dirname(path.resolve(filePath));
  const run = () => withFileTransaction(filePath, action, { createDirectory: false });
  // Standalone Markdown files need only their own lock. Board callers can
  // supply the root explicitly for nonstandard lists and nested archives.
  const standardList = /^(?:[0-9]+-|XXX-Archive$)/.test(path.basename(list));
  const boardRoot = options.boardRoot || (standardList ? path.dirname(list) : null);
  return boardRoot ? withBoardMutation(boardRoot, run) : run();
}

module.exports = { withFileTransaction, withBoardMutation, withCardTransaction };
