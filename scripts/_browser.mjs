import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

export function outDir(fallbackName = 'shots-v5') {
  const dir = process.env.OUT || path.resolve(process.cwd(), '..', '..', fallbackName);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function launchBrowser() {
  const isLinuxChrome = fs.existsSync('/usr/bin/google-chrome');
  return chromium.launch({
    ...(isLinuxChrome ? { executablePath: '/usr/bin/google-chrome' } : {}),
    args: isLinuxChrome
      ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
      : ['--ignore-gpu-blocklist'],
  });
}
