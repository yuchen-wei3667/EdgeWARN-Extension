import type { Colormap } from '@edgewarn/web-utils/colormap';

/** From the website's MRMS layer (`mrmsShader.ts`, `scalarColorShader.ts`, `glProgram.ts`). */

const VERTEX = `#version 300 es
in vec2 a_position;
uniform mat4 u_matrix;
out vec2 v_mercator;
void main() {
  v_mercator = a_position;
  gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
}`;

const float = (value: number) => (Number.isInteger(value) ? `${value}.0` : String(value));

/** The colour table as a balanced tree of comparisons, so its breaks stay exact. */
function colorFunction({ thresholds, interpolate }: Colormap): string {
  const color = (index: number) => `vec4(${[...thresholds[index]!.rgb, thresholds[index]!.alpha ?? 255].map(float).join(',')})`;
  const branch = (low: number, high: number): string => {
    if (low < high) {
      const middle = Math.ceil((low + high) / 2);
      return `if (v < ${float(thresholds[middle]!.value)}) { ${branch(low, middle - 1)} } else { ${branch(middle, high)} }`;
    }
    if (!interpolate || low === thresholds.length - 1) return `return ${color(low)} / 255.0;`;
    const from = thresholds[low]!.value;
    return `return mix(${color(low)}, ${color(low + 1)}, clamp((v - ${float(from)}) / ${float(thresholds[low + 1]!.value - from)}, 0.0, 1.0)) / 255.0;`;
  };
  return `vec4 colorOf(float v) { ${branch(0, thresholds.length - 1)} }`;
}

/** Each pixel finds its own latitude, so the picture is exact at any zoom. The four nearest cells are blended, skipping empty ones. */
const fragment = (colors: Colormap) => `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D u_tile;
uniform float u_opacity;
uniform vec4 u_grid;    // first column's longitude, column step, first row's latitude, row step
uniform vec3 u_origin;  // the tile's first column and row, and the grid cells in one texel
uniform vec2 u_packing; // value = x + y * packed number
uniform float u_lowest;
in vec2 v_mercator;
out vec4 color;
${colorFunction(colors)}
const float PI = 3.14159265358979;
vec2 read(ivec2 texel) { // value, and 1 if there is one
  uint code = texelFetch(u_tile, clamp(texel + 1, ivec2(0), textureSize(u_tile, 0) - 1), 0).r;
  float value = u_packing.x + u_packing.y * (float(code) - 1.0);
  return code > 0u && value > u_lowest ? vec2(value, 1.0) : vec2(0.0);
}
void main() {
  float lon = v_mercator.x * 360.0 - 180.0;
  float lat = degrees(atan(sinh(PI * (1.0 - 2.0 * v_mercator.y))));
  vec2 cell = vec2((lon - u_grid.x) / u_grid.y, (u_grid.z - lat) / u_grid.w);
  vec2 texel = (cell - u_origin.xy - (u_origin.z - 1.0) * 0.5) / u_origin.z;
  ivec2 base = ivec2(floor(texel));
  vec2 f = texel - vec2(base);
  vec2 a = read(base), b = read(base + ivec2(1, 0)), c = read(base + ivec2(0, 1)), d = read(base + ivec2(1, 1));
  vec4 weights = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * vec4(a.y, b.y, c.y, d.y);
  float coverage = weights.x + weights.y + weights.z + weights.w;
  if (coverage <= 0.0) discard;
  color = colorOf(dot(weights, vec4(a.x, b.x, c.x, d.x)) / coverage);
  color.a *= coverage * u_opacity;
}`;

const UNIFORMS = ['u_matrix', 'u_tile', 'u_opacity', 'u_grid', 'u_origin', 'u_packing', 'u_lowest'] as const;

export interface RadarProgram {
  program: WebGLProgram;
  position: number;
  uniforms: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
}

export function linkRadarProgram(gl: WebGL2RenderingContext, colors: Colormap): RadarProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(colors)]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)).join(' ');
    throw new Error(`Radar shader failed: ${gl.getProgramInfoLog(program)} ${log}`);
  }
  return {
    program,
    position: gl.getAttribLocation(program, 'a_position'),
    uniforms: Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as RadarProgram['uniforms'],
  };
}
