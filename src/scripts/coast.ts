import meshUrl from '../assets/coast.bin?url'
import model from '../data/coast.json'
import type { Boat } from './hands'
import { brightness, CROSS, drift, flicker, pop, release, rock, splash, surface, WAVE, type Row } from './motion'
import { FADE, LONG, swell, WAVES, wavesOf, type Sea, type Wave } from './sea'
import { SHORE, shoreline } from './shore'

/*
 * The front page scene: my name as boardwalk signs afloat in Monterey Bay, Walton Lighthouse on its jetty of concrete jacks,
 * the Santa Cruz Beach Boardwalk, and the mountains behind them. One unit is the height of a letter.
 */

const BUOYS = 13
/** The short ripples that ride on the swell, their height against its own. */
const RIPPLE = { k: 2.3, width: 2, size: 0.35 }
const glsl = (value: number) => (Number.isInteger(value) ? `${value}.` : String(Number(value.toFixed(5))))

/** Every colour of the scene in the morning, at sunset and at night. */
const tones = {
  horizon: ['#e9f3e3', '#ffd7b0', '#527f8c'],
  low: ['#c8ebe3', '#f8bfa7', '#3a6578'],
  high: ['#a6dbdb', '#b9c3c4', '#274b66'],
  zenith: ['#7cc4cb', '#85a6b6', '#17304a'],
  far: ['#b3d6d0', '#b8aab0', '#386579'],
  mid: ['#8fc4bb', '#8d909b', '#2b5163'],
  near: ['#6aaa9d', '#5c777f', '#1f4455'],
  shallow: ['#a4e4d6', '#ecc3ae', '#34707c'],
  deep: ['#4fb0ab', '#5f8c98', '#133b4c'],
  foam: ['#ffffff', '#fff0e2', '#b9d2da'],
  disc: ['#ffffff', '#fff3d8', '#fff0d2'],
  glow: ['#fff2d4', '#ffc894', '#33506a'],
  light: ['#fff1dc', '#ffc9a0', '#8fb0c8'],
  fill: ['#b0e0dd', '#a9b9c0', '#365a72'],
  face: ['#f8b19b', '#f0a48f', '#d2917f'],
  page: ['#f6f3ec', '#e3cebd', '#1a2230'],
  ink: ['#27353d', '#27353d', '#ece6d9'],
} satisfies Record<string, [string, string, string]>

const shared = /* glsl */ `#version 300 es
precision highp float;
${Object.keys(tones).map((name, i) => `#define ${name.toUpperCase()} uTone[${i}]`).join('\n')}
#define BULB vec3(1., .72, .36)
#define BEAM vec3(.5, 1., .8)
uniform vec3 uTone[${Object.keys(tones).length}];
uniform vec3 uEye, uLamp;
uniform vec4 uLens; // half width, half height, horizon, one pixel. All tangents.
uniform vec2 uBeam, uSun, uMoon;
uniform float uNight, uTime;
uniform sampler2D uRidge;

vec4 project(vec3 p) {
  float near = .5, far = 400.;
  return vec4(p.x / uLens.x, (p.y + uLens.z * p.z) / uLens.y, (-p.z * (far + near) - 2. * far * near) / (far - near), -p.z);
}
`

const common = /* glsl */ `${shared}
uniform sampler2D uNoise;
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }
float hash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 f = fract(p);
  return texture(uNoise, (floor(p) + f * f * (3. - 2. * f) + .5) / 256.).r;
}

// Sky, sun, moon and mountains along a direction. Blur softens every edge by that tangent.
vec3 sky(vec3 d, float blur) {
  float up = d.y / max(length(d.xz), 1e-4), side = d.x / max(-d.z, 1e-4);
  vec3 c = mix(HORIZON, LOW, smoothstep(0., .07, up));
  c = mix(c, HIGH, smoothstep(.035, .15, up));
  c = mix(c, ZENITH, smoothstep(.12, .34, up));
  vec2 at = vec2(side, d.y / max(-d.z, 1e-4));
  float sun = length(at - uSun), moon = length(at - uMoon);
  c = mix(c, GLOW, (1. - uNight) * (.55 * exp(-sun * 9.) + .6 * exp(-max(sun - .03, 0.) * 40.)));
  c = mix(c, mix(DISC, GLOW, .05 + .5 * smoothstep(.0, .033, sun)), smoothstep(.033 + blur, .033 - blur, sun));
  c += GLOW * uNight * 1.6 * exp(-moon * 26.);
  vec2 m = at - uMoon;
  float seas = exp(-dot(m + vec2(.007, -.005), m + vec2(.007, -.005)) * 12e3) + exp(-dot(m - vec2(.006, .003), m - vec2(.006, .003)) * 2e4) * .8 + exp(-dot(m + vec2(.001, .010), m + vec2(.001, .010)) * 26e3) * .7;
  c = mix(c, DISC * (1. - seas * .2), smoothstep(.021 + blur, .021 - blur, moon) * uNight);
  vec3 ridge = texture(uRidge, vec2(side * .92 + .5, .5)).rgb;
  float edge = max(blur, uLens.w * .7);
  float trees = blur < .004 ? noise(vec2(side, up * 1.6) * 150.) - .5 : 0.;
  vec3 tone[3] = vec3[3](FAR, MID, NEAR * (1. + trees * .12));
  for (int i = 0; i < 3; i++) {
    float mist = exp(-max(up, 0.) * 30.) * .8;
    c = mix(c, mix(tone[i], HORIZON, mist), smoothstep(-edge, edge, ridge[i] - up + (i == 2 ? trees * .0016 : 0.)));
  }
  return c;
}

// Light the lamp's two beams scatter towards the eye, up to a distance.
vec3 beam(vec3 from, vec3 d, float far) {
  float sum = 0.;
  for (int side = -1; side < 2; side += 2) {
    vec2 aim = uBeam * float(side);
    // It lifts over the viewer's head. Looking straight along a beam leaves no closest point to measure from.
    float lift = .12 * pow(abs(dot(aim, normalize(uEye.xz - uLamp.xz))), 20.);
    vec3 b = normalize(vec3(aim.x, lift - .012, aim.y));
    vec3 w = from - uLamp;
    float dv = dot(d, b);
    vec3 across = b - d * dv;
    float den = max(dot(across, across), 1e-6);
    float along = clamp(dot(w, across) / den, 0., 80.);
    float s = clamp(dot(uLamp + b * along - from, d), 0., far);
    along = max(dot(from + d * s - uLamp, b), 0.);
    float gap = length(from + d * s - uLamp - b * along);
    float width = .16 + along * .055;
    float start = max(smoothstep(.2, 1.6, along), smoothstep(.5, .9, abs(dv))); // leaves the lantern room before it glows
    sum += exp(-gap * gap / (width * width)) / (width * sqrt(max(den, .004))) * exp(-along * .035) * smoothstep(80., 20., along) * start;
  }
  return BEAM * sum * uNight * .015;
}

