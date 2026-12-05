import { expect, test } from '@playwright/test';

// M8 on the kit: the Modal and its Dialog appear at their final state in the first frame, with no transition or animation.
test('M8 kit: the spike Modal and Dialog are instant', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Open dialog' }).waitFor();
  const state = await page.evaluate(async () => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === 'Open dialog') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return ['.react-aria-ModalOverlay', '.react-aria-Modal', '.react-aria-Dialog'].map((s) => {
      const el = document.querySelector(s);
      if (el === null) return { s, present: false, opacity: '', still: false };
      const cs = getComputedStyle(el);
      const still =
        cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0) &&
        cs.animationName.split(',').every((n) => n.trim() === 'none') &&
        el.getAnimations().length === 0;
      return { s, present: true, opacity: cs.opacity, still };
    });
  });
  for (const r of state) expect(r, r.s).toEqual({ s: r.s, present: true, opacity: '1', still: true });
  await expect(page.getByRole('dialog')).toBeVisible();
});
