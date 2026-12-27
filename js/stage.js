/* ------------------------------------------------------------------ *
 *  THE STAGE
 *  Draws the tape and everything on it with WebGL.
 *
 *  Places are given as (x, u, lift):
 *    x     across the tape, -1 at the left edge to 1 at the right
 *    u     distance along the tape from the play head, positive is upstream
 *    lift  height above the tape's surface
 *
 *  The tape hangs down a wall, turns onto the floor, runs under the play head
 *  and drops away just past it. The vertex shader bends everything to that path.
 *
 *  Flat things (stripes, held notes, light) are quads. Round things (notes
 *  and the sockets they land in) are turned on a lathe: one mesh for each,
 *  drawn as often as needed.
 * ------------------------------------------------------------------ */

const STRIPES = ['#ec4a2f', '#f7a420', '#fbeecb', '#37bfae', '#f087bd'];         // the title screen
const FRET_COLORS = ['#35b457', '#e8392b', '#f9cf2a', '#2f86f2', '#f77f1e'];     // in play: the same as on a plastic guitar's neck
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

const PATH_GLSL = `#version 300 es
precision highp float;
uniform vec2 uView;     // stage size in CSS pixels
uniform vec4 uCam;      // centre x, half width at the head, horizon y, head y
uniform vec4 uPath;     // floor length, wall turn radius, front turn radius, focal length
uniform float uLip;     // how far past the head the tape stays flat before it drops away
const float Q = 1.5707963;
vec3 spot;              // where place() last put something: across, up, away
vec4 place(float x, float u, float lift, out vec2 n) {
  float A = uPath.x, R = uPath.y, r = uPath.z, F = uPath.w, z, h;
  if (u < -uLip) { float v = -u - uLip, a = min(v / r, Q); z = -uLip - r * sin(a); h = -r * (1. - cos(a)) - max(v - r * Q, 0.); n = vec2(-sin(a), cos(a)); }
  else if (u < A) { z = u; h = 0.; n = vec2(0., 1.); }
  else { float a = min((u - A) / R, Q); z = A + R * sin(a); h = R * (1. - cos(a)) + max(u - A - R * Q, 0.); n = vec2(-sin(a), cos(a)); }
  z += n.x * lift; h += n.y * lift;
  spot = vec3(x, h, z);
  float w = (F + z) / F, eye = (uCam.w - uCam.z) / uCam.y;
  vec2 p = vec2(uCam.x + x * uCam.y / w, uCam.z + (eye - h) * uCam.y / w);
  return vec4((2. * p.x / uView.x - 1.) * w, (1. - 2. * p.y / uView.y) * w, 0., w);
}
`;

