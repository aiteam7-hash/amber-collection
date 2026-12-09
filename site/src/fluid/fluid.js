// Interactive fluid for the loading screen, ported from the vgpu.sh "Interactive Fluid"
// example (pressure-projected solver, vorticity confinement, advected dye). Amber changes:
// red / blue / ink pigments on a milky base, a portrait grid on tall screens, and
// stirring from anywhere on the loading screen.
import { compute, effect, frame, init, pingPongStorage, sampler, storage, surface, texture } from 'vgpu';
import advectVelocityWgsl from './advect-velocity.wgsl';
import curlWgsl from './curl.wgsl';
import vorticityWgsl from './vorticity.wgsl';
import divergenceWgsl from './divergence.wgsl';
import pressureWgsl from './pressure.wgsl';
import projectWgsl from './project.wgsl';
import advectDyeWgsl from './advect-dye.wgsl';
import displayWgsl from './display.wgsl';

const FIXED_STEP = 1 / 60;

function stirInput(host, canvas) {
  let activePointer;
  let from = [0.5, 0.5];
  let to = [0.5, 0.5];
  let velocity = [0, 0];
  let lastTime = 0;
  let decay = 0;
  const previousTouchAction = host.style.touchAction;
  host.style.touchAction = 'none';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1), clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1)];
  };
  const down = (e) => {
    if (!e.isPrimary || activePointer !== undefined) return;
    host.setPointerCapture?.(e.pointerId);
    activePointer = e.pointerId;
    from = to = point(e);
    lastTime = e.timeStamp;
    velocity = [0, 0];
    decay = 2;
  };
  const move = (e) => {
    if (!e.isPrimary) return;
    const next = point(e);
    if (lastTime === 0) { from = to = next; lastTime = e.timeStamp; return; }
    const dt = clamp((e.timeStamp - lastTime) / 1000, 0.004, 0.05);
    from = to;
    to = next;
    velocity = [clamp((to[0] - from[0]) / dt, -2.5, 2.5), clamp((to[1] - from[1]) / dt, -2.5, 2.5)];
    lastTime = e.timeStamp;
    decay = 2;
  };
  const up = (e) => {
    if (!e.isPrimary || e.pointerId !== activePointer) return;
    if (host.hasPointerCapture?.(e.pointerId)) host.releasePointerCapture(e.pointerId);
    activePointer = undefined;
    decay = 2;
  };
  const leave = () => {
    if (activePointer === undefined) { lastTime = 0; decay = 0; }
  };
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
  host.addEventListener('pointerleave', leave);
  return {
    get active() { return activePointer !== undefined || decay > 0; },
    get from() { return from; },
    get to() { return to; },
    get velocity() { return velocity; },
    consumeStep() {
      from = to;
      if (activePointer === undefined && decay > 0) {
        velocity = [velocity[0] * 0.45, velocity[1] * 0.45];
        decay--;
      }
    },
    dispose() {
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', up);
      host.removeEventListener('pointercancel', up);
      host.removeEventListener('pointerleave', leave);
      host.style.touchAction = previousTouchAction;
    },
  };
}

function idleEmitters(step) {
  const t = step / 60;
  return [
    [0.5 + 0.28 * Math.sin(0.73 * t), 0.5 + 0.22 * Math.sin(1.09 * t + 0.4)],
    [0.5 + 0.26 * Math.sin(0.61 * t + Math.PI), 0.5 + 0.24 * Math.sin(0.97 * t + 2.1)],
  ];
}

