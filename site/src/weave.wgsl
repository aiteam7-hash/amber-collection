// Hand-loom weave: warp and weft threads with a slowly drifting ikat diamond,
// and a silk sheen that follows the pointer. Kept faint so the page stays cream.
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  hover: f32,
}
@group(0) @binding(0) var<uniform> params: Params;

fn hash(p: f32) -> f32 {
  return fract(sin(p * 127.1) * 43758.5453);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let cream = vec3f(0.984, 0.965, 0.925);
  let amber = vec3f(0.588, 0.345, 0.086);
  let px = uv * params.resolution;

  // Threads, 6px pitch, alternating over/under.
  let g = px / 6.0;
  let f = fract(g);
  let over = (u32(g.x) + u32(g.y)) % 2u == 0u;
  let warp = 1.0 - smoothstep(0.30, 0.50, abs(f.x - 0.5));
  let weft = 1.0 - smoothstep(0.30, 0.50, abs(f.y - 0.5));
  let thread = select(weft, warp, over);

  // Ikat: diamonds whose edges bleed thread by thread, as resist-dyed yarn does.
  let col = floor(g.x);
  let bleed = (hash(col) - 0.5) * 0.09;
  let q = (px + vec2f(0.0, params.time * 7.0)) / vec2f(150.0, 190.0);
  let cell = fract(q) - 0.5;
  let d = abs(cell.x) + abs(cell.y) + bleed;
  let ring = smoothstep(0.36, 0.33, d) - smoothstep(0.27, 0.24, d);
  let core = smoothstep(0.10, 0.07, d);
  let motif = clamp(ring + core, 0.0, 1.0);

  // Stronger on the photo side, faint behind the headline.
  let side = smoothstep(0.30, 0.95, uv.x);
  var c = cream - vec3f(0.022) * thread;
  // A slow pulse runs through the diamonds, like light catching the weave.
  let pulse = 0.75 + 0.25 * sin(params.time * 0.8 + q.x * 2.0 + q.y * 1.3);
  c = mix(c, amber, motif * (0.024 + 0.05 * side) * (0.7 + 0.3 * thread) * pulse);

  // Silk sheen near the pointer, running along the threads.
  let r = length(px - params.pointer) / 300.0;
  let sheen = exp(-r * r) * params.hover * (0.5 + 0.5 * thread);
  c = mix(c, amber, sheen * 0.12 * (0.4 + motif));
  c = c + vec3f(0.04, 0.026, 0.006) * sheen;

  return vec4f(c, 1.0);
}
