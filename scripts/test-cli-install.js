const assert = require('assert');
const fs = require('fs').promises;
const os = require('os');
const path = require('path');
const {
  CLI_WRAPPER_MARKER,
  PROFILE_BLOCK_START,
  installCliForCurrentUser,
} = require('../lib/cliInstall');

async function readFile(filePath) {
  return fs.readFile(filePath, 'utf8');
}

async function testZshInstall() {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-cli-install-zsh-'));
  const result = await installCliForCurrentUser({
    executablePath: '/Applications/Signboard.app/Contents/MacOS/Signboard',
    appPath: '/Applications/Signboard.app/Contents/Resources/app.asar',
    isPackaged: true,
    platform: 'darwin',
    shellPath: '/bin/zsh',
    homeDir,
  });

  const scriptPath = path.join(homeDir, '.local', 'bin', 'signboard');
  const profilePath = path.join(homeDir, '.zprofile');
  const script = await readFile(scriptPath);
  const profile = await readFile(profilePath);

  assert.strictEqual(result.scriptPath, scriptPath);
  assert.ok(script.includes(CLI_WRAPPER_MARKER));
  assert.ok(script.includes("/Applications/Signboard.app/Contents/MacOS/Signboard"));
  assert.ok(script.includes('ELECTRON_RUN_AS_NODE=1'));
  assert.ok(script.includes('/Applications/Signboard.app/Contents/Resources/app.asar/bin/signboard.js'));
  assert.ok(profile.includes(PROFILE_BLOCK_START));
  assert.ok(profile.includes('export PATH="$HOME/.local/bin:$PATH"'));

  const secondResult = await installCliForCurrentUser({
    executablePath: '/Applications/Signboard.app/Contents/MacOS/Signboard',
    appPath: '/Applications/Signboard.app/Contents/Resources/app.asar',
    isPackaged: true,
    platform: 'darwin',
    shellPath: '/bin/zsh',
    homeDir,
  });
  const secondProfile = await readFile(profilePath);

  assert.ok(
    secondResult.updatedProfiles.includes(profilePath) ||
    secondResult.untouchedProfiles.includes(profilePath)
  );
  assert.strictEqual(secondProfile.match(/Signboard CLI/g).length, 2);
}

async function testLinkedProfileAndWrapper() {
  if (process.platform === 'win32') return;
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-linked-profile-'));
  try {
    const profile = path.join(homeDir, '.zprofile');
    const target = path.join(homeDir, 'dotfiles', 'zprofile');
    const wrapper = path.join(homeDir, '.local', 'bin', 'signboard');
    await fs.mkdir(path.dirname(target));
    await fs.mkdir(path.dirname(wrapper), { recursive: true });
    await fs.writeFile(target, 'export ORIGINAL=1\n', { mode: 0o600 });
    await fs.symlink('dotfiles/zprofile', profile);
    await fs.symlink(path.join(homeDir, 'dotfiles', 'wrapper'), wrapper);
    const options = { homeDir, shellPath: '/bin/zsh', platform: 'darwin' };
    await installCliForCurrentUser(options);
    const updated = await readFile(target);
    assert.ok(updated.startsWith('export ORIGINAL=1\n'));
    assert.ok(updated.includes(PROFILE_BLOCK_START));
    assert.strictEqual((await fs.stat(target)).mode & 0o777, 0o600);
    const second = await installCliForCurrentUser(options);
    assert.ok(second.untouchedProfiles.includes(profile));
    assert.strictEqual(await readFile(target), updated);
    assert.strictEqual(await fs.readlink(profile), 'dotfiles/zprofile');
    assert.ok((await fs.lstat(wrapper)).isSymbolicLink());
    assert.ok((await readFile(wrapper)).includes(CLI_WRAPPER_MARKER));
  } finally {
    await fs.rm(homeDir, { recursive: true, force: true });
  }
}

async function testFishInstall() {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'signboard-cli-install-fish-'));
  await installCliForCurrentUser({
    executablePath: '/opt/Signboard/Signboard',
    appPath: '/opt/Signboard/resources/app.asar',
    isPackaged: true,
    platform: 'linux',
    shellPath: '/usr/bin/fish',
    homeDir,
  });

  const profilePath = path.join(homeDir, '.config', 'fish', 'config.fish');
  const scriptPath = path.join(homeDir, '.local', 'bin', 'signboard');
  const profile = await readFile(profilePath);
  const script = await readFile(scriptPath);

  assert.ok(profile.includes('fish_add_path "$HOME/.local/bin"'));
  assert.ok(script.includes('ELECTRON_RUN_AS_NODE=1'));
  assert.ok(script.includes('/opt/Signboard/resources/app.asar/bin/signboard.js'));
}

async function main() {
  await testZshInstall();
  await testLinkedProfileAndWrapper();
  await testFishInstall();
  console.log('CLI install tests passed.');
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
