const fs = require('fs').promises;
const path = require('path');

const STALE_LOCK_GRACE_MS = 30000;
const SHARING_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRYABLE_LOCK_CODES = new Set(['EEXIST', 'ENOENT', ...SHARING_ERRORS]);
const RELEASE_DELAYS_MS = [25, 75, 150, 300];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
};

async function isStaleLockFile(lockPath) {
  const raw = await fs.readFile(lockPath, 'utf8');
  const owner = Number(String(raw || '').trim());
  const stat = await fs.stat(lockPath);
  return (owner > 0 && !alive(owner)) || (!owner && Date.now() - stat.mtimeMs > STALE_LOCK_GRACE_MS);
}

// Keep the original handle until cleanup ends. A delayed retry must not
// remove a replacement lock, even one created by another call in this PID.
async function releaseLock(handle, lockPath) {
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        if (attempt) {
          const owned = await handle.stat({ bigint: true });
          const current = await fs.lstat(lockPath, { bigint: true });
          if (!owned.ino) throw new Error('unknown file identity');
          if (owned.ino !== current.ino || owned.dev !== current.dev) return;
        }
        await fs.unlink(lockPath);
        return;
      } catch (error) {
        if (error.code === 'ENOENT') return;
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
        if (await isStaleLockFile(lock)) {
          await fs.unlink(lock);
        }
      } catch (failure) {
        if (failure && failure.code === 'EEXIST') {
          try {
            if (await isStaleLockFile(reapLock)) {
              await fs.unlink(reapLock);
            }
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
  try {
    return await action();
  } finally {
    await releaseLock(handle, lock);
  }
}

module.exports = { withFileTransaction };