const TAPE_FRAG = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vN;
uniform float uSpeed, uLanes, uHot, uRow, uRowsPerU, uLip;
uniform vec2 uReel;      // seconds from now until the brown tape starts and ends
uniform vec2 uFade;      // where the far end dissolves
uniform vec3 uCol[5];
uniform float uDown[5];
uniform float uFlash[5];
uniform sampler2D uSpec;
out vec4 o;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float grain(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.), smoothstep(0., 1., x - i)); }
void main() {
  float x = vP.x, u = vP.y, t = u / uSpeed;
  float k = (x * .5 + .5) * uLanes;
  int lane = int(clamp(floor(k), 0., uLanes - 1.));
  float f = fract(k), near = min(f, 1. - f), aw = fwidth(k);
  float seam = 1. - smoothstep(.006, .006 + max(aw * 1.3, .01), near);
  float rim = smoothstep(.985, .995, abs(x));
  float light = max(dot(vN, normalize(vec2(-.55, .84))), 0.);
  float shade = .5 + .62 * light;

  // Leader: flat stripes, one per lane, like the first yards of a real reel.
  vec3 leader = uCol[lane] * mix(1., shade, .55);
  leader *= 1. - .16 * seam;

  // Oxide: brown tape with the song's own spectrum printed on it. Low notes left, high notes right.
  float streak = grain(x * 90.) * .6 + grain(x * 310.) * .4;
  float s = texture(uSpec, vec2(x * .485 + .5, fract(uRow + u * uRowsPerU))).r;
  vec3 oxide = mix(vec3(.150, .084, .055), vec3(.215, .126, .082), streak);
  oxide += s * s * vec3(.52, .30, .13) + s * vec3(.055, .030, .012);
  oxide = mix(oxide, vec3(.80, .64, .42), seam * .20);
  oxide *= shade;
  oxide += pow(light, 40.) * .07;
  oxide = mix(oxide, oxide * vec3(1.75, .95, .62) + vec3(.13, .018, .0), uHot);

  // The splice between them is cut on the diagonal.
  float cut = t - x * .045;
  float in1 = cut - uReel.x, in2 = uReel.y - cut, px = fwidth(cut);
  float isTape = smoothstep(-px, px, in1) * smoothstep(-px, px, in2);
  vec3 c = mix(leader, oxide, isTape);
  float splice = max(1. - smoothstep(.0, .012 + px, abs(in1)), 1. - smoothstep(.0, .012 + px, abs(in2)));
  c = mix(c, vec3(1., .97, .9), splice * .85);

  // Lanes light up under your fingers.
  float reach = exp(-max(u, 0.) * 1.15) * smoothstep(-uLip, -uLip * .3, u);
  c += uCol[lane] * (uDown[lane] * .20 + uFlash[lane] * .55) * reach * mix(.35, 1., isTape);
  c *= 1. - rim * .35;
  c *= 1. - .6 * smoothstep(0., .4, -u - uLip);

  float a = 1. - smoothstep(uFade.x, uFade.y, u);
  o = vec4(c * a, a);
}`;

const SHAPE_FRAG = `#version 300 es
precision highp float;
in vec4 vC; in vec3 vK;
out vec4 o;
void main() {
  float d = dot(vK.xy, vK.xy), hoop = step(1.5, vK.z);       // vK.z: 0 covers, 1 adds light, 2 is a hoop of light
  float a = vC.a * (d > 0. ? pow(max(0., 1. - d), 1.7) : 1.);
  a = mix(a, vC.a * smoothstep(.58, .82, d) * (1. - smoothstep(.86, 1., d)), hoop);
  o = vec4(vC.rgb * a, a * (1. - min(vK.z, 1.)));
}`;

/* Round things. A profile runs from the outside over the top to the middle: [material, [radius, height], ...]. */
const NOTE = [
  [0, [1, 0], [1, .11], [.97, .165], [.91, .19], [.85, .19]],                                      // skirt
  [1, [.85, .17], [.845, .29], [.80, .375], [.70, .43], [.56, .455], [.50, .455]],                  // body, in the lane's color
  [2, [.50, .455], [.415, .455]],                                                                   // thin ring round the cap
  [3, [.415, .45], [.41, .505], [.37, .54], [.27, .558], [0, .565]],                                // cap
];
const RIM = [
  [4, [1, 0], [1, .07], [.97, .125], [.91, .145], [.885, .12]],                                     // chrome bezel
  [5, [.885, .115], [.82, .14], [.72, .14], [.665, .10]],                                           // ring in the lane's color
];
const WELL = [
  [6, [.665, .10], [.64, -.10]],
  [7, [.64, -.10], [0, -.10]],
];
const PISTON = [
  [8, [.49, -.10], [.49, .06], [.465, .10]],
  [9, [.465, .10], [.38, .125], [0, .13]],
];
const ROUND_VERT = `
in vec4 aV;             // direction, radius, height
in vec3 aN;             // normal: outwards, up, and the material
in vec4 iP;             // across, along, size, lift
in vec4 iC;             // color
in vec4 iK;             // hammer on, star power, light
uniform float uFlat;    // how much to squash a circle on the floor so it looks equally round on every screen
out vec3 vN, vE; out vec2 vL;
flat out float vM; flat out vec4 vC, vK;
void main() {
  float wall = smoothstep(0., 1., (iP.y - uPath.x) / (uPath.y * Q));
  vec2 at = aV.xy * aV.z * iP.z, n;
  gl_Position = place(iP.x + at.x, iP.y + at.y * mix(uFlat, 1., wall), aV.w * iP.z + iP.w, n);
  vec3 l = vec3(aV.xy * aN.x, aN.y);
  vN = vec3(l.x, l.z * n.y - l.y * n.x, l.y * n.y + l.z * n.x);
  vE = vec3(0., (uCam.w - uCam.z) / uCam.y, -uPath.w) - spot;
  vL = aV.xy * aV.z; vM = aN.z; vC = iC; vK = iK;
}`;
const ROUND_FRAG = `#version 300 es
precision highp float;
in vec3 vN, vE; in vec2 vL;
flat in float vM; flat in vec4 vC, vK;
out vec4 o;
const vec3 SUN = vec3(-.380, .640, -.668);
float star(vec2 p) {    // below zero inside a five pointed star of radius 1
  float k = 1.2566371, a = mod(atan(p.x, p.y) + k * .5, k) - k * .5;
  vec2 q = length(p) * vec2(abs(sin(a)), cos(a)), tip = vec2(0., 1.), dip = .46 * vec2(.5877853, .8090170), e = dip - tip, w = q - tip;
  return (e.x * w.y - e.y * w.x) / length(e);
}
void main() {
  vec3 N = normalize(vN), E = normalize(vE), c = vC.rgb, k;
  float d = max(dot(N, SUN), 0.), s = max(dot(N, normalize(SUN + E)), 0.), f = pow(1. - max(dot(N, E), 0.), 3.);
  float hammer = vK.x, hot = vK.y, light = vK.z;
  int m = int(vM + .5);
  if (m == 0) {
    k = mix(vec3(.070, .058, .052), mix(c, vec3(1.), .30), hammer);
    k = mix(k, vec3(1., .84, .42), hot);
    k = k * (.45 + .85 * d) + pow(s, 26.) * .55 + f * .16;
  } else if (m == 1) k = c * (.36 + .84 * d) + pow(s, 48.) * .80 + c * f * .30;
  else if (m == 2) k = mix(vec3(.075, .060, .052), mix(c, vec3(1.), .55), hammer) * (.6 + .6 * d);
  else if (m == 3) {
    k = vec3(1., .97, .90) * mix(.52 + .56 * d, 1.12, max(hammer, hot * .6)) + pow(s, 60.) * .4;
    float p = star(vL / .37), w = fwidth(p);
    k = mix(k, vec3(.91, .22, .12), hot * smoothstep(w, -w, p));
  } else if (m == 4) {  // chrome: it mirrors a room that is not there, so make up some light and dark round the ring
    float a = atan(vL.y, vL.x), room = .5 + .5 * sin(a * 2. - .9) * .8 + .2 * sin(a * 5. + 1.);
    k = mix(vec3(.20, .24, .25), vec3(.90, .95, .95), smoothstep(.28, .72, room)) * (.62 + .5 * smoothstep(.2, .9, N.y)) + pow(s, 30.) * .55;
  } else if (m == 5) k = c * (.42 + .62 * d + .55 * light) + pow(s, 40.) * .35;
  else if (m == 6) k = c * .16 * (.5 + d) + c * light * .5;
  else if (m == 7) k = vec3(.030, .022, .020) + c * light * .35;
  else if (m == 8) k = vec3(.20, .19, .19) * (.4 + d) + c * light * .4 + pow(s, 30.) * .3;
  else {
    float r = length(vL), w = fwidth(r), in1 = smoothstep(w, -w, r - .36), in2 = smoothstep(w, -w, r - .27);
    k = vec3(.115, .098, .092) * (.55 + .7 * d) + pow(s, 30.) * .18;
    k = mix(k, c * (.34 + .3 * d), in1 - in2);
    k = mix(k, mix(c, vec3(1.), .08) * (.74 + .5 * d) + pow(s, 30.) * .3, clamp(light, 0., 1.) * .95);
    k += max(light - 1., 0.) * vec3(1., .96, .86);
  }
  o = vec4(k * vC.a, vC.a);
}`;

class Stage {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.canvas = canvas;
    this.path = { A: 5.2, R: 1.5, r: .27, F: 2.2 };
    this.ROWS = 1024; this.COLS = 64;

    const make = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
      return { p, u };
    };

    this.tapeProg = make(PATH_GLSL + `
      in vec2 aP; out vec2 vP; out vec2 vN;
      void main() { vP = vec2(aP.x, aP.y < 0. ? aP.y - uLip : aP.y); gl_Position = place(vP.x, vP.y, 0., vN); }`, TAPE_FRAG);
    this.roundProg = make(PATH_GLSL + ROUND_VERT, ROUND_FRAG);
    this.shapeProg = make(PATH_GLSL + `
      in vec3 aP; in vec4 aC; in vec3 aK; out vec4 vC; out vec3 vK;
      void main() { vec2 n; vC = aC; vK = aK; gl_Position = place(aP.x, aP.y, aP.z, n); }`, SHAPE_FRAG);

    // The ribbon: finer where it bends. Below zero counts from the front edge, wherever that is.
    const { A, R, r } = this.path, us = [];
    for (let u = -5; u < -r * QUARTER; u += .4) us.push(u);
    for (let i = 14; i > 0; i--) us.push(-r * QUARTER * i / 14);
    us.push(-1e-5);
    for (let i = 0; i <= 6; i++) us.push(A * i / 6);
    for (let i = 1; i <= 24; i++) us.push(A + R * QUARTER * i / 24);
    us.push(A + R * QUARTER + 14);
    this.ribbon = us.length * 2;
    this.tapeVao = gl.createVertexArray(); gl.bindVertexArray(this.tapeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(us.flatMap(u => [-1, u, 1, u])), gl.STATIC_DRAW);
    let at = gl.getAttribLocation(this.tapeProg.p, 'aP');
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);

    this.data = new Float32Array(10 * 6 * 4000); this.n = 0;
    this.shapeVao = gl.createVertexArray(); gl.bindVertexArray(this.shapeVao);
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, size, off] of [['aP', 3, 0], ['aC', 4, 3], ['aK', 3, 7]]) {
      at = gl.getAttribLocation(this.shapeProg.p, name);
      gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 40, off * 4);
    }

    // The lathe. Everything is painted from the ground up, so nothing needs a depth buffer.
    const mesh = [], R40 = 40;
    this.rounds = {};
    for (const [name, profile, sunk] of [['note', NOTE], ['well', WELL, true], ['piston', PISTON], ['rim', RIM, true]]) {
      const bands = [], first = mesh.length / 7;
      for (const [m, ...p] of profile) {
        const face = p.slice(1).map(([r1, h1], i) => { const a = r1 - p[i][0], b = h1 - p[i][1], l = Math.hypot(a, b); return [b / l, -a / l]; });
        const norm = p.map((_, i) => { const a = face[Math.max(0, i - 1)], b = face[Math.min(face.length - 1, i)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; });
        for (let i = 0; i < p.length - 1; i++) bands.push([[...p[i], ...norm[i], m], [...p[i + 1], ...norm[i + 1], m]]);
      }
      if (sunk) bands.reverse();
      for (const [a, b] of bands) for (let i = 0; i < R40; i++) {
        const [t0, t1] = [i, i + 1].map(j => { const t = j / R40 * Math.PI * 2; return [Math.cos(t), Math.sin(t)]; });
        for (const [t, q] of [[t0, a], [t1, a], [t1, b], [t0, a], [t1, b], [t0, b]]) mesh.push(...t, ...q);
      }
      this.rounds[name] = { first, count: mesh.length / 7 - first, n: 0, data: new Float32Array(12 * (name === 'note' ? 400 : 8)) };
    }
    this.roundVao = gl.createVertexArray(); gl.bindVertexArray(this.roundVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);
    const attr = (name, size, stride, off, each) => { at = gl.getAttribLocation(this.roundProg.p, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(at, each); };
    attr('aV', 4, 7, 0, 0); attr('aN', 3, 7, 4, 0);
    this.each = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.each);
    attr('iP', 4, 12, 0, 1); attr('iC', 4, 12, 4, 1); attr('iK', 4, 12, 8, 1);

    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.COLS, this.ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(this.COLS * this.ROWS));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.rowBytes = new Uint8Array(this.COLS);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.setLanes(4);
  }

  setLanes(k, stripes = false) {
    this.lanes = k;
    this.colors = (stripes ? STRIPES : FRET_COLORS).slice(0, k).map(rgb);
    this.flatColors = new Float32Array(15);
    this.colors.forEach((c, i) => this.flatColors.set(c, i * 3));
  }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, d = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h;
    const W = Math.round(w * d), H = Math.round(h * d);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  /* Where the tape sits on screen, and how big that makes a note: most of a lane, but never silly. */
  look(cam) {
    this.cam = cam;
    const eye = (cam.head - cam.horizon) / cam.half;
    this.flat = Math.min(1, .72 * this.path.F / eye);
    this.size = Math.min(2 / this.lanes * .415, 54 / cam.half);
    this.socket = this.size * 1.15;
    this.lip = this.socket * this.flat * 1.3 + .015;
  }

  /* The same bend as the shader, for placing labels and reading touches. */
  project(x, u, lift = 0) {
    const { A, R, r, F } = this.path, { cx, half, horizon, head } = this.cam;
    let z, h, nz, nh;
    if (u < -this.lip) { const v = -u - this.lip, a = Math.min(v / r, QUARTER); z = -this.lip - r * Math.sin(a); h = -r * (1 - Math.cos(a)) - Math.max(v - r * QUARTER, 0); nz = -Math.sin(a); nh = Math.cos(a); }
    else if (u < A) { z = u; h = 0; nz = 0; nh = 1; }
    else { const a = Math.min((u - A) / R, QUARTER); z = A + R * Math.sin(a); h = R * (1 - Math.cos(a)) + Math.max(u - A - R * QUARTER, 0); nz = -Math.sin(a); nh = Math.cos(a); }
    z += nz * lift; h += nh * lift;
    const w = (F + z) / F, eye = (head - horizon) / half;
    return [cx + x * half / w, horizon + (eye - h) * half / w, 1 / w];
  }

  /* How much tape is in view, from the head to the top of the screen. */
  get reach() {
    const { A, R, F } = this.path, { half, horizon, head } = this.cam, w = (F + A + R) / F;
    const wall = (head - horizon) / half + horizon * w / half - R;
    return A + R * QUARTER + Math.max(0, wall);
  }

  laneX(i) { return -1 + (i + .5) * 2 / this.lanes; }

  /* Copy one spectrum row onto the tape. */
  print(frame, bytes, offset, bands) {
    const { gl, COLS, rowBytes } = this;
    for (let c = 0; c < COLS; c++) {
      const b = c * (bands - 1) / (COLS - 1), i = b | 0, f = b - i;
      const v = bytes[offset + i] * (1 - f) + bytes[offset + Math.min(bands - 1, i + 1)] * f;
      rowBytes[c] = Math.max(0, Math.min(255, (v - 88) * 1.75));
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, frame % this.ROWS, COLS, 1, gl.RED, gl.UNSIGNED_BYTE, rowBytes);
  }
  wipe() {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.COLS, this.ROWS, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(this.COLS * this.ROWS));
  }

  /* ---- shapes -------------------------------------------------------- */

  vert(x, u, l, c, a, kx = 0, ky = 0, add = 0) {
    if (this.n >= this.data.length) return;
    const d = this.data, n = this.n;
    d[n] = x; d[n + 1] = u; d[n + 2] = l; d[n + 3] = c[0]; d[n + 4] = c[1]; d[n + 5] = c[2]; d[n + 6] = a; d[n + 7] = kx; d[n + 8] = ky; d[n + 9] = add;
    this.n += 10;
  }
  /* Four corners in order round the shape, each [x, u, lift]. */
  quad(p, c, a = 1, c2 = c, a2 = a, add = 0) {
    const v = (i, col, al) => this.vert(p[i][0], p[i][1], p[i][2], col, al, 0, 0, add);
    v(0, c, a); v(1, c, a); v(2, c2, a2); v(0, c, a); v(2, c2, a2); v(3, c2, a2);
  }
  glow(x0, x1, u0, u1, l0, l1, c, a, half) {
    const y0 = half ? 0 : -1, k = [[x0, u0, l0, -1, y0], [x1, u0, l0, 1, y0], [x1, u1, l1, 1, 1], [x0, u1, l1, -1, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(k[i][0], k[i][1], k[i][2], c, a, k[i][3], k[i][4], 1);
  }

  /* A soft round shade on the tape, or with add = 2 a hoop of light. */
  blot(x, u, rx, ru, c, a, add = 0) {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) this.vert(x + i * rx, u + j * ru, .004, c, a, i, j, add);
  }

  /* Queue something round. `lift` raises it off the tape. */
  round(name, x, u, size, lift, c, a, hammer = 0, hot = 0, light = 0) {
    const k = this.rounds[name], o = k.n * 12;
    if (o >= k.data.length) return;
    k.data[o] = x; k.data[o + 1] = u; k.data[o + 2] = size; k.data[o + 3] = lift;
    k.data[o + 4] = c[0]; k.data[o + 5] = c[1]; k.data[o + 6] = c[2]; k.data[o + 7] = a;
    k.data[o + 8] = hammer; k.data[o + 9] = hot; k.data[o + 10] = light;
    k.n++;
  }
  /* Draw everything queued under these names, over whatever is there already. */
  turn(...names) {
    this.flush();
    const { gl } = this;
    this.common(this.roundProg);
    gl.uniform1f(this.roundProg.u.uFlat, this.flat);
    gl.bindVertexArray(this.roundVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.each);
    gl.enable(gl.CULL_FACE);
    for (const name of names) {
      const k = this.rounds[name];
      if (!k.n) continue;
      gl.bufferData(gl.ARRAY_BUFFER, k.data, gl.DYNAMIC_DRAW, 0, k.n * 12);
      gl.drawArraysInstanced(gl.TRIANGLES, k.first, k.count, k.n);
      k.n = 0;
    }
    gl.disable(gl.CULL_FACE);
  }

  /* A note: a round cap you could unscrew. Hammer ons have no dark ring and a bright cap, star power puts a star on it. */
  note(lane, u, c, { alpha = 1, hammer = 0, hot = 0 } = {}) {
    const X = this.laneX(lane), r = this.size, wall = Math.min(1, Math.max(0, (u - this.path.A) / (this.path.R * QUARTER)));
    this.blot(X + r * .10, u - r * this.flat * .16, r * 1.28, r * (this.flat + (1 - this.flat) * wall) * 1.28, [.03, .015, .01], .72 * alpha);
    this.round('note', X, u, r, 0, c, alpha, hammer, hot);
  }

  /* A length of colored tape for a held note. */
  strip(lane, u0, u1, c, { alpha = 1, wide = .15, live = 0, sway = 0, phase = 0 } = {}) {
    if (u1 <= u0) return;
    const X = this.laneX(lane), hw = 2 / this.lanes * (wide + live * .03), cut = hw * .5;
    const steps = Math.max(1, Math.ceil((u1 - u0) / (sway ? .08 : .22))), pale = c.map(v => v + (1 - v) * (.25 + live * .4));
    // Two passes, so no edge of the wide layer lands on top of the narrow one.
    for (const [w, lift, col, a] of [[hw, .012, c, .94], [hw * .28, .014, pale, .85]]) for (let i = 0; i < steps; i++) {
      const p = u0 + (u1 - u0) * i / steps, q = u0 + (u1 - u0) * (i + 1) / steps, e = i === steps - 1 ? cut * w / hw : 0;
      const P = X + sway * Math.sin(p * 7 - phase), Q = X + sway * Math.sin(q * 7 - phase);     // shaken by the whammy
      this.quad([[P - w, p, lift], [P + w, p, lift], [Q + w, q + e, lift], [Q - w, q - e, lift]], col, a * alpha);
    }
  }

  /* A line straight across the tape. */
  bar(u, h, c, a) { this.quad([[-1, u - h, .002], [1, u - h, .002], [1, u + h, .002], [-1, u + h, .002]], c, a); }

  /* The plate the sockets sit in, like the pickup of a guitar. */
  pickup() {
    const e = this.socket * this.flat * 1.2, k = [.055, .040, .034], p = [1, .93, .80];
    this.quad([[-1, -e, .001], [1, -e, .001], [1, e, .001], [-1, e, .001]], k, .74);
    this.quad([[-1, e - .012, .002], [1, e - .012, .002], [1, e + .004, .002], [-1, e + .004, .002]], p, .34);
    this.quad([[-1, -e - .006, .002], [1, -e - .006, .002], [1, -e + .010, .002], [-1, -e + .010, .002]], p, .30);
  }
  /* The socket you are aiming for. Its piston sinks under your finger and jumps when you hit. */
  target(lane, down, flash) {
    const c = this.colors[lane], X = this.laneX(lane), r = this.socket;
    this.round('well', X, 0, r, 0, c, 1, 0, 0, Math.max(down, flash));
    this.round('rim', X, 0, r, 0, c, 1, 0, 0, Math.max(down, flash));
    this.round('piston', X, 0, r, r * (.30 * flash * flash - .13 * down * (1 - flash)), c, 1, 0, 0, down * .85 + flash * .8);
  }

  /* The chrome roller the tape runs over, seen at either side. */
  roller() {
    const r = this.path.r, d = this.lip, bands = [[.16, .30], [.05, .62], [-.03, .93], [-.10, .80], [-.19, .42], [-.29, .22], [-.40, .52], [-.50, .30], [-.62, .12]];
    for (const [a, b] of [[-1.13, -1.012], [1.012, 1.13]]) {
      for (let i = 0; i < bands.length - 1; i++) {
        const [u0, v0] = bands[i], [u1, v1] = bands[i + 1], t = v => [v * .92, v * .97, v];
        this.quad([[a, u0 - d, .02], [b, u0 - d, .02], [b, u1 - d, .02], [a, u1 - d, .02]], t(v0), 1, t(v1), 1);
      }
    }
    for (const x of [-1.006, 1.006]) this.quad([[x - .008, .2 - d, .05], [x + .008, .2 - d, .05], [x + .008, -r * 1.4 - d, .05], [x - .008, -r * 1.4 - d, .05]], [.86, .9, .9], 1, [.3, .33, .33], 1);
  }

  /* ---- frame --------------------------------------------------------- */

  begin() {
    const { gl } = this;
    this.n = 0;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  common({ p, u }) {
    const { gl, cam, path } = this;
    gl.useProgram(p);
    gl.uniform2f(u.uView, this.w, this.h);
    gl.uniform4f(u.uCam, cam.cx, cam.half, cam.horizon, cam.head);
    gl.uniform4f(u.uPath, path.A, path.R, path.r, path.F);
    gl.uniform1f(u.uLip, this.lip);
  }
  /* Soft shade on the floor either side of the tape. */
  shadow(a) {
    const k = [0, 0, 0], { A, R } = this.path, us = [-this.lip, 1, 2.4, A, A + R * .5, A + R, A + R * QUARTER, A + R * QUARTER + 8];
    for (let i = 0; i < us.length - 1; i++) for (const s of [-1, 1])
      this.quad([[s * .99, us[i], -.01], [s * .99, us[i + 1], -.01], [s * 1.2, us[i + 1], -.01], [s * 1.2, us[i], -.01]], k, a, k, 0);
  }
  tape({ now, speed, dt, reel, down, flash, hot = 0, fade = [90, 91] }) {
    const { gl } = this, prog = this.tapeProg, u = prog.u;
    this.flush();
    this.common(prog);
    gl.uniform1f(u.uSpeed, speed); gl.uniform1f(u.uLanes, this.lanes); gl.uniform1f(u.uHot, hot);
    const row = now / dt / this.ROWS;
    gl.uniform1f(u.uRow, row - Math.floor(row));
    gl.uniform1f(u.uRowsPerU, 1 / (speed * dt * this.ROWS));
    gl.uniform2f(u.uReel, reel[0] - now, Math.min(1e6, reel[1] - now));
    gl.uniform2f(u.uFade, fade[0], fade[1]);
    gl.uniform3fv(u.uCol, this.flatColors);
    gl.uniform1fv(u.uDown, down); gl.uniform1fv(u.uFlash, flash);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindVertexArray(this.tapeVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.ribbon);
  }
  flush() {
    if (!this.n) return;
    const { gl } = this;
    this.common(this.shapeProg);
    gl.bindVertexArray(this.shapeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n);
    gl.drawArrays(gl.TRIANGLES, 0, this.n / 10);
    this.n = 0;
  }
}
const QUARTER = Math.PI / 2;
