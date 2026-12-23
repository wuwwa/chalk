export interface Brush { head: string; work: string }
export const brush = (head: string, work: string): Brush => ({ head, work });
export const glsl = (value: number) => Number.isInteger(value) ? `${value}.0` : `${value}`;

const opening = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define saturate(v) clamp(v, 0.0, 1.0)
out vec4 painted;
float eased(float t) { t = saturate(t); return t * t * (3.0 - 2.0 * t); }
vec2 eased(vec2 t) { t = saturate(t); return t * t * (3.0 - 2.0 * t); }
vec3 eased(vec3 t) { t = saturate(t); return t * t * (3.0 - 2.0 * t); }
#define smoothstep(low, high, value) eased(((value) - (low)) / ((high) - (low)))
`;
export const wholeSheet = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }
`;

export class Program {
  private readonly program: WebGLProgram;
  private readonly shaders: WebGLShader[];
  private readonly places = new Map<string, WebGLUniformLocation | null>();
  private linked = false;

  constructor(private readonly gl: WebGL2RenderingContext, vertex: string, { head, work }: Brush) {
    this.program = gl.createProgram();
    this.shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, `${opening}${head}\nvoid main() {\n${work}\n}`]] as const).map(([kind, source]) => {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('Chalk could not start its graphics.');
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(this.program, shader);
      return shader;
    });
    ['place', 'normal', 'skin', 'colour'].forEach((name, slot) => gl.bindAttribLocation(this.program, slot, name));
    gl.linkProgram(this.program);
  }

  isBuilt(parallel: { COMPLETION_STATUS_KHR: number } | null) {
    return this.linked || !parallel || !!this.gl.getProgramParameter(this.program, parallel.COMPLETION_STATUS_KHR);
  }

  use() {
    const { gl } = this;
    if (!this.linked) {
      if (!gl.getProgramParameter(this.program, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(`Chalk graphics: ${this.shaders.map(shader => gl.getShaderInfoLog(shader)).join(' ')}${gl.getProgramInfoLog(this.program)}`);
      }
      this.shaders.forEach(shader => gl.deleteShader(shader));
      this.linked = true;
    }
    gl.useProgram(this.program);
    return this;
  }

  place(name: string) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name));
    return this.places.get(name)!;
  }
  one(name: string, value: number) { this.gl.uniform1f(this.place(name), value); return this; }
  two(name: string, x: number, y: number) { this.gl.uniform2f(this.place(name), x, y); return this; }
  three(name: string, value: readonly number[]) { this.gl.uniform3fv(this.place(name), value); return this; }
  four(name: string, value: readonly number[] | Float32Array) { this.gl.uniform4fv(this.place(name), value); return this; }
  sixteen(name: string, value: Float32Array) { this.gl.uniformMatrix4fv(this.place(name), false, value); return this; }
  sheet(name: string, unit: number, texture: WebGLTexture) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(this.place(name), unit);
    return this;
  }
  dispose() { this.gl.deleteProgram(this.program); }
}

export interface Sheet { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number }

export function makeSheet(gl: WebGL2RenderingContext, format: number, width: number, height: number, levels = 1): Sheet {
  const texture = gl.createTexture(), frame = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, levels > 1 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, levels > 1 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, frame, width, height };
}

export function dropSheet(gl: WebGL2RenderingContext, sheet: Sheet) {
  gl.deleteTexture(sheet.texture); gl.deleteFramebuffer(sheet.frame);
}
