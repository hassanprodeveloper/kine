import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// M6: no animation libraries (framer-motion, react-spring, gsap, motion). CSS only.
const BANNED = /^(framer-motion|react-spring|@react-spring\/.*|gsap|motion|animejs|lottie-web|lottie-react)$/;

test('M6 no animation library is a dependency of the desktop app or the workspace', () => {
  for (const file of ['package.json', '../../package.json']) {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')) as Record<string, Record<string, string> | undefined>;
    const deps = Object.keys({ ...pkg['dependencies'], ...pkg['devDependencies'] });
    expect(deps.filter((d) => BANNED.test(d)), file).toEqual([]);
  }
});
