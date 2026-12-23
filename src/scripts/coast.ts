import meshUrl from '../assets/coast.bin?url'
import model from '../data/coast.json'

/*
 * The front page scene: my name afloat in the bay, Walton Lighthouse, and the Santa Cruz Mountains.
 * One unit is the height of a letter. Everything is a shade of grey, so shaders pass single floats around.
 */

const WAVES = 22
const LONG = 6

// Direction in degrees from +x, wavelength, height. The first ones carry the letters, the rest only bend the light.
const waves = [
  [6, 14, 0.078],
  [-16, 9, 0.034],
  [30, 6.2, 0.02],
  [-38, 4.4, 0.012],
  [58, 3.4, 0.008],
  [-64, 2.6, 0.006],
  ...Array.from({ length: WAVES - LONG }, (_, i) => {
    const length = 2.2 * 0.82 ** i
    return [((i * 137.5) % 150) - 75, length, 0.0026 * length ** 1.12]
  }),
].map(([angle, length, height], i) => {
  const k = (2 * Math.PI) / length!
  const turn = (angle! * Math.PI) / 180
  return { x: k * Math.cos(turn), z: k * Math.sin(turn), speed: 0.42 * Math.sqrt(9.8 * k), phase: i * 2.4, height: height! }
})

const common = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uEye, uLamp;
uniform vec4 uLens; // half width, half height, horizon, one pixel. All tangents.
uniform vec2 uBeam, uMoon;
uniform float uNight, uPage;
uniform sampler2D uRidge;

float shade(float day, float night) { return mix(day, night, uNight); }
float srgb(float c) { return c < .0031308 ? c * 12.92 : 1.055 * pow(c, 1. / 2.4) - .055; }
float linear(float c) { return c < .04045 ? c / 12.92 : pow((c + .055) / 1.055, 2.4); }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }

float haze() { return shade(.74, .017); }

// Sky, moon and ridges along a direction. Blur softens every edge by that tangent.
float sky(vec3 d, float blur) {
  float up = d.y / max(length(d.xz), 1e-4), side = d.x / max(-d.z, 1e-4);
  float c = mix(uPage, haze(), exp(-max(up, 0.) * shade(9., 7.)));
  vec2 m = vec2(side, d.y / max(-d.z, 1e-4)) - uMoon;
  float r = length(m), size = .019;
  c += shade(.04, .014) * exp(-r * 8.) + shade(.03, .03) * exp(-r * 36.);
  float seas = exp(-dot(m + vec2(.007, -.004), m + vec2(.007, -.004)) * 14e3) + exp(-dot(m - vec2(.005, .005), m - vec2(.005, .005)) * 24e3) * .8 + exp(-dot(m + vec2(.002, .008), m + vec2(.002, .008)) * 3e4) * .6;
  c = mix(c, shade(.985, .86 - seas * .16 - r * 5.), smoothstep(size + blur, size - blur, r));
  vec3 ridge = texture(uRidge, vec2(side * .92 + .5, .5)).rgb;
  float edge = max(blur, uLens.w * .7);
  vec3 tone = uNight * vec3(.0098, .0066, .0036) + (1. - uNight) * vec3(.54, .33, .17);
  for (int i = 0; i < 3; i++) {
    float mist = exp(-max(up, 0.) * shade(30., 34.)) * (i == 2 ? .72 : .9);
    c = mix(c, mix(tone[i], haze(), mist), smoothstep(-edge, edge, ridge[i] - up));
  }
  return c;
}

// Light the lamp's two beams scatter towards the eye, up to a distance.
float beam(vec3 from, vec3 d, float far) {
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
  return sum * uNight;
}

// How much of the beam lands on a point.
float lit(vec3 p) {
  vec2 d = p.xz - uLamp.xz;
  return exp((abs(dot(normalize(d), uBeam)) - 1.) * 95.) * uNight;
}

