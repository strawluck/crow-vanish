// Draws one frame of the effect with WebGL2, back to front:
//   1. the empty room, turning into a crimson sky with ink clouds and a moon
//   2. crows circling behind you
//   3. whatever is left of you (live camera), fraying into black feathers
//   4. crows and loose feathers in front of you
import { crowMesh, featherMesh, STRIDE, SHOULDER_X } from './crow-model.js';
import { LENS, CROWN, CROW_FLOATS, FEATHER_FLOATS } from './flock.js';

const HEAD = `#version 300 es
precision highp float;
`;

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.35));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; }
  return v;
}
`;

const QUAD_VS = `${HEAD}
uniform float uAspect;
out vec2 vUv;   // y down, like the video
out vec2 vPos;  // world position on the person's plane
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vUv = vec2(p.x, -p.y) * 0.5 + 0.5;
  vPos = p * vec2(uAspect, 1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SKY_FS = `${HEAD}
uniform sampler2D uRoom;
uniform vec2 uHead;
uniform float uTime, uSky, uSpread;
in vec2 vUv;
in vec2 vPos;
out vec4 frag;
${NOISE}
void main() {
  vec3 room = texture(uRoom, vUv).rgb;
  float luma = dot(room, vec3(0.3, 0.59, 0.11));
  // The red pours outward from behind your head with a ragged, inky front.
  float dist = length(vPos - uHead);
  float ragged = (fbm(vPos * 3.0 + 4.0) - 0.5) * 0.8;
  float lit = smoothstep(0.0, 0.22, uSpread - dist + ragged);
  // It leaves by burning away in patches rather than fading to pink.
  lit *= smoothstep(0.0, 0.14, uSky * 1.14 - smoothstep(0.22, 0.78, fbm(vPos * 2.2 - 9.0)));

  vec3 sky = mix(vec3(0.95, 0.16, 0.04), vec3(0.72, 0.03, 0.03), smoothstep(-0.2, 1.3, dist * 0.55 - vPos.y * 0.25));
  // Huge low moon, just off your shoulder.
  vec2 m = vPos - uHead - vec2(0.0, 0.1);
  float disc = 1.0 - smoothstep(0.735, 0.745, length(m));
  float seas = smoothstep(0.5, 0.56, fbm(m * 2.3 + 11.0));
  sky = mix(sky, mix(vec3(1.0, 0.46, 0.3), vec3(0.97, 0.33, 0.2), seas), disc);
  sky += vec3(0.25, 0.05, 0.02) * exp(-3.5 * max(0.0, length(m) - 0.74)) * (1.0 - disc);
  // Torn clouds sliding past, two flat tones like painted cels.
  vec2 q = vec2(vPos.x * 1.1 + vPos.y * 0.5 - uTime * 0.16, vPos.y * 2.3 - vPos.x * 0.5);
  float c = fbm(q * 1.5 + 20.0);
  sky = mix(sky, vec3(0.5, 0.02, 0.025), smoothstep(0.56, 0.585, c) * 0.85);
  sky = mix(sky, vec3(0.2, 0.0, 0.015), smoothstep(0.63, 0.66, c) * 0.9);
  // Your room is still faintly there underneath.
  sky *= 0.8 + 0.4 * luma;
  frag = vec4(mix(room, sky, lit), 1.0);
}`;

const BODY_FS = `${HEAD}
uniform sampler2D uLive, uCover;
uniform vec2 uHead, uShift, uCoverStep;
uniform vec4 uExtent;  // reach, bottom, top, 1 when returning
uniform vec3 uTiming;  // from, to, time
uniform float uSky;
in vec2 vUv;
in vec2 vPos;
out vec4 frag;
${NOISE}
void main() {
  float cover = texture(uCover, vUv).r * 0.36;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? 1.0 : 0.0, i < 2 ? 0.0 : 1.0) * (i % 2 == 0 ? 1.0 : -1.0);
    cover += texture(uCover, vUv + o * uCoverStep).r * 0.16;
  }
  float mask = smoothstep(0.42, 0.66, cover);
  if (mask < 0.004) discard;

  vec2 p = vPos - uShift;
  bool back = uExtent.w > 0.5;
  // Uneven plumage: no two feathers line up.
  vec2 warp = vec2(noise(p * 4.0), noise(p * 4.0 + 17.0)) - 0.5;
  // "along" is the direction the feathers point, "across" counts them.
  float along, across, k;
  if (back) {
    along = p.y - uExtent.y;
    k = clamp(along / max(0.2, uExtent.z - uExtent.y), 0.0, 1.0);
    along += warp.y * 0.16;
    float row = floor(along / 0.15);
    across = (p.x + warp.x * 0.22 + (p.x - uHead.x) * along * -0.25) * 6.5 + row * 0.5;
  } else {
    vec2 r = p - uHead;
    along = length(r);
    float crown = ${CROWN.start.toFixed(3)} + ${CROWN.speed.toFixed(3)} * max(0.0, uExtent.z - p.y) / max(0.2, uExtent.z - uExtent.y);
    k = min(1.0 - clamp(along / uExtent.x, 0.0, 1.0), crown);
    along += warp.y * 0.12;
    float row = floor(along / 0.15);
    // Feathers hang from a point above you and fan out, like a long cloak.
    across = (atan(r.x, 1.1 - r.y) + warp.x * 0.13) * 9.0 + row * 0.5;
  }
  vec2 id = vec2(floor(across), floor(along / 0.15));
  float cx = abs(fract(across) - 0.5) * 2.0;
  float blade = 1.0 - cx;
  float moment = uTiming.x + (uTiming.y - uTiming.x) * k;
  float jag = (blade - 0.5) * 0.24 + (hash(id + 3.0) - 0.5) * 0.36 + (noise(p * 9.0) - 0.5) * 0.2;
  // left > 0: still you. left < 0: gone (or not back yet).
  float left = back ? uTiming.z - moment - jag * 0.8 - 0.06 : moment + jag - uTiming.z;
  float px = fwidth(left);
  float keep = smoothstep(0.0, max(px, 0.004) * 1.5, min(left, 1.0));

  vec3 live = texture(uLive, vUv).rgb;
  float luma = dot(live, vec3(0.3, 0.59, 0.11));
  // Under the red sky you turn into a flat, inked figure.
  vec3 inked = mix(vec3(0.05, 0.045, 0.07), vec3(0.95, 0.52, 0.42), smoothstep(0.12, 0.85, luma));
  // Glowing eyes keep their full colour.
  float ember = smoothstep(0.3, 0.55, live.r - max(live.g, live.b));
  vec3 color = mix(live, inked, uSky * 0.42 * (1.0 - ember));
  // Plumage creeps in just ahead of the tear.
  float dark = 1.0 - smoothstep(0.03, 0.34, left + (hash(id) - 0.5) * 0.1);
  float quill = smoothstep(0.08, 0.0, cx) * 0.35 + smoothstep(0.8, 1.0, cx) * -0.55;
  vec3 plume = vec3(0.095, 0.098, 0.135) * (1.0 + quill + (hash(id + 9.0) - 0.5) * 0.5);
  color = mix(color, plume, dark * 0.96);
  frag = vec4(color, mask * keep);
}`;

const PROJECT = `
uniform float uAspect;
uniform vec2 uShift;
const float LENS = ${LENS.toFixed(1)};
vec4 project(vec3 p) {
  p.xy += uShift;
  float d = LENS - p.z;
  const float n = 0.15, f = 12.0;
  return vec4(p.x * LENS / uAspect, p.y * LENS, ((f + n) * d - 2.0 * f * n) / (f - n), d);
}`;

const CROW_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;
layout(location = 3) in vec4 iPlace;    // position, scale
layout(location = 4) in vec4 iForward;  // forward, flap angle
layout(location = 5) in vec4 iUp;       // up, how much the wing curls along its span
layout(location = 6) in vec4 iState;    // unfolded, eye glow
${PROJECT}
out vec3 vNormal;
out vec3 vWorld;
flat out float vPart;
out float vAcross;
flat out float vGlow;
void main() {
  vec3 p = aPos, n = aNormal;
  if (aInfo.x > 1.5 && aInfo.x < 2.5) {
    // Bend the wing along a circular arc, so it whips like a real one instead
    // of swinging on a hinge. Folded wings also sweep back along the body.
    float side = sign(p.x);
    float open = mix(0.12, 1.0, iState.x);
    float s = max(0.0, abs(p.x) - ${SHOULDER_X});
    p.z -= s * (1.0 - open) * 0.75;
    s *= open;
    float a = iForward.w * mix(0.3, 1.0, open);
    float b = iUp.w * open;
    b = abs(b) < 0.02 ? 0.02 : b;
    float th = a + b * s;
    vec2 arc = vec2(sin(th) - sin(a), cos(a) - cos(th)) / b;
    vec2 across = vec2(-sin(th), cos(th));
    vec2 along = vec2(cos(th), sin(th));
    vec2 q = arc + across * p.y;
    p.x = side * (${SHOULDER_X} + q.x);
    p.y = q.y;
    vec2 m = along * n.x * side + across * n.y;
    n = vec3(m.x * side, m.y, n.z);
  } else if (aInfo.x > 2.5 && aInfo.x < 3.5) {
    p.x *= mix(0.35, 1.0, iState.x);  // tail fans open too
    p.y -= (p.z + 0.3) * iForward.w * 0.16;
  }
  vec3 f = iForward.xyz, u = iUp.xyz, r = cross(u, f);
  mat3 turn = mat3(r, u, f);
  vWorld = iPlace.xyz + turn * p * iPlace.w;
  vNormal = turn * n;
  vPart = aInfo.x;
  vAcross = aInfo.y;
  vGlow = iState.y;
  gl_Position = project(vWorld);
}`;

const INK_FS = `
uniform float uSky;
vec3 ink(vec3 normal, vec3 world, float part, float across, float glow) {
  vec3 n = normalize(normal);
  vec3 eye = normalize(vec3(0.0, 0.0, ${LENS.toFixed(1)}) - world);
  if (dot(n, eye) < 0.0) n = -n;
  // Two hard steps of light, like painted cels.
  float light = dot(n, normalize(vec3(-0.45, 0.8, 0.5)));
  vec3 lo = mix(vec3(0.045, 0.047, 0.065), vec3(0.045, 0.02, 0.035), uSky);
  vec3 mid = mix(vec3(0.115, 0.12, 0.16), vec3(0.12, 0.075, 0.105), uSky);
  vec3 hi = mix(vec3(0.235, 0.25, 0.33), vec3(0.42, 0.1, 0.1), uSky);
  vec3 c = mix(lo, mid, smoothstep(0.12, 0.16, light));
  c = mix(c, hi, smoothstep(0.86, 0.89, light));
  float w = fwidth(across);
  c *= 1.0 - 0.55 * smoothstep(0.84 - w, 0.84 + w, abs(across));  // inked feather edge
  if (part > 0.5 && part < 1.5) c = mix(c, vec3(0.2, 0.19, 0.2), 0.45);
  if (part > 3.5) c = vec3(0.95, 0.06, 0.05) * (0.55 + 0.45 * glow);
  return c;
}`;

const CROW_FS = `${HEAD}
in vec3 vNormal;
in vec3 vWorld;
flat in float vPart;
in float vAcross;
flat in float vGlow;
out vec4 frag;
${INK_FS}
void main() { frag = vec4(ink(vNormal, vWorld, vPart, vAcross, vGlow), 1.0); }`;

const FEATHER_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;
layout(location = 3) in vec4 iPlace;  // position, size
layout(location = 4) in vec4 iTurn;   // three angles, opacity
${PROJECT}
out vec3 vNormal;
out vec3 vWorld;
out float vAcross;
out float vFade;
mat3 spin(vec3 a) {
  vec3 s = sin(a), c = cos(a);
  return mat3(c.x, s.x, 0, -s.x, c.x, 0, 0, 0, 1) * mat3(1, 0, 0, 0, c.y, s.y, 0, -s.y, c.y) * mat3(c.z, 0, -s.z, 0, 1, 0, s.z, 0, c.z);
}
void main() {
  mat3 turn = spin(iTurn.xyz);
  vWorld = iPlace.xyz + turn * aPos * iPlace.w * 2.0;
  vNormal = turn * aNormal;
  vAcross = aInfo.y;
  vFade = iTurn.w;
  gl_Position = project(vWorld);
}`;

const FEATHER_FS = `${HEAD}
in vec3 vNormal;
in vec3 vWorld;
in float vAcross;
in float vFade;
out vec4 frag;
${INK_FS}
void main() { frag = vec4(ink(vNormal, vWorld, 3.0, vAcross, 0.0), vFade); }`;

export class Stage {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL2, which the crows need.');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => (this.lost = true));
    this.sky = this.program(QUAD_VS, SKY_FS);
    this.body = this.program(QUAD_VS, BODY_FS);
    this.crow = this.program(CROW_VS, CROW_FS);
    this.feather = this.program(FEATHER_VS, FEATHER_FS);
    this.quad = gl.createVertexArray();
    this.crowSet = this.instanced(crowMesh(), CROW_FLOATS);
    this.featherSet = this.instanced(featherMesh(), FEATHER_FLOATS);
    this.liveTex = this.texture();
    this.roomTex = this.texture();
    this.coverTex = this.texture();
  }

  program(vs, fs) {
    const { gl } = this;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const at = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(prog, i);
      at[name] = gl.getUniformLocation(prog, name);
    }
    return { prog, at };
  }

  texture() {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  instanced(mesh, floats) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([loc, size, offset]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, offset);
    });
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < floats / 4; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribDivisor(3 + i, 1);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, floats * 4, i * 16);
    }
    return { vao, buffer, floats, vertices: mesh.length / STRIDE };
  }

  drawInstances(set, data, first, count) {
    if (count <= 0) return;
    const { gl } = this;
    gl.bindVertexArray(set.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, set.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(first * set.floats, (first + count) * set.floats), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, set.vertices, count);
  }

  /**
   * @param {object} f  { live, room, cover, coverW, coverH, width, height,
   *                      flock, t, shift:[x,y], redSky }
   */
  draw(f) {
    const { gl } = this;
    if (this.canvas.width !== f.width || this.canvas.height !== f.height) {
      this.canvas.width = f.width;
      this.canvas.height = f.height;
    }
    const aspect = f.width / f.height;
    const { flock, t } = f;
    const sky = f.redSky ? flock.skyAt(t) : { amount: 0, spread: 0 };
    const head = [flock.head[0] + f.shift[0], flock.head[1] + f.shift[1]];

    gl.viewport(0, 0, f.width, f.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.roomTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.room);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.liveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.live);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.coverTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, f.coverW, f.coverH, 0, gl.RED, gl.UNSIGNED_BYTE, f.cover);

    // 1. Sky
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    let { prog, at } = this.sky;
    gl.useProgram(prog);
    gl.uniform1i(at.uRoom, 0);
    gl.uniform1f(at.uAspect, aspect);
    gl.uniform2f(at.uHead, ...head);
    gl.uniform1f(at.uTime, t);
    gl.uniform1f(at.uSky, sky.amount);
    gl.uniform1f(at.uSpread, sky.spread);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const crows = flock.crowsAt(t);
    const drawCrows = (first, count) => {
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(this.crow.prog);
      gl.uniform1f(this.crow.at.uAspect, aspect);
      gl.uniform2f(this.crow.at.uShift, ...f.shift);
      gl.uniform1f(this.crow.at.uSky, sky.amount);
      this.drawInstances(this.crowSet, flock.crowData, first, count);
    };

    // 2. Crows behind you
    drawCrows(0, flock.behind);

    // 3. You
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quad);
    ({ prog, at } = this.body);
    gl.useProgram(prog);
    gl.uniform1i(at.uLive, 1);
    gl.uniform1i(at.uCover, 2);
    gl.uniform1f(at.uAspect, aspect);
    gl.uniform2f(at.uHead, ...flock.head);
    gl.uniform2f(at.uShift, ...f.shift);
    gl.uniform2f(at.uCoverStep, 1.2 / f.coverW, 1.2 / f.coverH);
    gl.uniform4f(at.uExtent, flock.reach, flock.bottomY, flock.topY, flock.mode === 'return' ? 1 : 0);
    gl.uniform3f(at.uTiming, flock.timing.from, flock.timing.to, t);
    gl.uniform1f(at.uSky, sky.amount);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 4. Crows and feathers in front of you
    gl.clear(gl.DEPTH_BUFFER_BIT);
    drawCrows(flock.behind, crows - flock.behind);
    gl.enable(gl.BLEND);
    ({ prog, at } = this.feather);
    gl.useProgram(prog);
    gl.uniform1f(at.uAspect, aspect);
    gl.uniform2f(at.uShift, ...f.shift);
    gl.uniform1f(at.uSky, sky.amount);
    this.drawInstances(this.featherSet, flock.featherData, 0, flock.feathersAt(t));
    return this.canvas;
  }

  close() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
