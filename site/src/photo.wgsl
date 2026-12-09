// Banner photo: slides change through an ikat-diamond dissolve that grows cell by cell,
// with thread-feathered edges and an amber seam. The pointer leaves a silk ripple.
struct Params {
  resolution: vec2f,
  pointer: vec2f,
  time: f32,
  progress: f32,
  hover: f32,
  zoomA: f32,
  zoomB: f32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var texA: texture_2d<f32>;
@group(0) @binding(2) var texB: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

// Cover-fit a 3:4 photo into the frame, zoomed about the centre.
fn cover(uv: vec2f, zoom: f32) -> vec2f {
  let frame = params.resolution.x / params.resolution.y;
  let photo = 0.75;
  var s = vec2f(1.0, 1.0);
  if (frame > photo) {
    s.y = photo / frame;
  } else {
    s.x = frame / photo;
  }
  return (uv - 0.5) * s / zoom + 0.5;
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let px = uv * params.resolution;
  let pi = 3.14159265;

  // Silk ripple rings around the pointer.
  let d = px - params.pointer;
  let dist = length(d);
  let fall = exp(-dist * dist / (170.0 * 170.0)) * params.hover;
  let ripple = sin(dist * 0.085 - params.time * 5.0) * fall;
  var q = uv + (d / max(dist, 1.0)) * ripple * 0.007;

  // Cloth wave while the slide changes.
  let wave = sin(params.progress * pi);
  q.y = q.y + sin(uv.x * 11.0 + params.time * 2.2) * 0.012 * wave;
  q.x = q.x + sin(uv.y * 9.0 - params.time * 1.7) * 0.006 * wave;

  // Ikat dissolve: each diamond cell opens from its centre, sweeping left to right.
  let cell = 52.0;
  let g = px / cell;
  let id = floor(g);
  let f = fract(g) - 0.5;
  let diamond = abs(f.x) + abs(f.y);
  let bleed = (hash(vec2f(floor(px.x / 5.0), 3.0)) - 0.5) * 0.14;
  let delay = uv.x * 0.55 + (1.0 - uv.y) * 0.15 + hash(id) * 0.2;
  let t = clamp(params.progress * 1.9 - delay, 0.0, 1.0) * 1.12;
  let mask = 1.0 - smoothstep(t - 0.07, t, diamond + bleed);

  let a = textureSample(texA, samp, cover(q, params.zoomA)).rgb;
  let b = textureSample(texB, samp, cover(q, params.zoomB)).rgb;
  var c = mix(a, b, mask);

  // Amber seam where the two photos meet.
  let seam = clamp(mask * (1.0 - mask) * 4.0, 0.0, 1.0);
  c = mix(c, vec3f(0.86, 0.56, 0.2), seam * 0.85);

  // Warm sheen under the pointer.
  c = c + vec3f(0.07, 0.045, 0.012) * fall;
  return vec4f(c, 1.0);
}
