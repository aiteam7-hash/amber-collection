// From the vgpu.sh "Interactive Fluid" example, redrawn for Amber. The pigments soak into
// a milky base like paint (only red and blue), so every mix
// stays a very light tint. On top, in the same pass, a rounded cube carrying the logo on
// all six faces is raymarched with soft studio light and a contact shadow.
import { index_of } from "./fluid-common.wgsl";

struct DisplayConfig {
  output_size: vec2f,
  dye_size: vec2f,
  time: f32,
  cube_unit: f32,     // device pixels per cube unit; the cube spans -1..1
  cube_center: vec2f, // device pixels
  rot: vec2f,         // x tilt, y turn (radians)
  appear: f32,        // 0..1 entrance scale
  lift: f32,          // float height, cube units
}
@group(0) @binding(0) var<uniform> config: DisplayConfig;
@group(0) @binding(1) var<storage, read> dye: array<vec4f>;
@group(0) @binding(2) var logo: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

fn sample_dye(p: vec2f) -> vec3f {
  let size = vec2u(config.dye_size);
  let grid = clamp(p * config.dye_size - 0.5, vec2f(0), config.dye_size - 1.0);
  let cell = vec2i(floor(grid));
  let f = fract(grid);
  let bottom = mix(dye[index_of(cell, size)].rgb, dye[index_of(cell + vec2i(1, 0), size)].rgb, f.x);
  let top = mix(dye[index_of(cell + vec2i(0, 1), size)].rgb, dye[index_of(cell + vec2i(1, 1), size)].rgb, f.x);
  return mix(bottom, top, f.y);
}

fn height(d: vec3f) -> f32 {
  return d.r + d.g + 0.6 * d.b;
}

fn fluid_color(uv: vec2f) -> vec3f {
  let d = sample_dye(uv);
  // Absorption: red lets red through, blue lets blue through.
  let red = vec3f(0.07, 0.74, 0.62);
  let blue = vec3f(0.74, 0.46, 0.05);
  let raw = d.r * red + d.g * blue;
  let absorb = 0.8 * (1.0 - exp(-raw / 0.8));
  let milk = vec3f(0.985, 0.962, 0.94);
  var col = milk * exp(-absorb * 0.75);
  // Very light tints: lift every tone well toward the milk so nothing reads harsh.
  col = mix(col, milk, 0.52);

  let e = 1.5 / config.dye_size;
  let h = height(d);
  let hx = height(sample_dye(uv + vec2f(e.x, 0.0)));
  let hy = height(sample_dye(uv + vec2f(0.0, e.y)));
  let n = normalize(vec3f(-(hx - h) * 2.2, -(hy - h) * 2.2, 1.0));
  let l = normalize(vec3f(0.35 + 0.3 * sin(config.time * 0.4), 0.55 + 0.2 * cos(config.time * 0.3), 0.8));
  let hv = normalize(l + vec3f(0.0, 0.0, 1.0));
  let spec = pow(max(dot(n, hv), 0.0), 60.0);
  let diff = 0.95 + 0.05 * dot(n, l);
  return col * diff + vec3f(1.0, 0.98, 0.96) * spec * 0.18;
}

