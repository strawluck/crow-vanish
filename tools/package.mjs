// Builds crow-vanish.zip containing just the extension/ folder (ready for
// "Load unpacked" after unzipping, or for a GitHub Release asset).
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

rmSync('crow-vanish.zip', { force: true });
execFileSync('zip', ['-r', '-X', '../crow-vanish.zip', '.', '-x', '.*', '-x', '*/.*'], {
  cwd: 'extension',
  stdio: 'inherit',
});
console.log('Wrote crow-vanish.zip');
