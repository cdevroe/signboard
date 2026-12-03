const fs = require('fs').promises;
const path = require('path');
const { randomUUID } = require('crypto');

const WINDOWS_RETRYABLE_FS_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const WINDOWS_RETRY_DELAYS_MS = [25, 75, 150, 300];
const BEST_EFFORT_CHMOD_CODES = new Set(['EPERM', 'ENOSYS', 'ENOTSUP', 'EINVAL']);

async function renameWithWindowsRetry(fromPath, toPath, platform = process.platform) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fs.rename(fromPath, toPath);
    } catch (error) {
      const retryable = platform === 'win32'
        && error
        && WINDOWS_RETRYABLE_FS_CODES.has(error.code)
        && attempt < WINDOWS_RETRY_DELAYS_MS.length;
      if (!retryable) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, WINDOWS_RETRY_DELAYS_MS[attempt]));
    }
  }
}

async function syncDirectory(directoryPath) {
  if (process.platform === 'win32') {
    return;
  }

  let directoryHandle = null;

  try {
    directoryHandle = await fs.open(directoryPath, 'r');
    await directoryHandle.sync();
  } catch {
    // Directory fsync is best-effort and is not supported on every platform.
  } finally {
    if (directoryHandle) {
      await directoryHandle.close().catch(() => {});
    }
  }
}

async function atomicWriteFile(filePath, data, options = {}) {
  const resolvedPath = path.resolve(filePath);
  const directoryPath = path.dirname(resolvedPath);
  const baseName = path.basename(resolvedPath);
  const encoding = typeof options === 'string'
    ? options
    : (options && options.encoding) || undefined;
  const shouldSyncDir = typeof options === 'object' && options !== null && options.syncDir === false
    ? false
    : true;
  const tempPath = path.join(
    directoryPath,
    `.${baseName}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  );
  let fileHandle = null;
  let shouldCleanupTemp = true;

  await fs.mkdir(directoryPath, { recursive: true });

  let mode = 0o666 & ~process.umask();
  if (process.platform !== 'win32') {
    try {
      const existing = await fs.stat(resolvedPath);
      mode = existing.mode & 0o777;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  try {
    fileHandle = await fs.open(tempPath, 'wx', 0o600);
    await fileHandle.writeFile(data, encoding ? { encoding } : undefined);
    if (process.platform !== 'win32') {
      try {
        await fileHandle.chmod(mode);
      } catch (error) {
        if (!error || !BEST_EFFORT_CHMOD_CODES.has(error.code)) {
          throw error;
        }
      }
    }
    await fileHandle.sync();
    await fileHandle.close();
    fileHandle = null;

    await renameWithWindowsRetry(tempPath, resolvedPath);
    shouldCleanupTemp = false;
    if (shouldSyncDir) {
      await syncDirectory(directoryPath);
    }
  } finally {
    if (fileHandle) {
      await fileHandle.close().catch(() => {});
    }

    if (shouldCleanupTemp) {
      await fs.unlink(tempPath).catch(() => {});
    }
  }
}

module.exports = {
  atomicWriteFile,
  renameWithWindowsRetry,
  syncDirectory,
};
