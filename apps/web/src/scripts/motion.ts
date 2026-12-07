// Small, dependency-free motion layer: headroom nav, scroll reveal, count-up, scene demo.
// All of it is skipped (content shows in its final state) when the visitor prefers reduced motion.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Timecode: scroll position scrubs a 2-hour runtime at 24 fps (decorative, aria-hidden).
const tc = document.querySelector<HTMLElement>('[data-tc] b');
if (tc) {
  const pad = (n: number) => String(n).padStart(2, '0');
  let queued = false;
  const paint = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    const f = Math.round(p * 7200 * 24);
    tc.textContent = `${pad(Math.floor(f / 86400))}:${pad(Math.floor(f / 1440) % 60)}:${pad(Math.floor(f / 24) % 60)}:${pad(f % 24)}`;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  paint();
}

// Scroll reveal (hidden start state exists only when <html class="reveal-ready">, set in <head> if motion is allowed)
const reveal = document.querySelectorAll<HTMLElement>('[data-reveal]');
if (reduce || !('IntersectionObserver' in window)) {
  reveal.forEach((el) => el.setAttribute('data-revealed', ''));
} else {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).setAttribute('data-revealed', '');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
  );
  reveal.forEach((el) => io.observe(el));
}

// Count-up (final number is in the HTML, so it reads correctly without JS)
document.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
  const end = Number(el.dataset['count']);
  if (reduce || !Number.isFinite(end) || !('IntersectionObserver' in window)) return;
  el.textContent = '0';
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries[0]?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const dur = 900;
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / dur);
        el.textContent = String(Math.round(end * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    { threshold: 0.6 },
  );
  io.observe(el);
});

// Scene demo: Not generated → Generating → Ready → Approved. Plays when visible, repeats twice, then rests on the final
// state; Stop/Replay satisfies "pause any motion longer than 5 s". Illustrative only.
const demo = document.querySelector<HTMLElement>('[data-demo]');
if (demo) {
  const cards = [...demo.querySelectorAll<HTMLElement>('.sc')];
  const label: Record<string, string> = { idle: 'Not generated', generating: 'Generating', ready: 'Ready', approved: 'Approved' };
  const status = demo.querySelector<HTMLElement>('[data-approved]');
  const gen = demo.querySelector<HTMLButtonElement>('[data-act="gen"]');
  const app = demo.querySelector<HTMLButtonElement>('[data-act="approve"]');
  const toggle = demo.querySelector<HTMLButtonElement>('[data-act="toggle"]');
  let timers: number[] = [];
  let plays = 0;
  let running = false;

  const set = (c: HTMLElement, state: string, time?: string) => {
    c.dataset['state'] = state;
    const chip = c.querySelector<HTMLElement>('.chip');
    if (chip) chip.textContent = label[state] ?? state;
    const t = c.querySelector<HTMLElement>('.time');
    if (t) t.textContent = time ?? '';
  };
  const bar = (c: HTMLElement, ms: number) => {
    const i = c.querySelector<HTMLElement>('.bar i');
    if (!i) return;
    i.style.transition = ms ? `transform ${ms}ms linear` : 'none';
    i.style.transform = ms ? 'scaleX(1)' : 'scaleX(0)';
  };
  const count = () => {
    const n = cards.filter((c) => c.dataset['state'] === 'approved').length;
    if (status) status.textContent = `${n} of ${cards.length} approved`;
    demo.dataset['scene'] = n === cards.length ? 'approved' : cards.some((c) => c.dataset['state'] !== 'idle') ? 'working' : 'idle';
    const chip = demo.querySelector<HTMLElement>('.scene-chip');
    if (chip) chip.textContent = demo.dataset['scene'] === 'approved' ? 'Approved' : demo.dataset['scene'] === 'working' ? 'Working' : 'Not started';
  };
  const at = (ms: number, fn: () => void) => void timers.push(window.setTimeout(fn, ms));
  const press = (b: HTMLButtonElement | null) => {
    if (!b) return;
    b.classList.add('press');
    at(220, () => b.classList.remove('press'));
  };
  const reset = () => {
    timers.forEach(clearTimeout);
    timers = [];
    cards.forEach((c) => {
      bar(c, 0);
      set(c, 'idle');
    });
    if (gen) gen.disabled = false;
    if (app) app.disabled = true;
    count();
  };
  const finalState = () => {
    timers.forEach(clearTimeout);
    timers = [];
    cards.forEach((c) => {
      bar(c, 0);
      set(c, 'approved');
    });
    if (gen) gen.disabled = true;
    if (app) app.disabled = true;
    count();
  };
  const setToggle = () => {
    if (toggle) toggle.textContent = running ? 'Stop' : 'Replay';
  };
  const play = () => {
    reset();
    running = true;
    plays++;
    setToggle();
    at(700, () => {
      press(gen);
      if (gen) gen.disabled = true;
    });
    cards.forEach((c, i) => {
      const start = 1000 + i * 260;
      const dur = 2200 + i * 300;
      at(start, () => {
        set(c, 'generating');
        count();
        requestAnimationFrame(() => bar(c, dur));
      });
      at(start + dur, () => {
        set(c, 'ready', `${8 + i * 2} s`);
        bar(c, 0);
      });
    });
    const allReady = 1000 + 3 * 260 + 2200 + 3 * 300 + 500;
    at(allReady, () => {
      if (app) app.disabled = false;
      press(app);
    });
    cards.forEach((c, i) =>
      at(allReady + 500 + i * 160, () => {
        set(c, 'approved', c.querySelector('.time')?.textContent ?? '');
        count();
      }),
    );
    at(allReady + 500 + 4 * 160 + 400, () => {
      if (app) app.disabled = true;
      running = false;
      setToggle();
      if (plays < 2) at(2600, play);
    });
  };

  if (reduce || !('IntersectionObserver' in window)) {
    finalState();
    toggle?.remove();
  } else {
    reset();
    new IntersectionObserver(
      (entries, io) => {
        if (!entries[0]?.isIntersecting) return;
        io.disconnect();
        play();
      },
      { threshold: 0.45 },
    ).observe(demo);
    toggle?.addEventListener('click', () => {
      if (running) {
        running = false;
        plays = 99;
        finalState();
        setToggle();
      } else {
        plays = 0;
        play();
      }
    });
  }
}
