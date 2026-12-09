// Draped maroon silk with an ikat diamond weave, lit by a slowly moving light.
// The folds drift on their own; the pointer presses a soft dent into the cloth.
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  hover: f32,
}
@group(0) @binding(0) var<uniform> params: Params;

fn hash(x: f32) -> f32 {
  return fract(sin(x * 127.1) * 43758.5453);
}

fn fold(p: vec2f) -> f32 {
  let t = params.time;
  let a = sin(p.x * 0.0052 + sin(p.y * 0.0041 + t * 0.35) * 1.9 + t * 0.22);
  let b = 0.55 * sin(p.x * 0.0105 - p.y * 0.0062 + t * 0.41);
  let c = 0.22 * sin(p.y * 0.017 + p.x * 0.0042 - t * 0.5);
  let d = p - params.pointer;
  let dent = exp(-dot(d, d) / (230.0 * 230.0)) * params.hover * 1.4;
  return a + b + c - dent;
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let px = uv * params.resolution;
  let e = 2.0;
  let h = fold(px);
  let hx = fold(px + vec2f(e, 0.0));
  let hy = fold(px + vec2f(0.0, e));
  let n = normalize(vec3f(-(hx - h) / e * 70.0, -(hy - h) / e * 70.0, 1.0));

  // The weave follows the folds.
  let w = px + n.xy * 46.0;
  let col = floor(w.x / 6.0);
  let bleed = (hash(col) - 0.5) * 0.1;
  let cellp = fract(w / vec2f(72.0, 96.0)) - 0.5;
  let dd = abs(cellp.x) + abs(cellp.y) + bleed;
  let ring = smoothstep(0.37, 0.33, dd) - smoothstep(0.28, 0.24, dd);
  let core = smoothstep(0.11, 0.07, dd);
  let warp = 1.0 - smoothstep(0.25, 0.5, abs(fract(w.x / 6.0) - 0.5));

  // Black and white check border every few repeats, like the panels on the sets.
  let band = step(0.92, fract(w.x / 760.0));
  let check = step(0.5, fract(floor(w.x / 18.0) * 0.5 + floor(w.y / 18.0) * 0.5));

  var base = vec3f(0.36, 0.06, 0.07) * (0.9 + 0.1 * warp);
  base = mix(base, vec3f(0.70, 0.42, 0.14), ring * 0.55);
  base = mix(base, vec3f(0.88, 0.76, 0.56), core * 0.6);
  base = mix(base, mix(vec3f(0.07, 0.04, 0.03), vec3f(0.6, 0.52, 0.42), check), band);

  // Silk light: soft diffuse plus a tight sheen that slides over the folds.
  let t = params.time;
  let l = normalize(vec3f(cos(t * 0.23) * 0.6, -0.55 + sin(t * 0.17) * 0.2, 0.75));
  let hv = normalize(l + vec3f(0.0, 0.0, 1.0));
  let diff = max(dot(n, l), 0.0);
  let spec = pow(max(dot(n, hv), 0.0), 48.0);
  let sheen = pow(max(dot(n, hv), 0.0), 7.0);
  var c = base * (0.32 + 0.78 * diff) + vec3f(1.0, 0.82, 0.55) * (spec * 0.55 + sheen * 0.12);

  // Darker towards the middle so the type on top stays readable.
  let mid = 1.0 - smoothstep(0.0, 0.55, abs(uv.y - 0.5) + abs(uv.x - 0.5) * 0.35);
  c = c * (1.0 - 0.62 * mid);
  return vec4f(c, 1.0);
}
