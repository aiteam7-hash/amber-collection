// Loading screen. Progress moves in two stops (0 → 50 → 100) with a pause between, so the
// name fills "AM" and half of "B", then "BER" and the rest;
// at every move the logo cube turns half way round. A move only starts
// once real loading (fonts, banner photos, the fluid simulation, page load) has reached
// that stop, and nothing waits past MAX ms. Resolves once the shop is uncovered.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STOPS = [50, 100];
const START = reduce ? 0 : 1000; // let the logo finish its entrance first
const MOVE = reduce ? 200 : 1600;
const HOLD = reduce ? 100 : 900;
const MAX = 12000;

const settle = (p) => p.then(() => {}, () => {});
const imgReady = (img) => !img || img.complete ? Promise.resolve() : new Promise((r) => {
  img.addEventListener('load', r, { once: true });
  img.addEventListener('error', r, { once: true });
});
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function runLoader() {
  const el = document.getElementById('loader');
  if (!el) return Promise.resolve();
  const site = [...document.body.children].filter((n) => n !== el && n.tagName !== 'SCRIPT');
  site.forEach((n) => (n.inert = true));

  const cube = el.querySelector('[data-ld-cube]');
  const slot = el.querySelector('.ld-mark');
  const canvas = el.querySelector('.ld-liquid');
  let gl = null; // the shader cube and fluid, once drawing
  cube.style.setProperty('--spin', MOVE + 'ms');

  const fluid = navigator.gpu
    ? import('./fluid/fluid.js')
      .then((m) => m.mountFluid(canvas, el, slot, '/logo-cube.webp'))
      .then((ctl) => { gl = ctl; el.classList.add('gl'); })
    : Promise.resolve();
  const tasks = [
    [document.fonts ? document.fonts.ready : Promise.resolve(), 15],
    [fluid, 20],
    [document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => addEventListener('load', r, { once: true })), 15],
    ...[el.querySelector('.ld-face img'), ...document.querySelectorAll('.slide img')].map((img) => [imgReady(img), 50 / 7]),
  ];
  const total = tasks.reduce((s, [, w]) => s + w, 0);
  let done = 0;
  tasks.forEach(([p, w]) => settle(p).then(() => (done += w)));

  const t0 = performance.now();
  let stage = -1; // index of the stop being moved to
  let from = 0;
  let moveStart = 0;
  let reachedAt = t0 + START - HOLD; // first move may start once START has passed
  let shown = 0;
  let turns = 0;

  const show = (v) => {
    shown = v;
    el.style.setProperty('--p', v.toFixed(2));
    el.setAttribute('aria-valuenow', Math.round(v));
  };

  return new Promise((resolve) => {
    const tick = (now) => {
      const real = now - t0 > MAX ? 100 : (done / total) * 100;
      const moving = stage >= 0 && moveStart > 0;
      if (moving) {
        const k = Math.min((now - moveStart) / MOVE, 1);
        show(from + (STOPS[stage] - from) * ease(k));
        if (k >= 1) { moveStart = 0; reachedAt = now; }
      } else if (stage === STOPS.length - 1) {
        if (now - reachedAt >= HOLD * 0.6) { finish(); return; }
      } else if (now - reachedAt >= HOLD && real >= STOPS[stage + 1]) {
        stage++;
        from = shown;
        moveStart = now;
        turns++;
        if (!reduce && gl) gl.turn(180);
        else if (!reduce) cube.style.setProperty('--ry', -32 + turns * 180 + 'deg');
      }
      requestAnimationFrame(tick);
    };
    const finish = () => {
      el.classList.add('leaving');
      setTimeout(() => {
        site.forEach((n) => (n.inert = false));
        document.body.classList.remove('loading');
        el.classList.add('opening');
        resolve();
        setTimeout(() => { gl?.dispose(); el.remove(); }, reduce ? 50 : 1050);
      }, reduce ? 50 : 650);
    };
    requestAnimationFrame(tick);
  });
}