function createFluid(gpu, portrait) {
  const size = portrait ? [72, 128] : [128, 72];
  const dyeSize = [size[0] * 4, size[1] * 4];
  const cells = size[0] * size[1];
  const groups = [size[0] / 8, size[1] / 8];
  const dyeGroups = [dyeSize[0] / 8, dyeSize[1] / 8];
  const velocity = pingPongStorage(gpu, cells * 8);
  const dye = pingPongStorage(gpu, dyeSize[0] * dyeSize[1] * 16);
  const pressure = pingPongStorage(gpu, cells * 4);
  const divergence = storage(gpu, cells * 4, 'read-write');
  const curl = storage(gpu, cells * 4, 'read-write');
  const withGrid = (shader) => compute(gpu, shader, { set: { grid: { size, dye_size: dyeSize } } });
  const passes = {
    advectVelocity: withGrid(advectVelocityWgsl),
    curl: withGrid(curlWgsl),
    vorticity: withGrid(vorticityWgsl),
    divergence: withGrid(divergenceWgsl),
    pressure: withGrid(pressureWgsl),
    project: withGrid(projectWgsl),
    advectDye: withGrid(advectDyeWgsl),
    display: effect(gpu, displayWgsl),
  };
  const buffers = [velocity.read, velocity.write, dye.read, dye.write, pressure.read, pressure.write, divergence, curl];
  return { gpu, size, dyeSize, groups, dyeGroups, velocity, dye, pressure, divergence, curl, passes, buffers, step: 0, lastInputStep: -1000 };
}

function inputUniforms(fluid, input) {
  const time = fluid.step / 60;
  const [a, b] = idleEmitters(fluid.step);
  const sinceInput = fluid.step - fluid.lastInputStep;
  const idle = sinceInput < 90 ? 0.15 : 0.15 + 0.85 * Math.min(1, (sinceInput - 90) / 60);
  const ramp = Math.min(1, (fluid.step + 1) / 24);
  let v = input.velocity;
  if (input.active && Math.hypot(...v) < 0.02) v = [0.16 * Math.cos(time * 5), 0.16 * Math.sin(time * 5)];
  const speed = Math.hypot(...v);
  const dir = speed > 1e-4 ? [v[0] / speed, v[1] / speed] : [0, 0];
  // Strokes pour red one way and blue the other.
  const red = 0.5 + 0.5 * dir[0];
  return {
    step: fluid.step,
    pointer_active: input.active ? 1 : 0,
    pointer_from: input.from,
    pointer_to: input.to,
    pointer_velocity: v,
    pointer_color: [red, 1 - red + 0.15, 0, 1],
    idle_a: [...a, ramp * idle, 0.014],
    idle_b: [...b, ramp * idle, 0.013],
  };
}

function stepFluid(fluid, input) {
  if (input.active) fluid.lastInputStep = fluid.step;
  const dynamic = inputUniforms(fluid, input);
  const p = fluid.passes;
  const [gx, gy] = fluid.groups;

  p.advectVelocity.set({ input: dynamic, src: fluid.velocity.read, dst: fluid.velocity.write }).dispatch(gx, gy);
  fluid.velocity.swap();
  // Confinement restores the small rotating details lost by semi-Lagrangian advection.
  p.curl.set({ velocity: fluid.velocity.read, curl: fluid.curl }).dispatch(gx, gy);
  p.vorticity.set({ src: fluid.velocity.read, curl: fluid.curl, dst: fluid.velocity.write }).dispatch(gx, gy);
  fluid.velocity.swap();
  p.divergence.set({ velocity: fluid.velocity.read, divergence: fluid.divergence }).dispatch(gx, gy);
  for (let i = 0; i < 3; i++) {
    p.pressure.set({ params: { decay: i === 0 ? 0.8 : 1 }, src: fluid.pressure.read, divergence: fluid.divergence, dst: fluid.pressure.write }).dispatch(gx, gy);
    fluid.pressure.swap();
  }
  p.project.set({ src: fluid.velocity.read, pressure: fluid.pressure.read, dst: fluid.velocity.write }).dispatch(gx, gy);
  fluid.velocity.swap();
  p.advectDye.set({ input: dynamic, src: fluid.dye.read, velocity: fluid.velocity.read, dst: fluid.dye.write }).dispatch(...fluid.dyeGroups);
  fluid.dye.swap();
  fluid.step++;
  input.consumeStep();
}

