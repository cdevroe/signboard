const fs = require('fs').promises;
const path = require('path');
const { mapFileReads } = require('./fileReadQueue');

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function resolveCanonicalRoots(allowedRoots) {
  const roots = Array.isArray(allowedRoots) ? allowedRoots : [];
  const resolved = await Promise.all(roots.map((root) => fs.realpath(root).catch(() => null)));
  return resolved.filter(Boolean);
}

// Resolve the nearest existing ancestor for new files/directories as well as
// existing targets. A dangling symlink must never be mistaken for a new path.
async function canonicalPath(candidate) {
  const absolute = path.resolve(candidate);
  try {
    return await fs.realpath(absolute);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const entry = await fs.lstat(absolute).catch((statError) => {
      if (statError.code !== 'ENOENT') throw statError;
      return null;
    });
    if (entry) throw new Error('Unresolved symbolic link in path.');
    const parent = path.dirname(absolute);
    if (parent === absolute) throw error;
    return path.join(await canonicalPath(parent), path.basename(absolute));
  }
}

async function assertAllowedPath(allowedRoots, candidate, label = 'Path', preResolvedRoots = null) {
  const roots = Array.isArray(preResolvedRoots)
    ? preResolvedRoots
    : await resolveCanonicalRoots(allowedRoots);
  const resolved = await canonicalPath(candidate);
  if (!roots.some((root) => isInside(root, resolved))) {
    throw new Error(`${label} is outside SIGNBOARD_MCP_ALLOWED_ROOTS.`);
  }
  return resolved;
}

// Bulk import/archive operations may follow known nested files. Validate links
// before entering shared helpers, including links in otherwise hidden folders.
async function assertAllowedTree(allowedRoots, root, seen = new Set(), preResolvedRoots = null) {
  const roots = Array.isArray(preResolvedRoots)
    ? preResolvedRoots
    : await resolveCanonicalRoots(allowedRoots);
  let level = [root];

  while (level.length > 0) {
    const nextLevel = [];
    await mapFileReads(level, async (currentPath) => {
      const resolved = await assertAllowedPath(allowedRoots, currentPath, 'Path', roots);
      if (seen.has(resolved)) {
        return;
      }
      seen.add(resolved);

      let stat;
      try {
        stat = await fs.stat(currentPath);
      } catch (error) {
        if (error && error.code === 'ENOENT') {
          return;
        }
        throw error;
      }
      if (!stat.isDirectory()) {
        return;
      }

      const entries = await fs.readdir(currentPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isSymbolicLink() || entry.isDirectory()) {
          nextLevel.push(path.join(currentPath, entry.name));
        }
      }
    });
    level = nextLevel;
  }
}

module.exports = {
  assertAllowedPath,
  assertAllowedTree,
  canonicalPath,
  isInside,
  resolveCanonicalRoots,
};
