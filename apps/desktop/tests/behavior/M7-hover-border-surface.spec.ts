import { expect, test } from '@playwright/test';

// M1/M7: hover changes the surface (color and background only), 120 ms ease-out; no scale, lift or glow.
test('M7 kit button hover changes its background through a 120 ms background-color transition, with no transform', async ({ page }) => {
  await page.goto('/?fixture=ui-dialog');
  const button = page.getByRole('button', { name: 'Approve scene' });
  await expect(button).toHaveAttribute('data-variant', 'primary');
  const read = () =>
    button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        property: cs.transitionProperty,
        duration: cs.transitionDuration,
        timing: cs.transitionTimingFunction,
        transform: cs.transform,
        boxShadow: cs.boxShadow,
        background: cs.backgroundColor,
      };
    });
  // The resolved colours of the primary button's rest and hover tokens.
  const tokens = await page.evaluate(() => {
    const probe = document.createElement('i');
    document.body.append(probe);
    const rgb = (v: string): string => {
      probe.style.backgroundColor = `var(${v})`;
      return getComputedStyle(probe).backgroundColor;
    };
    const out = { brand: rgb('--brand'), hover: rgb('--brand-hover') };
    probe.remove();
    return out;
  });
  expect(tokens.brand).not.toBe(tokens.hover);

  const rest = await read();
  expect(rest.background).toBe(tokens.brand);
  expect(rest.property).toContain('background-color');
  expect(rest.duration.split(', ')[0]).toBe('0.12s');
  expect(rest.transform).toBe('none');

  await button.hover();
  // Wait past the 120 ms transition, then read the settled hover state.
  await expect.poll(async () => (await read()).background).not.toBe(rest.background);
  const hovered = await read();
  expect(hovered.transform).toBe('none');
  expect(hovered.boxShadow).toBe(rest.boxShadow);
});