async function loadTexture(gpu, url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const tex = texture(gpu, {
    kind: '2d', size: [bmp.width, bmp.height], format: 'rgba8unorm',
    usage: ['texture_binding', 'copy_dst', 'render_attachment'], label: url,
  });
  gpu.gpu.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex.gpu }, [bmp.width, bmp.height]);
  bmp.close();
  return tex;
}

const TILT = 0.38; // radians: a three-quarter view from slightly above
const REST_TURN = -0.6;

// Runs until dispose(); host receives the pointer; the logo cube is drawn over slot, an
// element that only reserves its place in the layout. Resolves once the first frame is
// drawn, with { dispose, turn(degrees) }.
export async function mountFluid(canvas, host, slot, logoUrl) {
  const gpu = await init();
  let raf = 0;
  let disposed = false;
  let input;
  let fluid;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    input?.dispose();
    fluid?.buffers.forEach((b) => b.destroy?.());
    gpu.dispose();
  };
  try {
    const out = surface(gpu, canvas, { dpr: [1, 2] });
    fluid = createFluid(gpu, canvas.clientHeight > canvas.clientWidth);
    input = stirInput(host, canvas);
    const logo = await loadTexture(gpu, logoUrl);
    fluid.buffers.push(logo);
    fluid.passes.display.set({ logo, samp: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }) });

    // Cube motion: the turn eases toward its target like a weighted object; it arrives
    // with a short scale-up and floats gently.
    let target = REST_TURN;
    let turnNow = REST_TURN - Math.PI * 1.25;
    let born = -1;
    const config = (now) => {
      const cr = canvas.getBoundingClientRect();
      const sr = slot.getBoundingClientRect();
      const k = out.size[0] / Math.max(1, cr.width);
      const time = fluid.step / 60;
      if (born < 0) born = now;
      const age = (now - born) / 1000;
      const a = Math.min(Math.max((age - 0.15) / 1.1, 0), 1);
      const appear = 1 - Math.pow(1 - a, 3) + Math.sin(a * Math.PI) * 0.06;
      return {
        output_size: out.size,
        dye_size: fluid.dyeSize,
        time,
        cube_unit: sr.width * 0.27 * k,
        cube_center: [(sr.left + sr.width / 2 - cr.left) * k, (sr.top + sr.height * 0.46 - cr.top) * k],
        rot: [TILT + Math.sin(time * 0.7) * 0.03, turnNow + Math.sin(time * 0.5) * 0.05],
        appear,
        lift: Math.sin(time * 1.4) * 0.07,
      };
    };
    fluid.passes.display.set({ config: config(performance.now()) });
    await fluid.passes.display.compile({ colors: [out.format] });
    if (disposed) return dispose;
    // Pre-pour so the first frame already shows swirling colour, not an empty bowl.
    for (let i = 0; i < 150; i++) stepFluid(fluid, input);

    let acc = 0;
    let prev = performance.now();
    await new Promise((firstFrame) => {
      const tick = (now) => {
        if (disposed) return;
        if (!document.hidden) {
          acc += Math.min((now - prev) / 1000, 1 / 30);
          let steps = 0;
          while (acc >= FIXED_STEP && steps < 2) { acc -= FIXED_STEP; steps++; }
          if (steps === 2) acc = 0;
          for (let i = 0; i < steps; i++) stepFluid(fluid, input);
          const dt = Math.min((now - prev) / 1000, 1 / 20);
          turnNow += (target - turnNow) * (1 - Math.exp(-dt * 4.2));
          fluid.passes.display.set({ config: config(now), dye: fluid.dye.read });
          frame(gpu, (f) => f.pass(out, fluid.passes.display));
          firstFrame();
        }
        // Reset the clock while hidden so a returning tab never catches up in a burst.
        prev = now;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    canvas.classList.add('on');
    return { dispose, turn: (deg) => { target += (deg * Math.PI) / 180; } };
  } catch (err) {
    dispose();
    throw err;
  }
}
