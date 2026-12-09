// All WebGPU effects, drawn with vgpu: one device and one frame loop for every canvas.
// Each effect draws only while its canvas is on screen. Without WebGPU, callers keep
// the plain HTML (photos, flat grounds) that sits under each canvas.
import { clock, effect, frameLoop, init, sampler, surface, texture } from 'vgpu';
import weaveSrc from './weave.wgsl';
import photoSrc from './photo.wgsl';
import silkSrc from './silk.wgsl';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const items = new Set();
let ready = null;
let gpu, time;

function boot() {
  ready ??= init().then((g) => {
    gpu = g;
    time = clock(g);
    frameLoop(g, (frame) => {
      for (const it of items) if (it.visible) it.draw(frame);
    });
    return g;
  });
  return ready;
}

// Pointer position in canvas pixels, plus an eased 0..1 "inside" amount.
function pointer(host, canvas) {
  const s = { x: 0, y: 0, target: 0, hover: 0 };
  host.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    s.x = e.clientX - r.left;
    s.y = e.clientY - r.top;
    s.target = 1;
  }, { passive: true });
  host.addEventListener('pointerleave', () => (s.target = 0));
  s.step = () => (s.hover += (s.target - s.hover) * 0.07);
  return s;
}

function register(canvas, build) {
  const it = { visible: false };
  const io = new IntersectionObserver(([en]) => (it.visible = en.isIntersecting));
  io.observe(canvas);
  const out = surface(gpu, canvas, { dpr: [1, 2] });
  const size = () => [canvas.clientWidth || 1, canvas.clientHeight || 1];
  let shown = false;
  // Under reduced motion each canvas draws once, and again only when woken.
  it.draw = (frame) => {
    if (still && shown && !it.dirty) return;
    it.dirty = false;
    build.draw(frame, out, size(), still ? 0 : time.time);
    if (!shown) { canvas.classList.add('on'); shown = true; }
  };
  items.add(it);
  build.wake = () => (it.dirty = true);
  return () => {
    items.delete(it);
    io.disconnect();
    out.dispose();
    build.dispose?.();
  };
}

function simple(src, canvas, host = canvas.parentElement) {
  const fx = effect(gpu, src, { set: { params: { resolution: [1, 1], pointer: [0, 0], time: 0, hover: 0 } } });
  const p = pointer(host, canvas);
  return register(canvas, {
    draw(frame, out, res, t) {
      p.step();
      fx.set({ params: { resolution: res, pointer: [p.x, p.y], time: t, hover: p.hover } });
      frame.pass(out, fx);
    },
  });
}

export async function mountWeave(canvas) {
  await boot();
  return simple(weaveSrc, canvas);
}

export async function mountSilk(canvas) {
  await boot();
  return simple(silkSrc, canvas);
}

async function loadTexture(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const tex = texture(gpu, {
    kind: '2d', size: [bmp.width, bmp.height], format: 'rgba8unorm',
    usage: ['texture_binding', 'copy_dst', 'render_attachment'], label: url,
  });
  gpu.gpu.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex.gpu }, [bmp.width, bmp.height]);
  bmp.close();
  return tex;
}

// Banner photos: show(i) runs the ikat dissolve from the current photo to photo i.
export async function mountPhotos(canvas, urls, host) {
  await boot();
  const texs = await Promise.all(urls.map(loadTexture));
  const fx = effect(gpu, photoSrc, {
    set: {
      params: { resolution: [1, 1], pointer: [0, 0], time: 0, progress: 0, hover: 0, zoomA: 1, zoomB: 1 },
      texA: texs[0], texB: texs[0],
      samp: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }),
    },
  });
  const p = pointer(host, canvas);
  let from = 0, to = 0, start = -1, shownAt = 0, now = 0;
  const DUR = 1.4;
  const zoom = (since) => 1 + 0.05 * Math.min(Math.max(since, 0) / 7, 1);
  const build = {
    draw(frame, out, res, t) {
      now = t;
      p.step();
      let progress = 0;
      if (start >= 0) {
        progress = Math.min((t - start) / DUR, 1);
        if (progress >= 1) {
          from = to; start = -1; progress = 0;
          fx.set({ texA: texs[from], texB: texs[from] });
        }
      }
      fx.set({
        params: {
          resolution: res, pointer: [p.x, p.y], time: t, progress, hover: p.hover,
          zoomA: zoom(t - shownAt), zoomB: zoom(t - (start >= 0 ? start : shownAt)),
        },
      });
      frame.pass(out, fx);
    },
    dispose: () => texs.forEach((x) => x.destroy?.()),
  };
  const dispose = register(canvas, build);
  return {
    dispose,
    show(i) {
      if (i === to) return;
      if (start >= 0) from = to; // a click mid-dissolve starts from the photo arriving
      to = i;
      start = now;
      shownAt = now;
      fx.set({ texA: texs[from], texB: texs[to] });
      if (still) { from = to; start = -1; fx.set({ texA: texs[to], texB: texs[to] }); build.wake(); }
    },
  };
}