vec4 finish(float c, float alpha) {
  return vec4(vec3(clamp(srgb(c) + grain(gl_FragCoord.xy) / 200., 0., 1.)) * alpha, alpha);
}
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
void main() {
  vec3 d = normalize(vec3(vAt.x * uLens.x, vAt.y * uLens.y + uLens.z, -1));
  color = finish(sky(d, uLens.w) + beam(uEye, d, 400.) * .012, 1.);
}`

const solidVertex = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in float aMaterial;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in float aOpen;
uniform vec3 uEye;
uniform vec4 uLens;
uniform mat3 uTurn;
uniform vec3 uAt;
uniform float uScale, uLevel, uFlip, uFlap;
out vec3 vAt, vNormal;
out float vOpen;
flat out int vMaterial;
void main() {
  vAt = uTurn * (aAt * uScale + vec3(0, uFlap * pow(abs(aAt.z * uScale), 1.6), 0)) + uAt;
  vNormal = uTurn * aNormal;
  vOpen = aOpen;
  vMaterial = int(aMaterial);
  vec3 p = vAt;
  if (uFlip < 0.) p.y = 2. * uLevel - p.y;
  p -= uEye;
  float near = .5, far = 400.;
  gl_Position = vec4(p.x / uLens.x, (p.y + uLens.z * p.z) / uLens.y, (-p.z * (far + near) - 2. * far * near) / (far - near), -p.z);
}`

const solidFragment = /* glsl */ `${common}
in vec3 vAt, vNormal;
in float vOpen;
flat in int vMaterial;
uniform float uLevel, uFlip;
uniform bool uLetter;
out vec4 color;
void main() {
  float above = vAt.y - uLevel;
  if (uFlip < 0. && above < -.02) discard;
  vec3 n = normalize(vNormal), to = uEye - vAt;
  float far = length(to);
  vec3 v = to / far, toLamp = normalize(uLamp - vAt);
  float base, gloss;
  if (uLetter) { base = shade(.008, .92); gloss = shade(1.1, .4); }
  else if (vMaterial == 1) { base = shade(.05, .05); gloss = .5; }
  else if (vMaterial == 3) { base = shade(.42, .22); gloss = .1; }
  else { base = shade(.95, .62); gloss = .12; }
  float open = vOpen * vOpen;
  vec3 sun = normalize(vec3(-.62, .62, .48));
  float light = shade(.62, .15) * mix(.55, 1., n.y * .5 + .5) * open;
  light += shade(.52, .42) * max(dot(n, sun) * .75 + .25, 0.) * mix(.5, 1., open);
  light += lit(vAt) * (max(dot(n, toLamp), 0.) + .35) * (uLetter ? .75 : .2) * open;
  if (uLetter) light = light * mix(.55, 1.2, smoothstep(-.02, .8, above)) + uNight * .2;
  float c = base * light;
  vec3 shine = reflect(-v, n);
  c += gloss * shade(.55, .30) * pow(max(dot(shine, sun), 0.), 24.) * open;
  float edge = pow(1. - max(dot(n, v), 0.), 5.);
  c += (.02 + .6 * edge) * gloss * sky(shine * vec3(1, 1, -1), .12) * open;
  if (vMaterial == 2) c = shade(.45, .9);
  c = mix(c, haze(), 1. - exp(-max(far - 21., 0.) * shade(.009, .005)));
  c += beam(uEye, -v, far) * .012;
  color = finish(c, 1.);
}`

const waterVertex = /* glsl */ `#version 300 es
uniform vec3 uEye;
uniform vec4 uLens;
uniform vec4 uWave[${WAVES}];
uniform float uHeight[${WAVES}];
uniform ivec2 uGrid;
out vec3 vAt;
void main() {
  int cell = gl_VertexID / 6, corner = gl_VertexID % 6;
  ivec2 at = ivec2(cell % uGrid.x, cell / uGrid.x) + ivec2(corner == 1 || corner == 2 || corner == 4, corner == 2 || corner == 4 || corner == 5);
  vec2 f = vec2(at) / vec2(uGrid);
  float nearest = uEye.y / (uLens.y - uLens.z) * .8;
  float far = 1. / mix(1. / nearest, 1. / 380., f.y);
  vec3 p = vec3((f.x * 2. - 1.) * 1.1 * uLens.x * far, 0, uEye.z - far);
  p.x += uEye.x;
  for (int i = 0; i < ${LONG}; i++) p.y += uHeight[i] * sin(dot(uWave[i].xy, p.xz) + uWave[i].z) * exp(-far * .02);
  vAt = p;
  p -= uEye;
  float near = .5, deep = 400.;
  gl_Position = vec4(p.x / uLens.x, (p.y + uLens.z * p.z) / uLens.y, (-p.z * (deep + near) - 2. * deep * near) / (deep - near), -p.z);
}`

