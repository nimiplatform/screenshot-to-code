import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = fileURLToPath(new URL('../backend/', import.meta.url));
function run(command, args) {
  const result = spawnSync(command, args, { cwd: backend, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.GITHUB_ACTIONS !== 'true') {
  run('poetry', ['run', 'pytest']);
} else {
  // Both managed target runners ship CPython 3.12 in the hosted tool cache.
  const cache = join(process.env.RUNNER_TOOL_CACHE, 'Python');
  const version = readdirSync(cache).filter(name => /^3\.12\.\d+$/.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
  if (!version) throw new Error('The release runner needs Python 3.12 to test backend/poetry.lock.');
  const windows = process.platform === 'win32';
  const interpreter = join(cache, version, process.arch, windows ? 'python.exe' : 'bin/python3');
  const tools = mkdtempSync(join(process.env.RUNNER_TEMP, 's2c-poetry-'));
  run(interpreter, ['-m', 'venv', tools]);
  const python = join(tools, windows ? 'Scripts/python.exe' : 'bin/python');
  run(python, ['-m', 'pip', 'install', 'poetry==2.5.2']);
  run(python, ['-m', 'poetry', 'env', 'use', interpreter]);
  run(python, ['-m', 'poetry', 'install', '--no-interaction']);
  run(python, ['-m', 'poetry', 'run', 'pytest']);
}