// How much of the beam lands on a point.
float lit(vec3 p) {
  return exp((abs(dot(normalize(p.xz - uLamp.xz), uBeam)) - 1.) * 95.) * uNight;
}

vec3 haze(vec3 c, float far) { return mix(c, HORIZON, 1. - exp(-max(far - 22., 0.) * .0075)); }
vec4 finish(vec3 c) { return vec4(c + grain(gl_FragCoord.xy) / 220., 1); }
`

const skyVertex = /* glsl */ `#version 300 es
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1);
  gl_Position = vec4(vAt, 1, 1);
}`

const skyFragment = /* glsl */ `${common}
in vec2 vAt;
out vec4 color;
float fbm(vec2 p) {
  float sum = 0., size = .5;
  for (int i = 0; i < 5; i++) { sum += size * noise(p); p = p * 2.03 + 17.3; size *= .5; }
  return sum;
}
void main() {
  vec3 d = normalize(vec3(vAt.x * uLens.x, vAt.y * uLens.y + uLens.z, -1));
  float up = -d.y / d.z, side = -d.x / d.z;
  vec3 c = sky(d, uLens.w);
  float ridge = max(max(texture(uRidge, vec2(side * .92 + .5, .5)).r, texture(uRidge, vec2(side * .92 + .5, .5)).g), texture(uRidge, vec2(side * .92 + .5, .5)).b);
  if (up > ridge) {
    // Banks of cloud, lit from the sun's side
    vec2 at = vec2(side * 3.1 - uTime * .0045, up * 9.);
    float swirl = fbm(at * 1.3 + 4.);
    float bank = fbm(at + swirl * .7) - .16 * smoothstep(.16, .4, up);
    float thick = smoothstep(.45, .76, bank) * (1. - .85 * exp(-pow(length(vec2(side, up) - uSun) / .05, 4.)));
    float shade = fbm(at + swirl * .7 + normalize(uSun - vec2(side, up) + 1e-4) * vec2(.2, .42));
    float bright = clamp(.55 + (bank - shade) * 2.6, 0., 1.);
    vec3 cloud = mix(mix(HIGH, HORIZON, .55) * .98, mix(DISC, HORIZON, uNight * .8 + .12), bright);
    c = mix(c, cloud, thick * mix(.8, .32, uNight) * smoothstep(ridge, ridge + .025, up));
    // Stars
    vec2 cell = floor(vec2(side, up) * 46.), spot = vec2(hash(cell), hash(cell + 9.));
    float near = length(fract(vec2(side, up) * 46.) - .2 - spot * .6) / 46.;
    float star = step(.72, hash(cell + 3.)) * smoothstep(uLens.w * 1.6, 0., near) * (.55 + .45 * sin(uTime * 1.3 + spot.x * 40.));
    c += star * uNight * uNight * smoothstep(.04, .2, up) * (1. - thick) * .7;
  }
  color = finish(srgb(c + beam(uEye, d, 400.)));
}`

const solidVertex = /* glsl */ `${shared}
layout(location = 0) in vec4 aAt; // and how far the wind moves it
layout(location = 1) in vec2 aNormal;
layout(location = 2) in vec2 aFinish; // openness, material
layout(location = 3) in vec3 aTint;
uniform mat3 uTurn;
uniform vec3 uAt;
uniform float uScale, uLevel, uFlip, uFlap;
out vec3 vAt, vNormal, vTint;
out float vOpen;
flat out int vMaterial;
void main() {
  vec3 p = aAt.xyz * uScale;
  p.y += uFlap * pow(abs(p.z), 1.6);
  p.xz += aAt.w * vec2(.11 * sin(uTime * 1.5 + p.x * .9) + .05 * sin(uTime * 3.7 + p.x * 2.3 + p.z), .05 * sin(uTime * 2.3 + p.x * 1.7));
  vAt = uTurn * p + uAt;
  vec3 n = vec3(aNormal, 1. - abs(aNormal.x) - abs(aNormal.y));
  n.xy -= sign(n.xy) * max(-n.z, 0.);
  vNormal = uTurn * n;
  vTint = aTint;
  vOpen = aFinish.x;
  vMaterial = int(aFinish.y * 255. + .5);
  p = vAt;
  if (uFlip < 0.) p.y = 2. * uLevel - p.y;
  gl_Position = project(p - uEye);
}`

const solidFragment = /* glsl */ `${common}
in vec3 vAt, vNormal, vTint;
in float vOpen;
flat in int vMaterial;
uniform float uLevel, uFlip, uLit, uFade;
uniform vec3 uTint;
out vec4 color;
void main() {
  float above = vAt.y - uLevel;
  if (uFlip < 0. && above < -.02) discard;
  vec3 n = normalize(vNormal), to = uEye - vAt;
  float far = length(to);
  vec3 v = to / far;
  vec3 base = linear(vTint) * uTint;
  if (vMaterial == 3) base = FACE;
  float open = mix(vOpen, vOpen * vOpen, .35), gloss = vMaterial == 0 ? .03 : .3;
  vec3 sun = normalize(vec3(-.55, .6, .58));
  float wrap = max(dot(n, sun) * .62 + .38, 0.);
  vec3 light = FILL * mix(.42, .74, n.y * .5 + .5) * open;
  light += SHALLOW * .16 * max(-n.y, 0.);
  light += LIGHT * wrap * .82 * mix(.45, 1., open);
  light += BEAM * lit(vAt) * (max(dot(n, normalize(uLamp - vAt)), 0.) + .3) * .35 * open;
  vec3 c = base * light;
  if (vMaterial == 3) c += base * BULB * uLit * .46;
  vec3 shine = reflect(-v, n);
  float edge = pow(1. - max(dot(n, v), 0.), 5.);
  c += gloss * (LIGHT * .55 * pow(max(dot(shine, sun), 0.), 26.) + (.04 + .7 * edge) * sky(normalize(shine * vec3(1, 1, -1)), .12)) * open;
  if (vMaterial == 2) c = mix(c + ZENITH * .12, BULB * vec3(1.05, 1.1, 1.3), uNight * .92);
  if (vMaterial == 4) c = mix(c + ZENITH * .1, BEAM * 1.2, uNight * .96);
  color = finish(srgb(haze(c, far) + beam(uEye, -v, far))) * (uFlip < 0. ? exp(-above * uFade) : 1.);
}`

const bulbVertex = /* glsl */ `${shared}
layout(location = 0) in vec4 aBulb; // spot and size, in thousandths
uniform mat3 uTurn;
uniform vec3 uAt;
uniform float uScale, uLevel, uFlip, uLit;
uniform vec3 uFlick; // a loose bulb dims a little out of step with its neighbours
out float vLit, vCore;
void main() {
  vec3 p = uTurn * aBulb.xyz * uScale / 1000. + uAt;
  vLit = uLit * uFlick[gl_VertexID % 3] * (.74 + .26 * sin(uTime * 2.1 - p.x * 1.4 + float(gl_VertexID % 3) * .9));
  if (uFlip < 0.) p.y = 2. * uLevel - p.y;
  p -= uEye;
  float size = aBulb.w * uScale / 1000. / (-p.z * uLens.w);
  vCore = 1. / 5.5;
  gl_PointSize = 2. * 5.5 * max(size, .8);
  gl_Position = project(p);
  // Its glow spills over the rim, so it counts as nearer than it is.
  p.z += .3 * uScale;
  vec4 nearer = project(p);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`

const bulbFragment = /* glsl */ `${common}
in float vLit, vCore;
uniform vec3 uHue, uGlass, uOff; // the light, and the glass with and without it
out vec4 color;
void main() {
  float r = length(gl_PointCoord * 2. - 1.) / vCore;
  float core = smoothstep(1.2, .7, r), halo = exp(-r * .95) * smoothstep(5.5, 2.5, r);
  vec3 glass = mix(uOff, uGlass, vLit);
  float glow = vLit * mix(.38, .85, uNight);
  color = vec4(glass * core + uHue * halo * glow * (1. - core), core);
}`

// The wireframe. Each shape is filled with paper first, which hides the lines behind it.
const wireFragment = /* glsl */ `${common}
in vec3 vAt, vNormal, vTint;
in float vOpen;
flat in int vMaterial;
uniform vec3 uTint;
uniform float uLine;
out vec4 color;
void main() {
  vec3 line = mix(linear(vTint) * uTint, INK, vMaterial == 3 ? .2 : .6);
  color = vec4(srgb(mix(PAGE, line, uLine * mix(.8, .4, smoothstep(30., 100., length(uEye - vAt))))), 1);
}`

const meshFragment = /* glsl */ `${common}
in vec2 vCell;
out vec4 color;
void main() {
  vec2 at = vCell / vec2(5, 4), wide = fwidth(at) * 1.3;
  vec2 line = smoothstep(wide, vec2(0), abs(fract(at + .5) - .5));
  color = vec4(srgb(mix(PAGE, mix(DEEP, SHALLOW, uNight), max(line.x, line.y) * .75)), 1) * smoothstep(0., .03, gl_FragCoord.y * uLens.w);
}`

const ridgeFragment = /* glsl */ `${common}
in vec2 vAt;
out vec4 color;
void main() {
  float side = vAt.x * uLens.x, up = vAt.y * uLens.y + uLens.z;
  vec3 ridge = texture(uRidge, vec2(side * .92 + .5, .5)).rgb;
  vec3 line = smoothstep(vec3(uLens.w * 1.4), vec3(0), abs(ridge - up)) * vec3(.3, .45, .6);
  line.r *= step(max(ridge.g, ridge.b), up);
  line.g *= step(ridge.b, up);
  color = vec4(srgb(mix(PAGE, INK, max(line.r, max(line.g, line.b)))), 1);
}`

const waterVertex = /* glsl */ `${shared}
uniform vec4 uWave[${WAVES}];
uniform float uHeight[${WAVES}];
uniform ivec2 uGrid;
out vec3 vAt;
out vec2 vCell;
void main() {
  vCell = vec2(0);
  int cell = gl_VertexID / 6, corner = gl_VertexID % 6;
  ivec2 at = ivec2(cell % uGrid.x, cell / uGrid.x) + ivec2(corner == 1 || corner == 2 || corner == 4, corner == 2 || corner == 4 || corner == 5);
  vec2 f = vec2(at) / vec2(uGrid);
  float nearest = uEye.y / (uLens.y - uLens.z) * .8;
  float far = 1. / mix(1. / nearest, 1. / 380., f.y);
  vec3 p = vec3((f.x * 2. - 1.) * 1.1 * uLens.x * far, 0, uEye.z - far);
  p.x += uEye.x;
  for (int i = 0; i < ${LONG}; i++) p.y += uHeight[i] * sin(dot(uWave[i].xy, p.xz) + uWave[i].z) * exp(-far * ${glsl(FADE)});
  vAt = p;
  vCell = vec2(at);
  gl_Position = project(p - uEye);
}`

const waterFragment = /* glsl */ `${common}
in vec3 vAt;
uniform vec4 uWave[${WAVES}], uShore;
uniform float uHeight[${WAVES}], uSand;
uniform vec4 uBuoy[${BUOYS}]; // x, z, half its width, seconds since the letter was let go
uniform float uPush[${BUOYS}]; // how big the letter is
uniform vec4 uRow; // where the name starts and ends, its depth, and seconds since it hit the water
uniform float uPulse; // how tall the ripple from it stands
uniform sampler2D uMirror, uCoast;
uniform vec2 uSize;
out vec4 color;

// Height and slope of a group of waves, at a distance s from its middle.
vec2 train(float s, float k, float width) {
  float c = cos(k * s), n = sin(k * s), w = width * width;
  return exp(-s * s / w) * vec2(c, -2. * s * c / w - k * n);
}
void main() {
  vec3 to = uEye - vAt;
  float far = length(to);
  vec3 v = to / far;
  // Waves smaller than a pixel would shimmer. Trade them for roughness.
  float pixel = far * uLens.w;
  vec2 foot = vec2(pixel, pixel / max(v.y, .01));
  vec2 slope = vec2(0);
  float rough = 0., foam = 0.;
  for (int i = 0; i < ${WAVES}; i++) {
    vec2 k = uWave[i].xy;
    float keep = exp(-.3 * dot(k * k, foot * foot));
    slope += uHeight[i] * k * cos(dot(k, vAt.xz) + uWave[i].z) * keep;
    rough += uHeight[i] * uHeight[i] * dot(k, k) * (1. - keep * keep);
  }
  // Each letter stirs the water around it, and splashes as it comes out.
  for (int i = 0; i < ${BUOYS}; i++) {
    vec4 buoy = uBuoy[i];
    if (buoy.w <= 0.) continue;
    vec2 q = vAt.xz - buoy.xy;
    q.x = sign(q.x) * max(abs(q.x) - buoy.z * .8, 0.);
    float r = length(q);
    if (r < 2.4) {
      vec2 away = q / max(r, .02);
      float calm = (.35 + 2.2 * exp(-buoy.w * 2.2)) * smoothstep(0., .25, buoy.w) * uPush[i];
      slope += away * .14 * calm * exp(-r * 2.2) * smoothstep(2.4, 1.6, r) * cos(r * 11. - uTime * 3.2 + float(i) * 1.7);
      foam += calm * smoothstep(.26 + .16 * noise(vAt.xz * 7. + uTime * .3), .06, r) * .45;
      float hit = buoy.w - ${glsl(CROSS)};
      if (hit > 0.) foam += uPush[i] * exp(-hit * 2.8) * smoothstep(.9, .1, r) * .7;
    }
  }
  // Then the whole name sends one swell out, front and back, as motion.ts has it. Short ripples ride on it and carry its foam. The boat is too heavy to feel those.
  vec2 q = vec2(vAt.x < uRow.x ? vAt.x - uRow.x : (vAt.x > uRow.y ? vAt.x - uRow.y : 0.), vAt.z - uRow.z);
  float apart = length(q), s = apart - ${glsl(WAVE.speed)} * uRow.w;
  if (uRow.w > 0. && abs(s) < ${glsl(3.2 * WAVE.width)}) {
    vec2 away = q / max(apart, .02);
    float tall = exp(-uRow.w * uRow.w / ${glsl(WAVE.life ** 2)}) / sqrt(1. + apart / ${glsl(WAVE.near)}) * uPulse;
    float keep = exp(-.3 * ${glsl(RIPPLE.k ** 2)} * dot(away * foot, away * foot));
    vec2 crests = train(s, ${glsl(RIPPLE.k)}, ${glsl(RIPPLE.width)}) * ${glsl(RIPPLE.size)} * keep;
    slope += away * tall * (train(s, ${glsl(WAVE.k)}, ${glsl(WAVE.width)}).y + crests.y);
    foam += tall * max(crests.x, 0.) * 2.;
  }
  // The sea breaks on the point.
  vec2 map = (vAt.xz - uShore.xy) / uShore.zw;
  float shore = ${glsl(SHORE.far)};
  if (all(greaterThan(map, vec2(0))) && all(lessThan(map, vec2(1)))) {
    shore = texture(uCoast, map).r * ${glsl(SHORE.far)};
    float froth = noise(vAt.xz * vec2(3.1, 1.6) + vec2(uTime * .13, uTime * .3)), tide = .5 + .5 * sin(uTime * .8 + vAt.x * .5);
    foam += smoothstep(.5 + .5 * tide + froth * .6, .1, shore) * (.55 + .45 * froth);
    float ring = fract(shore * .62 + uTime * .11 + froth * .35);
    foam += smoothstep(.16, .0, abs(ring - .5)) * smoothstep(2.3, .4, shore) * froth * .7;
  }
  vec3 n = normalize(vec3(-slope.x, 1, -slope.y));
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + .002;
  float blur = .008 + sqrt(rough) * 1.1;
  vec3 mirror = sky(r, blur);
  vec2 at = r.xy / max(-r.z, .01);
  vec2 sun = (at - uSun) * vec2(1, .55), moon = (at - uMoon) * vec2(1, .55);
  mirror += DISC * (exp(-dot(sun, sun) / (.0012 + rough * .7)) * .55 + uNight * exp(-dot(moon, moon) / (.0008 + rough * .6)) * .6);

  float fresnel = .04 + .96 * pow(1. - max(dot(n, v), 0.), 3.6);
  vec3 body = mix(DEEP, SHALLOW, clamp(exp(-shore * 1.1) * .8 + smoothstep(24., 5., far) * .55 + vAt.y * 1.6, 0., 1.));
  vec3 c = mix(body * (1. + vAt.y * 1.2), mirror, fresnel * .9);
  c += BULB * lit(vAt) * .02;
  c = mix(haze(c, far), FOAM * mix(1., .55, uNight), clamp(foam, 0., 1.) * .85);
  vec3 shown = srgb(c + beam(uEye, -v, far));

  // A reflection sits still at the waterline and wanders more the further it is from its object.
  vec2 uv = gl_FragCoord.xy / uSize;
  float reach = smoothstep(-24., 6., vAt.z);
  uv += vec2(slope.x * .10, -abs(slope.y) * .34 + slope.y * .16) * reach;
  vec4 solid = textureLod(uMirror, uv, 1. + 2. * reach) * mix(.5, .8, fresnel) * (1. - clamp(foam, 0., 1.) * .8);
  shown = shown * (1. - solid.a) + solid.rgb;

  // The last wave runs out on the sand, and the sand is the page.
  float x = (gl_FragCoord.x - uSize.x * .5) * uLens.w, y = gl_FragCoord.y * uLens.w;
  float lace = noise(vec2(x * 11., uTime * .1)) * .013 + noise(vec2(x * 37., uTime * .17 + 5.)) * .004 + .005 * sin(x * 8. + uTime * .21);
  float run = .008 * sin(uTime * .62 + x * 1.7) + .004 * sin(uTime * 1.07 + 2.);
  float depth = y - uSand - lace - run;
  vec3 sand = srgb(PAGE);
  shown = mix(shown, mix(sand, srgb(SHALLOW), .35), exp(-max(depth, 0.) * 24.) * .9);
  float thick = .0042 + .004 * noise(vec2(x * 23., uTime * .2));
  float line = smoothstep(thick, thick * .3, abs(depth - .0025));
  // Lace left behind the front
  vec2 weave = vec2(noise(vec2(x * 52., y * 95. - uTime * .3)), noise(vec2(x * 88. + 9., y * 150. + uTime * .2)));
  weave = 1. - abs(weave * 2. - 1.);
  line += smoothstep(.52, .86, weave.x * weave.y) * exp(-max(depth, 0.) * 34.) * .8;
  shown = mix(shown, srgb(FOAM), clamp(line, 0., 1.) * mix(.95, .34, uNight));
  float water = smoothstep(-.0012, .0012, depth);
  float wet = smoothstep(-.05, -.002, y - uSand - lace * .8 - .012) * .55;
  color = vec4(mix(mix(sand, srgb(DEEP), .16), shown, water) + grain(gl_FragCoord.xy) / 220., 1) * max(water, wet) * smoothstep(0., .03, y);
}`

type Uniforms = Record<string, WebGLUniformLocation>
type Pass = { program: WebGLProgram; at: Uniforms }
type Spot = [x: number, y: number, z: number]

interface Shot {
  /** What the frame in site.css shows: half its width as a tangent, and how far down the horizon is. */
  frame: { across: number; horizon: number }
  eye: [height: number, distance: number]
  rows: { letters: { char: string; x: number; half: number }[]; z: number; scale: number }[]
  lighthouse: [x: number, z: number]
  boardwalk: { x: number; z: number; scale: number }
  sun: [side: number, up: number]
  moon: [side: number, up: number]
  /** Where the sloop would be when the clock reads zero. It drifts to the right from there. */
  boat: { x: number; z: number; scale: number }
  /** How strong the ripple from the name is. */
  ripple: number
}

const shots = {
  wide: {
    frame: { across: 0.65, horizon: 0.5 },
    eye: [2.5, 20],
    rows: [{ letters: model.rows.joshuabugarin, z: 0, scale: 1 }],
    lighthouse: [10.4, -20],
    boardwalk: { x: -17.2, z: -90, scale: 1.69 },
    sun: [0.055, 0.082],
    moon: [0.175, 0.175],
    boat: { x: -8.9, z: -28, scale: 1.7 },
    ripple: 0.8,
  },
  tall: {
    frame: { across: 0.325, horizon: 0.58 },
    eye: [4.4, 14],
    rows: [
      { letters: model.rows.joshua, z: -6, scale: 1.45 },
      { letters: model.rows.bugarin, z: 0, scale: 1 },
    ],
    lighthouse: [5, -24],
    boardwalk: { x: -17.9, z: -100, scale: 1.52 },
    sun: [-0.02, 0.064],
    moon: [-0.1, 0.082],
    boat: { x: -7.6, z: -30, scale: 1.55 },
    ripple: 0.55,
  },
} satisfies Record<string, Shot>

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  return program
}

/** Compiles every shader at once. Asking for the result too early would freeze the page until it is ready. */
async function build(gl: WebGL2RenderingContext, wired: boolean, check: () => void) {
  const programs = {
    sky: compile(gl, skyVertex, skyFragment),
    solid: compile(gl, solidVertex, solidFragment),
    bulb: compile(gl, bulbVertex, bulbFragment),
    water: compile(gl, waterVertex, waterFragment),
    ...(wired && { ridge: compile(gl, skyVertex, ridgeFragment), wire: compile(gl, solidVertex, wireFragment), grid: compile(gl, waterVertex, meshFragment) }),
  }
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  while (parallel && !Object.values(programs).every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
    await new Promise((done) => setTimeout(done, 16))
    check()
  }
  const pass = (program: WebGLProgram): Pass => ({ program, at: uniforms(gl, program) })
  const { sky, solid, bulb, water, ridge, wire, grid } = programs
  return {
    sky: pass(sky),
    solid: pass(solid),
    bulb: pass(bulb),
    water: pass(water),
    ...(ridge && wire && grid && { wires: { ridge: pass(ridge), wire: pass(wire), grid: pass(grid) } }),
  }
}

function uniforms(gl: WebGL2RenderingContext, program: WebGLProgram) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getAttachedShaders(program)!.map((shader) => gl.getShaderInfoLog(shader)).join('\n') || gl.getProgramInfoLog(program)!)
  }
  const at: Uniforms = {}
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(program, i)!.name.replace('[0]', '')
    at[name] = gl.getUniformLocation(program, name)!
  }
  return at
}

const RIDGE = 0
const MIRROR = 1
const COAST = 2
const NOISE = 3

type Range = { first: number; count: number }

/** Every edge of every part once, as pairs of corners. */
function edges(order: Uint16Array) {
  const lines: number[] = []
  const ranges = new Map<string, Range>()
  for (const [name, { first, count }] of Object.entries(model.parts)) {
    const seen = new Set<number>()
    const start = lines.length
    for (let i = first; i < first + count; i++) {
      const [a, b] = [order[i]!, order[(i - first) % 3 === 2 ? i - 2 : i + 1]!]
      const edge = Math.min(a, b) * 65536 + Math.max(a, b)
      if (seen.has(edge)) continue
      seen.add(edge)
      lines.push(a, b)
    }
    ranges.set(name, { first: start, count: lines.length - start })
  }
  return { lines: new Uint16Array(lines), ranges }
}

async function load(gl: WebGL2RenderingContext, wired: boolean, signal: AbortSignal, check: () => void) {
  const response = await fetch(meshUrl, { signal })
  check()
  const bytes = new Uint8Array(await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  check()
  const [vertices, corners, lights, skyline] = new Uint32Array(bytes.buffer, 0, 4)

  // Every column is stored as differences, one plane of bytes at a time.
  let at = 16
  const read = <T extends Uint8Array | Uint16Array>(out: T, columns: number) => {
    const count = out.length / columns
    for (let column = 0; column < columns; column++) {
      let value = 0
      for (let i = 0; i < count; i++) {
        value += bytes[at + i]! + (out.BYTES_PER_ELEMENT > 1 ? bytes[at + count + i]! * 256 : 0)
        out[i * columns + column] = value
      }
      at += count * out.BYTES_PER_ELEMENT
    }
    return out
  }
  const buffer = (target: number, data: ArrayBufferView<ArrayBuffer>) => {
    gl.bindBuffer(target, gl.createBuffer())
    gl.bufferData(target, data, gl.STATIC_DRAW)
  }
  const texture = (unit: number, format: [inside: number, outside: number, type: number], width: number, height: number, data: ArrayBufferView, wrap: number = gl.CLAMP_TO_EDGE) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, format[0], width, height, 0, format[1], format[2], data)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  }

  const places = read(new Uint16Array(vertices! * 4), 4)
  buffer(gl.ARRAY_BUFFER, places)
  const spots = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer
  buffer(gl.ARRAY_BUFFER, read(new Uint8Array(vertices! * 8), 8))
  const finishes = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer
  const shape = (indices: Uint16Array<ArrayBuffer>) => {
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, spots)
    gl.vertexAttribPointer(0, 4, gl.SHORT, true, 8, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, finishes)
    gl.vertexAttribPointer(1, 2, gl.BYTE, true, 8, 0)
    gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, 8, 2)
    gl.vertexAttribPointer(3, 3, gl.UNSIGNED_BYTE, true, 8, 4)
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i)
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices)
    return array
  }
  // A corner is stored as its distance from the newest vertex so far.
  const order = new Uint16Array(corners!)
  for (let i = 0, newest = 0; i < order.length; i++) {
    const back = bytes[at + i]! + bytes[at + order.length + i]! * 256
    order[i] = newest - back
    if (!back) newest++
  }
  at += order.length * 2
  const mesh = { array: shape(order), ranges: parts as ReadonlyMap<string, Range> }
  const drawn = wired && edges(order)
  const wires = drawn && { array: shape(drawn.lines), ranges: drawn.ranges }

  const bulbs = gl.createVertexArray()
  gl.bindVertexArray(bulbs)
  buffer(gl.ARRAY_BUFFER, read(new Uint16Array(lights! * 4), 4))
  gl.vertexAttribPointer(0, 4, gl.SHORT, false, 8, 0)
  gl.enableVertexAttribArray(0)
  gl.bindVertexArray(null)

  const heights = Float32Array.from(read(new Uint16Array(skyline! * 3), 3), (value) => value / 65535)
  texture(RIDGE, [gl.RGB16F, gl.RGB, gl.FLOAT], skyline!, 1, heights)
  let seed = 11 // the same clouds every time, so the still picture matches
  const random = Uint8Array.from({ length: 256 * 256 }, () => (seed = (seed * 48271) % 0x7fffffff))
  texture(NOISE, [gl.R8, gl.RED, gl.UNSIGNED_BYTE], 256, 256, random, gl.REPEAT)

  /** Draws the map of the foam for a height of the water against the jetty. */
  const flood = (height: number) => texture(COAST, [gl.R8, gl.RED, gl.UNSIGNED_BYTE], ...SHORE.cells, shoreline(jetty, height))
  const { first, count, scale } = model.parts.coast
  const jetty = new Float32Array(count * 3)
  const signed = new Int16Array(places.buffer)
  for (let i = 0; i < count; i++) for (let axis = 0; axis < 3; axis++) jetty[i * 3 + axis] = (signed[order[first + i]! * 4 + axis]! / 32767) * scale
  return { mesh, wires, bulbs, flood }
}

const turn = (pitch: number, yaw: number, roll: number) => {
  const [a, b, c, d, e, f] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)]
  return [c * e + d * b * f, a * f, -d * e + c * b * f, -c * f + d * b * e, a * e, d * f + c * b * e, d * a, -b, c * a]
}
const upright = turn(0, 0, 0)

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const linear = (value: number) => (value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const channels = (hex: string) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255))
const palette = Object.values(tones).map((times) => times.map(channels))

const mix = (from: number, to: number, t: number) => from + (to - from) * t
const encoded = (value: number) => (value < 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)
const sand = Object.keys(tones).indexOf('page')

/** Every tone between morning (0), sunset (0.5) and night (1). */
function tonesAt(night: number, dim: number, dark: number) {
  const from = night < 0.5 ? 0 : 1
  const all = palette.map((times) => times[from]!.map((value, i) => mix(value, times[from + 1]![i]!, night * 2 - from)))
  // The sand runs into the page, which fades straight from its colour of the hour to its night.
  const [day, late, black] = palette[sand]!
  all[sand] = day!.map((value, i) => linear(mix(encoded(mix(value, late![i]!, dim)), encoded(black![i]!), dark)))
  return new Float32Array(all.flat())
}

interface Thing {
  part: string
  at: Spot
  scale: number
  /** Height of the water under it. */
  level?: number
  turn?: number[]
  tint?: string
  flap?: number
  /** How soon its reflection fades with height. */
  fade?: number
  lit?: number
  /** How much light each third of its bulbs gives, when one of them is loose. */
  flick?: [number, number, number]
}

const parts = new Map(Object.entries(model.parts))
const bulbs = new Map(Object.entries(model.lights))
const cars = ['#dd8871', '#8fb7b5', '#f0cf8c', '#c9b3cf', '#a9c08d', '#f3d3c8']
const steady: [number, number, number] = [1, 1, 1]
const [warm, green, warmGlass, greenGlass, offGlass, signGlass] = [[1, 0.74, 0.42], [0.5, 1, 0.8], [1, 0.96, 0.84], [0.85, 1, 0.93], [0.93, 0.84, 0.7], [0.98, 0.8, 0.72]].map((color) => new Float32Array(color))

/** Where everything is at a moment. The scene arrives over the first few seconds. */
function arrange(shot: Shot, { time, since, night, sea, boat }: Moment, waves: readonly Wave[], across: number, eye: number) {
  const things: Thing[] = []
  const [lx, lz] = shot.lighthouse
  const after = (start: number, length: number) => 1 - (1 - clamp((since - start) / length)) ** 3

  const letters = shot.rows.flatMap(({ letters, z, scale }) => {
    const middle = (letters[0]!.x - letters[0]!.half + letters.at(-1)!.x + letters.at(-1)!.half) / 2
    return letters.map(({ char, x, half }) => ({ char, x: (x - middle) * scale, z, half: half * scale, scale }))
  })
  // The whole name hits the water as one, and sends one ripple out.
  const name: Row = {
    left: Math.min(...letters.map(({ x, half }) => x - half)),
    right: Math.max(...letters.map(({ x, half }) => x + half)),
    z: (letters[0]!.z + letters.at(-1)!.z) / 2,
    size: WAVE.size * shot.ripple,
    start: splash(letters.length),
  }
  const loose = since > 4 ? flicker(since, letters.length) : undefined

  const buoys = new Float32Array(BUOYS * 4)
  const pushes = new Float32Array(BUOYS)
  letters.forEach(({ char, x, z, half, scale }, i) => {
    const { y, dx, dz } = swell(waves, x, z, eye - z, time)
    // Each letter is let go from under the water, shoots out of it, drops back and settles. Its bulbs come on as the sun goes down and are at their brightest at night.
    const age = since - release(i)
    const sway = age > 0 ? Math.exp(-age * 3.2) * Math.sin(age * 7 + i) * 0.05 : 0
    const on = clamp((age - 0.6) * 3) * (age < 1.4 && Math.sin(age * 60) > 0.4 ? 0.3 : 1) * clamp((night - 0.06 - i * 0.01) / 0.75)
    const flick = loose?.letter === i ? ([-0.03, 0, 0.03].map((shift) => brightness(loose, since + shift)) as [number, number, number]) : undefined
    things.push({
      part: char,
      at: [x, y + pop(age) * scale, z],
      scale,
      level: y,
      turn: turn(dz * 0.7, 0, dx * 0.8 + sway),
      fade: 1.7 / scale,
      lit: on,
      flick,
    })
    buoys.set([x, z, half, age], i * 4)
    pushes[i] = scale
  })

  // The water stays where it is in the picture, so the tide moves the jetty.
  things.push({ part: 'coast', at: [lx, -sea.tide, lz], scale: 1, lit: 0.25 + night })

  const fair = shot.boardwalk
  const on = (0.35 + 0.65 * night) * after(1.4, 0.8)
  things.push({ part: 'boardwalk', at: [fair.x, 0, fair.z], scale: fair.scale, lit: on })
  const [hx, hy, hz] = model.wheel.hub
  const hub: Spot = [fair.x + hx! * fair.scale, hy! * fair.scale, fair.z + hz! * fair.scale]
  const spin = time * 0.12
  things.push({ part: 'wheel', at: hub, scale: fair.scale, turn: turn(0, 0, spin), lit: on })
  for (let k = 0; k < 12; k++) {
    const angle = spin + (k * Math.PI) / 6
    const arm = model.wheel.radius * fair.scale
    things.push({ part: 'gondola', at: [hub[0] + Math.cos(angle) * arm, hub[1] + Math.sin(angle) * arm, hub[2]], scale: fair.scale, tint: cars[k % cars.length]! })
  }
  // The Giant Dipper's train goes around, then waits for passengers.
  const { heights, step, length } = model.train
  const rail = (x: number) => heights[Math.min(heights.length - 1, Math.max(0, Math.round(x / step)))]!
  const ride = (time * 1.5) % (length + 8)
  for (let k = 0; k < 4; k++) {
    const x = ride - k * 0.5
    if (x < 0 || x > length - step) continue
    const lift = rail(x) + (rail(x + step) - rail(x)) * ((x / step) % 1)
    things.push({
      part: 'gondola',
      at: [fair.x + (model.train.x + x) * fair.scale, (lift + 0.3) * fair.scale, fair.z + model.train.z * fair.scale],
      scale: 0.9 * fair.scale,
      turn: turn(0, 0, Math.atan((rail(x + step) - rail(x - step)) / (2 * step))),
      tint: cars[0]!,
    })
  }

  // The sloop drifts right, out of the picture and back in on the left. The swell reaches it a few seconds after the name comes out.
  // It comes from the viewer, so a real hull would roll toward and away from us. Most of the rock is drawn as a sway in the picture instead.
  const { x, z, scale } = shot.boat
  const span = across * (shot.eye[1] + 1 - z) + 1.5 * scale // the pointer can move the view a little to each side
  const bx = drift(x + boat.shift, time, span)
  const long = swell(waves, bx, z, eye - z, time)
  const wash = surface(bx, z, since, name)
  const lean = rock(bx, z, since, { ...name, size: WAVE.size })
  things.push({
    part: 'sloop',
    at: [bx, long.y + wash.y, z],
    scale,
    level: long.y + wash.y,
    turn: turn(long.dz * 0.6 + lean.heel * 0.4, 0.35 + 0.12 * Math.sin(time * 0.04 + 1), long.dx * 0.6 + lean.pitch + lean.heel + boat.tug - 0.02),
  })

  // Gulls wheel around the lighthouse. They glide, then beat their wings for a moment.
  for (let k = 0; k < 4; k++) {
    const around = time * (0.3 - k * 0.04) + k * 2.1
    const far = 3.4 + k * 1.4 + 16 * (1 - after(0.6, 3.4))
    const beat = Math.max(0, Math.sin(time * 0.7 + k * 2)) * Math.sin(time * 9 + k)
    things.push({
      part: 'gull',
      at: [lx + Math.cos(around) * far, 6.3 - sea.tide + k * 0.7 + Math.sin(around * 1.7) * 0.4, lz + Math.sin(around) * far],
      scale: 0.42,
      turn: turn(0.4, -around - Math.PI / 2, 0),
      flap: 0.1 + beat * 0.45,
    })
  }
  return { things, buoys, pushes, name }
}

export interface Moment {
  time: number
  /** Seconds since the scene arrived. */
  since: number
  /** From morning (0) over sunset (0.5) to night (1). */
  night: number
  /** How far the light page around the scene has gone to its sunset colours. */
  dim: number
  /** How far the page around the scene has gone from its light theme (0) to its dark one (1). */
  dark: number
  /** Where the pointer moves the view. */
  look: { x: number; y: number }
  sea: Sea
  boat: Boat
  /** Where the finished picture ends and the wireframe starts, as a share of the width. */
  cut?: number
}

export interface Coast {
  draw(moment: Moment): void
  resize(sharpness: number): void
  /** What a hand can take hold of at a spot of the picture, given as shares of its width and height. */
  at(x: number, y: number): 'boat' | 'lighthouse' | undefined
  /** How many letter heights the picture is wide where the sloop is. */
  reach(): number
}

/** The room the sloop and the lighthouse take up: from left to right, and from bottom to top. */
const rooms = { sloop: [-1.3, 1.6, -0.3, 3.9], coast: [-1.2, 1.2, 1.3, 7.9] } as const

/** The live scene. It lines up with the frame around the still picture, which site.css sizes. `wired` gets the wireframe ready too. */
export async function coast(canvas: HTMLCanvasElement, frame: HTMLElement, wired: boolean, signal: AbortSignal): Promise<Coast> {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true })
  if (!context) throw new Error('WebGL2 is not available')
  const gl = context
  function check() {
    signal.throwIfAborted()
    if (gl.isContextLost()) throw new Error('The graphics context was lost')
  }
  check()
  const [pass, shapes] = await Promise.all([build(gl, wired, check), load(gl, wired, signal, check)])
  check()
  const empty = gl.createVertexArray()
  const grid = [170, 100] as const

  const mirror = gl.createTexture()
  const depth = gl.createRenderbuffer()
  const target = gl.createFramebuffer()
  let shot: Shot = shots.wide
  let lens: [number, number, number, number] = [1, 1, 0, 0]
  /** Where the sea ends on the sand, as a tangent above the bottom of the picture. */
  let sand = 0.02
  /** The height of the water the foam was last drawn for. */
  let flooded = NaN
  let eye: Spot = [0, 0, 0]
  let things: Thing[] = []

  function resize(sharpness: number) {
    const { clientWidth: width, clientHeight: height } = canvas
    const scale = Math.min(devicePixelRatio, 2) * sharpness
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    shot = frame.offsetWidth > frame.offsetHeight ? shots.wide : shots.tall
    const across = (shot.frame.across * width) / frame.offsetWidth
    const upright = (across * height) / width
    const horizon = (frame.offsetTop + frame.offsetHeight * shot.frame.horizon) / height
    lens = [across, upright, upright * (2 * horizon - 1), (2 * across) / canvas.width]
    // The sea always runs on beyond the foot of the name, whatever the shape of the window.
    const below = (1 - horizon) * height * ((2 * across) / width)
    sand = Math.min(0.03, Math.max(0, below - (shot.eye[0] + 0.05) / shot.eye[1] - 0.065))

    const [w, h] = [canvas.width >> 1, canvas.height >> 1]
    gl.activeTexture(gl.TEXTURE0 + MIRROR)
    gl.bindTexture(gl.TEXTURE_2D, mirror)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  }

  function draw(moment: Moment) {
    const { time, since, night, dim, dark, look, sea } = moment
    const [w, h] = [canvas.width, canvas.height]
    if (!(Math.abs(sea.tide - flooded) < 0.03)) shapes.flood((flooded = sea.tide))
    const settle = (1 - clamp(since / 2.8)) ** 3
    eye = [look.x * shot.frame.across, shot.eye[0] + look.y * 0.2 + settle * 1.6, shot.eye[1] + settle * 4]
    const [lx, lz] = shot.lighthouse
    const angle = (time / 20) * 2 * Math.PI + 0.6
    const waves = wavesOf(sea)
    const wave = new Float32Array(waves.flatMap(({ x, z, speed, phase }) => [x, z, (phase - speed * time) % (2 * Math.PI), 0]))
    const heights = new Float32Array(waves.map(({ height }) => height))
    const tone = tonesAt(night, dim, dark)
    const { buoys, pushes, name, ...placed } = arrange(shot, moment, waves, lens[0], eye[2])
    things = placed.things
    const nightfall = clamp(night * 1.6 - 0.6)

    const share = ({ program, at }: Pass, pixel = lens[3]) => {
      gl.useProgram(program)
      gl.uniform3fv(at.uTone ?? null, tone)
      gl.uniform3f(at.uEye ?? null, ...eye)
      gl.uniform4f(at.uLens ?? null, lens[0], lens[1], lens[2], pixel)
      gl.uniform3f(at.uLamp ?? null, lx, model.lamp - sea.tide, lz)
      gl.uniform2f(at.uBeam ?? null, Math.cos(angle), Math.sin(angle))
      gl.uniform2f(at.uSun ?? null, shot.sun[0], shot.sun[1] - night * 0.24 - settle * 0.05)
      gl.uniform2f(at.uMoon ?? null, shot.moon[0], shot.moon[1] - (1 - night) * 0.2 - settle * 0.03)
      gl.uniform1f(at.uNight ?? null, nightfall)
      gl.uniform1f(at.uTime ?? null, time)
      gl.uniform1i(at.uRidge ?? null, RIDGE)
      gl.uniform1i(at.uNoise ?? null, NOISE)
      gl.uniform4fv(at.uWave ?? null, wave)
      gl.uniform1fv(at.uHeight ?? null, heights)
    }

    const put = ({ at }: Pass, { at: spot, scale, level = 0, turn = upright, lit = 0 }: Thing, size: number, dim = 1) => {
      gl.uniform3f(at.uAt!, ...spot)
      gl.uniform1f(at.uScale!, scale * size)
      gl.uniform1f(at.uLevel!, level)
      gl.uniform1f(at.uLit!, lit * dim)
      gl.uniformMatrix3fv(at.uTurn!, false, turn)
    }
    const solids = (using: Pass, flip: number, mode: number, { array, ranges }: { array: WebGLVertexArrayObject; ranges: ReadonlyMap<string, Range> }) => {
      share(using, lens[3] * (flip < 0 ? 2 : 1))
      gl.uniform1f(using.at.uFlip!, flip)
      gl.bindVertexArray(array)
      for (const thing of things) {
        const { first, count } = ranges.get(thing.part)!
        put(using, thing, parts.get(thing.part)!.scale, thing.flick?.[1])
        gl.uniform1f(using.at.uFlap!, thing.flap ?? 0)
        gl.uniform1f(using.at.uFade!, thing.fade ?? 0.06)
        gl.uniform3fv(using.at.uTint!, channels(thing.tint ?? '#ffffff'))
        gl.drawElements(mode, count, gl.UNSIGNED_SHORT, first * 2)
      }
    }
    const objects = (flip: number) => {
      const pixel = lens[3] * (flip < 0 ? 2 : 1)
      solids(pass.solid, flip, gl.TRIANGLES, shapes.mesh)
      share(pass.bulb, pixel)
      gl.uniform1f(pass.bulb.at.uFlip!, flip)
      gl.bindVertexArray(shapes.bulbs)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      for (const thing of things) {
        const some = bulbs.get(thing.part)
        if (!some) continue
        put(pass.bulb, thing, 1)
        gl.uniform3fv(pass.bulb.at.uFlick!, thing.flick ?? steady)
        // The lamp is green, like the real light. The signs are warm.
        gl.uniform3fv(pass.bulb.at.uHue!, thing.part === 'coast' ? green : warm)
        gl.uniform3fv(pass.bulb.at.uGlass!, thing.part === 'coast' ? greenGlass : warmGlass)
        gl.uniform3fv(pass.bulb.at.uOff!, thing.part.length === 1 ? signGlass : offGlass)
        gl.drawArrays(gl.POINTS, some.first, some.count)
      }
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.activeTexture(gl.TEXTURE0 + MIRROR)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, w >> 1, h >> 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    objects(-1)
    gl.bindTexture(gl.TEXTURE_2D, mirror)
    gl.generateMipmap(gl.TEXTURE_2D)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const cut = Math.round(w * (moment.cut ?? 1))
    if (pass.wires && shapes.wires && cut < w) {
      const { ridge, wire, grid: water } = pass.wires
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(cut, 0, w - cut, h)
      gl.bindVertexArray(empty)
      share(water)
      gl.uniform2i(water.at.uGrid!, ...grid)
      gl.drawArrays(gl.TRIANGLES, 0, grid[0] * grid[1] * 6)
      share(ridge)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1, 2)
      gl.useProgram(wire.program)
      gl.uniform1f(wire.at.uLine!, 0)
      solids(wire, 1, gl.TRIANGLES, shapes.mesh)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.uniform1f(wire.at.uLine!, 1)
      solids(wire, 1, gl.LINES, shapes.wires)
      gl.scissor(0, 0, cut, h)
    }
    gl.bindVertexArray(empty)
    share(pass.water)
    const { at } = pass.water
    gl.uniform1i(at.uMirror!, MIRROR)
    gl.uniform1i(at.uCoast!, COAST)
    gl.uniform2f(at.uSize!, w, h)
    gl.uniform2i(at.uGrid!, ...grid)
    gl.uniform4f(at.uShore!, lx + SHORE.low[0], lz + SHORE.low[1], ...SHORE.size)
    gl.uniform4fv(at.uBuoy!, buoys)
    gl.uniform1fv(at.uPush!, pushes)
    gl.uniform4f(at.uRow!, name.left, name.right, name.z, since - name.start)
    gl.uniform1f(at.uPulse!, name.size)
    gl.uniform1f(at.uSand!, sand - settle * 0.16)
    gl.drawArrays(gl.TRIANGLES, 0, grid[0] * grid[1] * 6)
    share(pass.sky)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    objects(1)
    gl.disable(gl.SCISSOR_TEST)
  }

  function at(x: number, y: number) {
    const side = (x * 2 - 1) * lens[0]
    const up = (1 - y * 2) * lens[1] + lens[2]
    const inside = (part: keyof typeof rooms) =>
      things.some(({ part: name, at, scale }) => {
        const far = eye[2] - at[2]
        const [across, above] = [(eye[0] + side * far - at[0]) / scale, (eye[1] + up * far - at[1]) / scale]
        const [left, right, low, high] = rooms[part]
        return name === part && across > left && across < right && above > low && above < high
      })
    return inside('coast') ? 'lighthouse' : inside('sloop') ? 'boat' : undefined
  }

  return { draw, resize, at, reach: () => 2 * lens[0] * (eye[2] - shot.boat.z) }
}
