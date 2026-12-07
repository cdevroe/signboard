const fs = require('fs').promises;
const path = require('path');

const STALE_LOCK_GRACE_MS = 30000;
const RETRYABLE_LOCK_CODES = new Set(['EEXIST', 'ENOENT', 'EPERM', 'EACCES', 'EBUSY']);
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
      const retryableAcquire = error && (
        error.code === 'EEXIST'
        || (process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code))
      );
      if (!retryableAcquire) {
        if (handle) {
          await handle.close().catch(() => {});
          await fs.unlink(lock).catch(() => {});
        }
        throw error;
      }
      if (handle) {
        await handle.close().catch(() => {});
        handle = null;
      }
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
        if (reaper) {
          await reaper.close().catch(() => {});
          await fs.unlink(reapLock).catch(() => {});
        }
      }
      if (Date.now() >= deadline) throw new Error(`Another Signboard process is saving ${path.basename(filePath)}. Retry shortly.`);
      await pause(15 + Math.floor(Math.random() * 20));
    }
  }
  try {
    return await action();
  } finally {
    await handle.close().catch(() => {});
    await fs.unlink(lock).catch(() => {});
  }
}

module.exports = { withFileTransaction };
