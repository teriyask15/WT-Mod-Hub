import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function isWarThunderRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  try {
    const { stdout } = await execFileAsync(
      'tasklist',
      ['/FI', 'IMAGENAME eq aces.exe', '/NH'],
      { windowsHide: true, timeout: 4000 },
    );
    return /aces\.exe/i.test(stdout);
  } catch {
    return false;
  }
}