const waterFragment = /* glsl */ `${common}
in vec3 vAt;
uniform vec4 uWave[${WAVES}];
uniform float uHeight[${WAVES}];
uniform sampler2D uMirror;
uniform vec2 uSize;
out vec4 color;
void main() {
  vec3 to = uEye - vAt;
  float far = length(to);
  vec3 v = to / far;
  // Waves smaller than a pixel would shimmer. Trade them for roughness.
  float pixel = far * uLens.w;
  vec2 foot = vec2(pixel, pixel / max(v.y, .01));
  vec2 slope = vec2(0);
  float rough = 0.;
  for (int i = 0; i < ${WAVES}; i++) {
    vec2 k = uWave[i].xy;
    float keep = exp(-.3 * dot(k * k, foot * foot));
    slope += uHeight[i] * k * cos(dot(k, vAt.xz) + uWave[i].z) * keep;
    rough += uHeight[i] * uHeight[i] * dot(k, k) * (1. - keep * keep);
  }
  vec3 n = normalize(vec3(-slope.x, 1, -slope.y));
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + .002;
  float blur = .008 + sqrt(rough) * 1.1;
  float mirror = sky(r, blur);
  float moon = length(vec2(r.x / -r.z - uMoon.x, (r.y - uMoon.y) * .55));
  mirror += shade(.05, .5) * exp(-moon * moon / (.0011 + rough * .6));

  // A reflection sits still at the waterline and wanders more the further it is from its object.
  vec2 uv = gl_FragCoord.xy / uSize;
  float reach = smoothstep(-24., 6., vAt.z);
  uv += vec2(slope.x * .10, -abs(slope.y) * .34 + slope.y * .16) * reach;
  vec4 solid = textureLod(uMirror, uv, 1. + 2.2 * reach);
  mirror = mix(mirror, linear(solid.r / max(solid.a, .001)), solid.a);

  float fresnel = .04 + .96 * pow(1. - max(dot(n, v), 0.), shade(3.4, 4.));
  float c = mix(shade(.30, .0042) * (1. + vAt.y * shade(1.4, 3.)), mirror, fresnel);
  c += lit(vAt) * .012;
  c = mix(c, haze(), 1. - exp(-far * shade(.012, .008)));
  c += beam(uEye, -v, far) * .012;
  color = finish(c, smoothstep(0., .34, gl_FragCoord.y / uSize.y));
}`

type Uniforms = Record<string, WebGLUniformLocation>
type Pass = { program: WebGLProgram; at: Uniforms }
type Row = [string, number][]

interface Shot {
  /** What the still picture shows: half its width as a tangent, and how far down the horizon is. */
  still: { across: number; horizon: number }
  eye: [height: number, distance: number]
  rows: { letters: Row; z: number; scale: number }[]
  lighthouse: [x: number, z: number]
  moon: [side: number, up: number]
  boat: { x: number; z: number; scale: number }
}

const shots: Record<'wide' | 'tall', Shot> = {
  wide: {
    still: { across: 0.58, horizon: 0.235 / 0.44 },
    eye: [2.1, 20],
    rows: [{ letters: model.rows.joshuabugarin as Row, z: 0, scale: 1 }],
    lighthouse: [11, -20],
    moon: [-0.21, 0.135],
    boat: { x: -5.3, z: -27, scale: 0.95 },
  },
  tall: {
    still: { across: 3.75 / 14, horizon: 0.4 },
    eye: [5, 14],
    rows: [
      { letters: model.rows.joshua as Row, z: -7, scale: 1.6 },
      { letters: model.rows.bugarin as Row, z: 0, scale: 1 },
    ],
    lighthouse: [4, -24],
    moon: [-0.13, 0.115],
    boat: { x: -4.1, z: -40, scale: 0.95 },
  },
}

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
async function build(gl: WebGL2RenderingContext, sources: [vertex: string, fragment: string][], check: () => void) {
  const programs = sources.map(([vertex, fragment]) => compile(gl, vertex, fragment))
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  while (parallel && !programs.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
    await new Promise((done) => setTimeout(done, 16))
    check()
  }
  return programs.map((program) => ({ program, at: uniforms(gl, program) }))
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

async function load(gl: WebGL2RenderingContext, signal: AbortSignal, check: () => void) {
  const response = await fetch(meshUrl, { signal })
  check()
  const bytes = new Uint8Array(await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  check()
  const [vertices, corners] = new Uint32Array(bytes.buffer, 0, 2)

  // Every column is stored as differences, one plane of bytes at a time.
  let at = 8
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

  const mesh = gl.createVertexArray()
  gl.bindVertexArray(mesh)
  buffer(gl.ARRAY_BUFFER, read(new Uint16Array(vertices! * 4), 4))
  gl.vertexAttribPointer(0, 3, gl.SHORT, true, 8, 0)
  gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, 8, 6)
  buffer(gl.ARRAY_BUFFER, read(new Uint8Array(vertices! * 4), 4))
  gl.vertexAttribPointer(2, 3, gl.BYTE, true, 4, 0)
  gl.vertexAttribPointer(3, 1, gl.UNSIGNED_BYTE, true, 4, 3)
  for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i)
  buffer(gl.ELEMENT_ARRAY_BUFFER, read(new Uint16Array(corners!), 1))
  gl.bindVertexArray(null)

  const heights = Float32Array.from(read(new Uint16Array((bytes.length - at) / 2), 3), (value) => value / 65535)
  const ridge = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, ridge)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, heights.length / 3, 1, 0, gl.RGB, gl.FLOAT, heights)
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  return mesh
}

