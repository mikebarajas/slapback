/* ------------------------------------------------------------------ *
 *  THE STAGE
 *  Draws the tape and everything on it with WebGL.
 *
 *  Places are given as (x, u, lift):
 *    x     across the tape, -1 at the left edge to 1 at the right
 *    u     distance along the tape from the play head, positive is upstream
 *    lift  height above the tape's surface
 *
 *  The tape hangs down a wall, turns onto the floor, runs to the play head
 *  and drops away over it. The vertex shader bends everything to that path.
 * ------------------------------------------------------------------ */

const LANE_COLORS = {
  3: ['#ec4a2f', '#fbeecb', '#37bfae'],
  4: ['#ec4a2f', '#f7a420', '#fbeecb', '#37bfae'],
  5: ['#ec4a2f', '#f7a420', '#fbeecb', '#37bfae', '#f087bd'],
};
const FRET_COLORS = ['#3fb45c', '#e63f2f', '#f7cf2f', '#3b8cf0', '#f58126'];     // the same as on a plastic guitar's neck
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

const PATH_GLSL = `#version 300 es
precision highp float;
uniform vec2 uView;     // stage size in CSS pixels
uniform vec4 uCam;      // centre x, half width at the head, horizon y, head y
uniform vec4 uPath;     // floor length, wall turn radius, head radius, focal length
const float Q = 1.5707963;
vec4 place(float x, float u, float lift, out vec2 n) {
  float A = uPath.x, R = uPath.y, r = uPath.z, F = uPath.w, z, h;
  if (u < 0.) { float a = min(-u / r, Q); z = -r * sin(a); h = -r * (1. - cos(a)) - max(-u - r * Q, 0.); n = vec2(-sin(a), cos(a)); }
  else if (u < A) { z = u; h = 0.; n = vec2(0., 1.); }
  else { float a = min((u - A) / R, Q); z = A + R * sin(a); h = R * (1. - cos(a)) + max(u - A - R * Q, 0.); n = vec2(-sin(a), cos(a)); }
  z += n.x * lift; h += n.y * lift;
  float w = (F + z) / F, eye = (uCam.w - uCam.z) / uCam.y;
  vec2 p = vec2(uCam.x + x * uCam.y / w, uCam.z + (eye - h) * uCam.y / w);
  return vec4((2. * p.x / uView.x - 1.) * w, (1. - 2. * p.y / uView.y) * w, 0., w);
}
`;

