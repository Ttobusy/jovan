// Paints film pictures in the visitor's palette. The night in every picture is
// transparent, so the page colour is already the sky; this repaints the coral
// parts (marked with an alpha of 247) in the palette's accent and blends two
// neighbouring frames in one pass.
const VERT = `#version 300 es
in vec2 a; out vec2 uv; void main() { uv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }`;
const FRAG = `#version 300 es
precision mediump float;
in vec2 uv; out vec4 o;
uniform sampler2D A, B; uniform float k; uniform vec3 accent;
const vec3 L = vec3(.3, .59, .11), CORAL = vec3(.878, .478, .333);
vec4 dye(sampler2D t) {
  vec4 c = texture(t, uv);
  float a = c.a * 255.;
  float marked = clamp((255. - a) / 8., 0., 1.) * step(243.5, a);
  // Soft edges have no marker left, so they are matched by colour instead.
  float hue = dot(normalize(c.rgb - dot(c.rgb, L) + 1e-4), normalize(CORAL - dot(CORAL, L)));
  float edge = step(a, 243.5) * smoothstep(.975, .995, hue) * smoothstep(.25, .45, c.r - c.b);
  float m = max(marked, edge), s = dot(c.rgb, L) / dot(CORAL, L);
  vec3 dyed = accent * min(s, 1.) + (1. - accent) * clamp(s - 1., 0., 1.) * .6;
  if (a > 243.5) c.a = 1.;
  return vec4(mix(c.rgb, dyed, m) * c.a, c.a);
}
void main() { o = k > 0. ? mix(dye(A), dye(B), k) : dye(A); }`;

export function createPainter(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
  const at = (n) => gl.getUniformLocation(prog, n), uk = at('k'), ua = at('accent');
  gl.uniform1i(at('A'), 0); gl.uniform1i(at('B'), 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const slots = [0, 1].map((unit) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return { unit, tex, pic: null };
  });
  const load = (slot, pic) => {
    if (slot.pic === pic) return;
    gl.activeTexture(gl.TEXTURE0 + slot.unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); slot.pic = pic;
  };
  return {
    accent([r, g, b]) { gl.uniform3f(ua, r / 255, g / 255, b / 255); },
    draw(first, second = null, k = 0) {
      // The next frame is usually already in the second slot: swap, do not reload.
      if (slots[1].pic === first) {
        slots.reverse(); gl.uniform1i(at('A'), slots[0].unit); gl.uniform1i(at('B'), slots[1].unit);
      }
      load(slots[0], first);
      if (second && k) load(slots[1], second);
      gl.uniform1f(uk, second ? k : 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}

/** The accent of the palette in use, as [r, g, b]. */
export function accentColour() {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--terracotta)';
  document.body.append(probe);
  const c = getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number); probe.remove();
  return c;
}
export const PIC = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