/** Height and slope of the long waves, in step with the water shader. */
function swell(x: number, z: number, time: number) {
  let [y, dx, dz] = [0, 0, 0]
  for (const wave of waves.slice(0, LONG)) {
    const at = wave.x * x + wave.z * z + wave.phase - wave.speed * time
    y += wave.height * Math.sin(at)
    dx += wave.height * wave.x * Math.cos(at)
    dz += wave.height * wave.z * Math.cos(at)
  }
  return { y, dx, dz }
}

const turn = (pitch: number, yaw: number, roll: number) => {
  const [a, b, c, d, e, f] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)]
  return [c * e + d * b * f, a * f, -d * e + c * b * f, -c * f + d * b * e, a * e, d * f + c * b * e, d * a, -b, c * a]
}

const linear = (value: number) => (value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)

export interface Coast {
  draw(time: number, night: number, look: { x: number; y: number }): void
  resize(sharpness: number): void
}

/** The live scene. It lines up with the still picture behind it, so site.css frames both. */
export async function coast(canvas: HTMLCanvasElement, still: HTMLImageElement, page: { day: number; night: number }, signal: AbortSignal): Promise<Coast> {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true })
  if (!context) throw new Error('WebGL2 is not available')
  const gl = context
  function check() {
    signal.throwIfAborted()
    if (gl.isContextLost()) throw new Error('The graphics context was lost')
  }
  check()
  const [[skyPass, solid, water], mesh] = await Promise.all([
    build(gl, [
      [skyVertex, skyFragment],
      [solidVertex, solidFragment],
      [waterVertex, waterFragment],
    ], check) as Promise<[Pass, Pass, Pass]>,
    load(gl, signal, check),
  ])
  check()
  const empty = gl.createVertexArray()
  const grid = [220, 130] as const

  const mirror = gl.createTexture()
  const depth = gl.createRenderbuffer()
  const target = gl.createFramebuffer()
  let shot = shots.wide
  let lens: [number, number, number, number] = [1, 1, 0, 0]
  const eye = [0, 0, 0]

  function resize(sharpness: number) {
    const { clientWidth: width, clientHeight: height } = canvas
    const scale = Math.min(devicePixelRatio, 2) * sharpness
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    shot = still.offsetWidth > still.offsetHeight ? shots.wide : shots.tall
    const across = (shot.still.across * width) / still.offsetWidth
    const upright = (across * height) / width
    const horizon = (still.offsetTop + still.offsetHeight * shot.still.horizon) / height
    lens = [across, upright, upright * (2 * horizon - 1), (2 * across) / canvas.width]

    const [w, h] = [canvas.width >> 1, canvas.height >> 1]
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, mirror)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.generateMipmap(gl.TEXTURE_2D)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  }

  function draw(time: number, night: number, look: { x: number; y: number }) {
    const [w, h] = [canvas.width, canvas.height]
    eye[0] = look.x * 0.7
    eye[1] = shot.eye[0] + look.y * 0.2
    eye[2] = shot.eye[1]
    const [lx, lz] = shot.lighthouse
    const angle = (time / 20) * 2 * Math.PI + 0.6
    const wave = new Float32Array(waves.flatMap(({ x, z, speed, phase }) => [x, z, (phase - speed * time) % (2 * Math.PI), 0]))
    const heights = new Float32Array(waves.map(({ height }) => height))

    const share = ({ program, at }: Pass) => {
      gl.useProgram(program)
      gl.uniform3f(at.uEye!, eye[0]!, eye[1]!, eye[2]!)
      gl.uniform4f(at.uLens!, ...lens)
      gl.uniform3f(at.uLamp ?? null, lx, 5.78, lz)
      gl.uniform2f(at.uBeam ?? null, Math.cos(angle), Math.sin(angle))
      gl.uniform2f(at.uMoon ?? null, ...shot.moon)
      gl.uniform1f(at.uNight ?? null, night)
      gl.uniform1f(at.uPage ?? null, linear(page.day) * (1 - night) + linear(page.night) * night)
      gl.uniform1i(at.uRidge ?? null, 0)
      gl.uniform4fv(at.uWave ?? null, wave)
      gl.uniform1fv(at.uHeight ?? null, heights)
    }

    const part = (name: keyof typeof model.parts, at: [number, number, number], scale: number, level: number, matrix: number[], { letter = false, flap = 0 } = {}) => {
      const { first, count, scale: size } = model.parts[name]
      gl.uniform3f(solid.at.uAt!, ...at)
      gl.uniform1f(solid.at.uScale!, scale * size)
      gl.uniform1f(solid.at.uLevel!, level)
      gl.uniform1f(solid.at.uFlap!, flap)
      gl.uniform1i(solid.at.uLetter!, Number(letter))
      gl.uniformMatrix3fv(solid.at.uTurn!, false, matrix)
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2)
    }

    const solids = (flip: number) => {
      share(solid)
      gl.uniform1f(solid.at.uFlip!, flip)
      gl.bindVertexArray(mesh)
      for (const { letters, z, scale } of shot.rows) {
        const [first, last] = [letters[0]![1], letters.at(-1)![1]]
        for (const [char, x] of letters) {
          const at = (x - (first + last) / 2) * scale
          const { y, dx, dz } = swell(at, z, time)
          part(char as keyof typeof model.parts, [at, y - 0.04 * scale, z], scale, y, turn(dz * 0.7, 0, dx * 0.8), { letter: true })
        }
      }
      part('coast', [lx, 0, lz], 1, 0, turn(0, 0, 0))
      const { x, z, scale } = shot.boat
      const reach = lens[0] * (eye[2]! - z) + 2
      const drift = ((x + time * 0.13 + reach) % (reach * 2)) - reach
      const boat = swell(drift, z, time)
      part('sloop', [drift, boat.y, z], scale, boat.y, turn(boat.dz * 0.6, 0.35, boat.dx * 0.6 - 0.02))
      if (flip < 0) return
      // Gulls wheel around the lighthouse. They glide, then beat their wings for a moment.
      for (let i = 0; i < 3; i++) {
        const around = time * (0.3 - i * 0.05) + i * 2.4
        const wide = 3.8 + i * 1.3
        const beat = Math.max(0, Math.sin(time * 0.7 + i * 2)) * Math.sin(time * 9 + i)
        const spot: [number, number, number] = [lx + Math.cos(around) * wide, 4.3 + i * 0.6 + Math.sin(around * 1.7) * 0.4, lz + Math.sin(around) * wide]
        part('gull', spot, 0.4, 0, turn(0.4, -around - Math.PI / 2, 0), { flap: 0.1 + beat * 0.45 })
      }
    }

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, w >> 1, h >> 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    solids(-1)
    gl.bindTexture(gl.TEXTURE_2D, mirror)
    gl.generateMipmap(gl.TEXTURE_2D)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    solids(1)
    gl.bindVertexArray(empty)
    share(water)
    gl.uniform1i(water.at.uMirror!, 1)
    gl.uniform2f(water.at.uSize!, w, h)
    gl.uniform2i(water.at.uGrid!, ...grid)
    gl.drawArrays(gl.TRIANGLES, 0, grid[0] * grid[1] * 6)
    share(skyPass)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return { draw, resize }
}
