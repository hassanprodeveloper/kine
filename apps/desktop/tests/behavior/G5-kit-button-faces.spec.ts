import { expect, test, type Page } from '@playwright/test';

// G5 / WCAG AA (docs/spec/17-desktop-ux.md:157) on the kit button faces (U0-T09 D1, D2).
type Probe = { text: [number, number, number]; face: [number, number, number]; faceRaw: string; token: string };

const probe = (page: Page, theme: 'dark' | 'light', name: string): Promise<Probe> =>
  page.evaluate(
    ([t, n]) => {
      // The kit Button fades its face over 120 ms; read the settled value, not a mid-fade one.
      const still = document.createElement('style');
      still.textContent = '*{transition:none!important}';
      document.head.appendChild(still);
      document.documentElement.setAttribute('data-theme', t);
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === n);
      if (btn === undefined) throw new Error(`no button ${n}`);
      const cs = getComputedStyle(btn);
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (ctx === null) throw new Error('no canvas');
      const rgb = (c: string): [number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
      };
      const tokenProbe = document.createElement('div');
      tokenProbe.style.backgroundColor = 'var(--surface-field)';
      document.body.appendChild(tokenProbe);
      const token = getComputedStyle(tokenProbe).backgroundColor;
      tokenProbe.remove();
      return { text: rgb(cs.color), face: rgb(cs.backgroundColor), faceRaw: cs.backgroundColor, token };
    },
    [theme, name] as const,
  );

const lum = (c: [number, number, number]): number => {
  const f = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (f[0] ?? 0) + 0.7152 * (f[1] ?? 0) + 0.0722 * (f[2] ?? 0);
};
const contrast = (a: [number, number, number], b: [number, number, number]): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

test('G5 kit: dark Danger button text is at least 4.5:1 on its fill', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Danger', exact: true }).waitFor();
  const p = await probe(page, 'dark', 'Danger');
  expect(contrast(p.text, p.face)).toBeGreaterThanOrEqual(4.5);
});

test('G5 kit: light Danger button text is at least 4.5:1 on its fill', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Danger', exact: true }).waitFor();
  const p = await probe(page, 'light', 'Danger');
  expect(contrast(p.text, p.face)).toBeGreaterThanOrEqual(4.5);
});

test('G5 kit: light Secondary face is not the field grey; dark keeps it', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Secondary', exact: true }).waitFor();
  const light = await probe(page, 'light', 'Secondary');
  expect(light.faceRaw).not.toBe(light.token);
  expect(contrast(light.text, light.face)).toBeGreaterThanOrEqual(4.5);
  const dark = await probe(page, 'dark', 'Secondary');
  expect(dark.faceRaw).toBe(dark.token);
});

test('G5 kit: dark disabled Danger is not filled; light toggle face is not the field grey', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Danger', exact: true }).waitFor();
  const dis = await probe(page, 'dark', 'Disabled danger');
  expect(dis.faceRaw).toBe('rgba(0, 0, 0, 0)');
  const tog = await probe(page, 'light', 'Close-up');
  expect(tog.faceRaw).not.toBe(tog.token);
});
