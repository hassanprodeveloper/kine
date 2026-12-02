// Run from apps/desktop: node --test tests/visual/statusbar-text.test.mjs (synthetic pages, no server).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { compareItems, readItems, statusbarScreens } from './statusbar-text.mjs';

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

const bar = (items, right) =>
  `<div class="k-statusbar">${items.map((t) => `<span class="k-statusbar__item"><span class="k-dot"></span>${t}</span>`).join('')}<span class="k-statusbar__spacer"></span>${right.map((t) => `<span>${t}</span>`).join('')}</div>`;

async function read(html) {
  const page = await browser.newPage();
  await page.setContent(html);
  const items = await readItems(page);
  await page.close();
  return items;
}

test('reads the items in DOM order: left items, then the items after the spacer', async () => {
  assert.deepEqual(await read(bar(['Claude Code', 'Kling: paused'], ['412 GB free', '1 generation running'])), ['Claude Code', 'Kling: paused', '412 GB free', '1 generation running']);
});

test('a page without a status bar has no items', async () => {
  assert.deepEqual(await read('<div></div>'), []);
});

test('equal items pass; a changed, missing, extra or reordered item fails', () => {
  const want = ['Claude Code', '412 GB free', '1 generation running'];
  assert.deepEqual(compareItems(want, want), []);
  assert.equal(compareItems(['Claude Code', '412 GB free', '2 generations running'], want).length, 1);
  assert.equal(compareItems(['Claude Code', '412 GB free'], want).length, 1);
  assert.equal(compareItems([...want, 'extra'], want).length, 1);
  assert.ok(compareItems(['Claude Code', '1 generation running', '412 GB free'], want).length > 0);
});

test('the screen list is the set of files in statusbar/', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-sb-'));
  fs.writeFileSync(path.join(dir, 'b.txt'), 'x\n');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x\n');
  assert.deepEqual(statusbarScreens(dir), ['a', 'b']);
  fs.rmSync(dir, { recursive: true, force: true });
});
