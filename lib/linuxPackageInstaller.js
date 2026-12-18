const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const fsPromises = fs.promises;
const path = require('path');

function isPacmanPackagePath(filePath) {
  return path.extname(String(filePath || '')).toLowerCase() === '.pacman';
}

function defaultCommandRunner(command, args) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function defaultAsyncCommandRunner(command, args) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => { stdout += chunk; });
    }
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => { stderr += chunk; });
    }
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      resolve({ error, status: null, stdout, stderr });
    });
    child.on('close', (status) => {
      if (settled) return;
      settled = true;
      resolve({ status, stdout, stderr });
    });
  });
}

function formatCheckedCommandResult(command, result) {
  if (result && result.error) {
    throw result.error;
  }
  const exitCode = Number.isInteger(result?.status) ? result.status : 1;
  if (exitCode !== 0) {
    const detail = String(result?.stderr || result?.stdout || '').trim();
    const error = new Error(`Command ${command} exited with code ${exitCode}${detail ? `: ${detail}` : ''}`);
    error.exitCode = exitCode;
    error.command = command;
    throw error;
  }
  return result;
}

function runCheckedCommand(command, args, commandRunner = defaultCommandRunner) {
  return formatCheckedCommandResult(command, commandRunner(command, args));
}

async function runCheckedCommandAsync(command, args, commandRunner = defaultAsyncCommandRunner) {
  const result = await commandRunner(command, args);
  return formatCheckedCommandResult(command, result);
}

function validatePacmanPackageWithSystem(filePath, commandRunner = defaultCommandRunner) {
  const resolvedPath = path.resolve(String(filePath || ''));
  if (!isPacmanPackagePath(resolvedPath) || !fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
    throw new Error('The downloaded Arch package is missing or has an invalid filename.');
  }
  runCheckedCommand('pacman', ['-Qp', resolvedPath], commandRunner);
  return resolvedPath;
}

async function validatePacmanPackageWithSystemAsync(filePath, commandRunner = defaultAsyncCommandRunner) {
  const resolvedPath = path.resolve(String(filePath || ''));
  if (!isPacmanPackagePath(resolvedPath)) {
    throw new Error('The downloaded Arch package is missing or has an invalid filename.');
  }
  let stats = null;
  try {
    stats = await fsPromises.stat(resolvedPath);
  } catch {
    stats = null;
  }
  if (!stats || !stats.isFile()) {
    throw new Error('The downloaded Arch package is missing or has an invalid filename.');
  }
  await runCheckedCommandAsync('pacman', ['-Qp', resolvedPath], commandRunner);
  return resolvedPath;
}

function installPacmanPackage(filePath, commandRunner = defaultCommandRunner) {
  const resolvedPath = validatePacmanPackageWithSystem(filePath, commandRunner);
  // Deliberately use only `pacman -U`. Never refresh package databases with
  // `pacman -Sy`, which can create an unsupported partial-upgrade state.
  runCheckedCommand('pkexec', ['pacman', '-U', '--noconfirm', resolvedPath], commandRunner);
  return { ok: true, packagePath: resolvedPath };
}

async function installPacmanPackageAsync(filePath, commandRunner = defaultAsyncCommandRunner) {
  const resolvedPath = await validatePacmanPackageWithSystemAsync(filePath, commandRunner);
  // Deliberately use only `pacman -U`. Never refresh package databases with
  // `pacman -Sy`, which can create an unsupported partial-upgrade state.
  await runCheckedCommandAsync('pkexec', ['pacman', '-U', '--noconfirm', resolvedPath], commandRunner);
  return { ok: true, packagePath: resolvedPath };
}

module.exports = {
  defaultAsyncCommandRunner,
  defaultCommandRunner,
  installPacmanPackage,
  installPacmanPackageAsync,
  isPacmanPackagePath,
  runCheckedCommand,
  runCheckedCommandAsync,
  validatePacmanPackageWithSystem,
  validatePacmanPackageWithSystemAsync,
};