// ---- Cube ----
fn rot_x(p: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
fn rot_y(p: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
// World to cube space: undo the tilt, then the turn.
fn to_obj(p: vec3f) -> vec3f {
  return rot_y(rot_x(p, -config.rot.x), -config.rot.y);
}
fn sd_cube(p: vec3f) -> f32 {
  let o = to_obj(p - vec3f(0.0, config.lift, 0.0));
  let r = 0.32;
  let q = abs(o) - vec3f(1.0 - r);
  return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
fn cube_normal(p: vec3f) -> vec3f {
  let k = vec2f(1.0, -1.0) * 0.0015;
  return normalize(
    k.xyy * sd_cube(p + k.xyy) + k.yyx * sd_cube(p + k.yyx) +
    k.yxy * sd_cube(p + k.yxy) + k.xxx * sd_cube(p + k.xxx));
}
// The logo on whichever face this point belongs to, upright on the four sides.
fn face_color(o: vec3f) -> vec3f {
  let a = abs(o);
  var uv: vec2f;
  if (a.z >= a.x && a.z >= a.y) {
    uv = vec2f(o.x * sign(o.z), o.y);
  } else if (a.x >= a.y) {
    uv = vec2f(-o.z * sign(o.x), o.y);
  } else {
    uv = vec2f(o.x, -o.z * sign(o.y));
  }
  let tc = clamp(vec2f(uv.x, -uv.y) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0));
  return textureSampleLevel(logo, samp, tc, 0.0).rgb;
}

@fragment
fn fragment_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  var uv = position.xy / config.output_size;
  uv.y = 1.0 - uv.y; // WebGPU fragment coordinates start at the top; the solver's +Y points up.
  var col = fluid_color(uv);

  // Cube space on screen: 1 unit = cube_unit pixels, y up, scaled by the entrance.
  let unit = config.cube_unit * max(config.appear, 0.001);
  let q = (position.xy - config.cube_center) * vec2f(1.0, -1.0) / unit;

  // Soft contact shadow, smaller while the cube floats higher.
  let sy = (q.y + 1.9) / 0.2;
  let sx = q.x / (1.35 - 0.25 * config.lift);
  let shadow = exp(-(sx * sx + sy * sy)) * 0.14 * config.appear;
  col = col * (1.0 - shadow);

  // Raymarch only near the cube.
  if (length(q - vec2f(0.0, config.lift)) < 2.1 && config.appear > 0.01) {
    let ro = vec3f(0.0, 0.0, 7.0);
    let rd = normalize(vec3f(q, -7.0));
    var t = 4.0;
    var hit = false;
    var best_d = 1e9;
    var best_t = t;
    for (var i = 0; i < 80; i = i + 1) {
      let d = sd_cube(ro + rd * t);
      if (d < best_d) { best_d = d; best_t = t; }
      if (d < 0.0008) { hit = true; break; }
      t = t + d;
      if (t > 10.0) { break; }
    }
    // Anti-aliased silhouette: pixels just outside the edge get partial cover.
    let px = 1.0 / unit;
    var cover = 0.0;
    if (hit) { cover = 1.0; } else { cover = 1.0 - smoothstep(0.0, px * 1.3, best_d); }
    if (cover > 0.0) {
      let p = ro + rd * best_t;
      let n = cube_normal(p);
      let o = to_obj(p - vec3f(0.0, config.lift, 0.0));
      var base = face_color(o);
      // The logo's ground is a near-white cream: lift it a touch whiter so the cube reads
      // light and clean, leaving the gold lettering as it is.
      let lum = dot(base, vec3f(0.299, 0.587, 0.114));
      base = mix(base, vec3f(0.998, 0.992, 0.975), smoothstep(0.84, 0.94, lum) * 0.6);
      let v = -rd;
      // Soft, high-key light: faces keep almost all their colour; the side away from the
      // light is only a shade deeper, and a broad gentle sheen rounds the edges.
      let key = normalize(vec3f(-0.55, 0.75, 0.65));
      let fill = normalize(vec3f(0.8, 0.1, 0.55));
      let diff = 0.93 + 0.07 * max(dot(n, key), 0.0) + 0.03 * max(dot(n, fill), 0.0);
      let hv = normalize(key + v);
      let spec = pow(max(dot(n, hv), 0.0), 36.0) * 0.12;
      let sheen = pow(1.0 - max(dot(n, v), 0.0), 2.5) * 0.12;
      let ao = 0.97 + 0.03 * n.y;
      var c = base * min(diff, 1.0) * ao + vec3f(1.0, 0.99, 0.97) * (spec + sheen);
      c = clamp(c, vec3f(0.0), vec3f(1.0));
      col = mix(col, c, cover);
    }
  }
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