const TAPE_FRAG = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vN;
uniform float uSpeed, uLanes, uHot, uRow, uRowsPerU;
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
  float reach = exp(-max(u, 0.) * 1.15) * step(-.12, u);
  c += uCol[lane] * (uDown[lane] * .20 + uFlash[lane] * .55) * reach * mix(.35, 1., isTape);
  c *= 1. - rim * .35;
  if (u < 0.) c *= 1. - .55 * smoothstep(0., .5, -u);

  float a = 1. - smoothstep(uFade.x, uFade.y, u);
  o = vec4(c * a, a);
}`;

const SHAPE_FRAG = `#version 300 es
precision highp float;
in vec4 vC; in vec3 vK;
out vec4 o;
void main() {
  float d = dot(vK.xy, vK.xy);
  float a = vC.a * (d > 0. ? pow(max(0., 1. - d), 1.7) : 1.);
  o = vec4(vC.rgb * a, a * (1. - vK.z));      // vK.z = 1 adds light instead of covering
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
      void main() { vP = aP; gl_Position = place(aP.x, aP.y, 0., vN); }`, TAPE_FRAG);
    this.shapeProg = make(PATH_GLSL + `
      in vec3 aP; in vec4 aC; in vec3 aK; out vec4 vC; out vec3 vK;
      void main() { vec2 n; vC = aC; vK = aK; gl_Position = place(aP.x, aP.y, aP.z, n); }`, SHAPE_FRAG);

    // The ribbon: finer where it bends.
    const { A, R, r } = this.path, us = [];
    for (let u = -5; u < -r * QUARTER; u += .4) us.push(u);
    for (let i = 14; i > 0; i--) us.push(-r * QUARTER * i / 14);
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

    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.COLS, this.ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(this.COLS * this.ROWS));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.rowBytes = new Uint8Array(this.COLS);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.setLanes(4);
  }

  setLanes(k, frets = false) {
    this.lanes = k;
    this.colors = (frets ? FRET_COLORS.slice(0, k) : LANE_COLORS[k]).map(rgb);
    this.flatColors = new Float32Array(15);
    this.colors.forEach((c, i) => this.flatColors.set(c, i * 3));
  }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, d = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h;
    const W = Math.round(w * d), H = Math.round(h * d);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  /* Where the tape sits on screen. */
  look(cam) { this.cam = cam; }

  /* The same bend as the shader, for placing labels and reading touches. */
  project(x, u, lift = 0) {
    const { A, R, r, F } = this.path, { cx, half, horizon, head } = this.cam;
    let z, h, nz, nh;
    if (u < 0) { const a = Math.min(-u / r, QUARTER); z = -r * Math.sin(a); h = -r * (1 - Math.cos(a)) - Math.max(-u - r * QUARTER, 0); nz = -Math.sin(a); nh = Math.cos(a); }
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

  /* Note length along the tape, chosen so a splice looks the same shape on any screen. */
  get noteLen() {
    const eye = (this.cam.head - this.cam.horizon) / this.cam.half;
    return Math.max(2 / this.lanes * .80 / 2.35 * this.path.F / eye, 30 / this.cam.half * this.path.F / eye);
  }

  /* A splice: a slab of colored leader with its ends cut on the slant. */
  note(lane, u, c, { alpha = 1, line = true, wide = .41, T = .075 } = {}) {
    const X = this.laneX(lane), hw = 2 / this.lanes * wide, L = this.noteLen / 2, s = hw * .17;
    const a = X - hw, b = X + hw, dark = c.map(v => v * .52), side = c.map(v => v * .68), pale = c.map(v => v + (1 - v) * .34);
    this.quad([[a - s - .012, u - L - .05, .003], [b - s + .012, u - L - .05, .003], [b + s + .02, u + L, .003], [a + s - .02, u + L, .003]], [.03, .015, .01], .5 * alpha);
    if (X > .05) this.quad([[a - s, u - L, 0], [a - s, u - L, T], [a + s, u + L, T], [a + s, u + L, 0]], side, alpha);
    if (X < -.05) this.quad([[b - s, u - L, 0], [b - s, u - L, T], [b + s, u + L, T], [b + s, u + L, 0]], side, alpha);
    this.quad([[a - s, u - L, 0], [b - s, u - L, 0], [b - s, u - L, T], [a - s, u - L, T]], dark, alpha);
    this.quad([[a - s, u - L, T], [b - s, u - L, T], [b + s, u + L, T], [a + s, u + L, T]], c, alpha, pale, alpha);
    if (line) {
      const m = L * .17, q = s * .17, k = c[0] + c[1] + c[2] > 2.45 ? [.16, .10, .07] : [1, .98, .92];
      this.quad([[a - q + hw * .16, u - m, T + .002], [b - q - hw * .16, u - m, T + .002], [b + q - hw * .16, u + m, T + .002], [a + q + hw * .16, u + m, T + .002]], k, .92 * alpha);
    }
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

  /* The slot you are aiming for. */
  target(lane, down, flash) {
    const c = this.colors[lane], X = this.laneX(lane), hw = 2 / this.lanes * .435, L = this.noteLen / 2 * 1.18, s = hw * .17;
    const ring = (g, l, col, a) => {
      const w = hw - g, y = L - g * 1.25, k = s * y / L;
      this.quad([[X - w - k, -y, l], [X + w - k, -y, l], [X + w + k, y, l], [X - w + k, y, l]], col, a);
    };
    ring(-.014, .004, [.05, .025, .018], .85);
    ring(0, .006, c.map(v => v * (.72 + .28 * down)), 1);
    ring(.024, .008, down ? c.map(v => v * .62) : [.075, .042, .03], 1);
    if (flash > 0) ring(.0, .01, [1, .98, .9], flash * .9);
    const m = .010;
    this.quad([[X - hw * .8, -m, .012], [X + hw * .8, -m, .012], [X + hw * .8, m, .012], [X - hw * .8, m, .012]], down ? [1, .98, .92] : c, down ? 1 : .85);
  }

  /* The chrome roller the tape runs over, seen at either side. */
  roller() {
    const r = this.path.r, bands = [[.16, .30], [.05, .62], [-.03, .93], [-.10, .80], [-.19, .42], [-.29, .22], [-.40, .52], [-.50, .30], [-.62, .12]];
    for (const [a, b] of [[-1.13, -1.012], [1.012, 1.13]]) {
      for (let i = 0; i < bands.length - 1; i++) {
        const [u0, v0] = bands[i], [u1, v1] = bands[i + 1], t = v => [v * .92, v * .97, v];
        this.quad([[a, u0, .02], [b, u0, .02], [b, u1, .02], [a, u1, .02]], t(v0), 1, t(v1), 1);
      }
    }
    for (const x of [-1.006, 1.006]) this.quad([[x - .008, .2, .05], [x + .008, .2, .05], [x + .008, -r * 1.4, .05], [x - .008, -r * 1.4, .05]], [.86, .9, .9], 1, [.3, .33, .33], 1);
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
  }
  /* Soft shade on the floor either side of the tape. */
  shadow(a) {
    const k = [0, 0, 0], { A, R } = this.path, us = [-.05, 1, 2.4, A, A + R * .5, A + R, A + R * QUARTER, A + R * QUARTER + 8];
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
