const path = require('path');

const MCP_ENTRY_RELATIVE_PATH = path.join('bin', 'signboard-mcp.js');

function buildMcpConfigTemplate({
  executablePath,
  appPath,
  allowedRoots,
  desktopUserDataDir,
  readOnly = false,
} = {}) {
  const rawExecutablePath = String(executablePath || '').trim();
  const rawAppPath = String(appPath || '').trim();

  if (!rawExecutablePath || !rawAppPath) {
    throw new Error('MCP launch config requires executablePath and appPath.');
  }

  const command = path.resolve(rawExecutablePath);
  const resolvedAppPath = path.resolve(rawAppPath);

  const normalizedAllowedRoots = Array.isArray(allowedRoots)
    ? allowedRoots.map((entry) => String(entry || '').trim()).filter(Boolean).join(path.delimiter)
    : String(allowedRoots || '');

  const env = {
    ELECTRON_RUN_AS_NODE: '1',
    SIGNBOARD_MCP_READ_ONLY: readOnly ? 'true' : 'false',
  };
  const normalizedUserDataDir = String(desktopUserDataDir || '').trim();
  if (normalizedAllowedRoots || !normalizedUserDataDir) {
    env.SIGNBOARD_MCP_ALLOWED_ROOTS = normalizedAllowedRoots;
  }
  if (normalizedUserDataDir) {
    env.SIGNBOARD_DESKTOP_USER_DATA_DIR = path.resolve(normalizedUserDataDir);
  }

  return {
    mcpServers: {
      signboard: {
        command,
        args: [path.join(resolvedAppPath, MCP_ENTRY_RELATIVE_PATH)],
        env,
      },
    },
  };
}

module.exports = {
  MCP_ENTRY_RELATIVE_PATH,
  buildMcpConfigTemplate,
};
