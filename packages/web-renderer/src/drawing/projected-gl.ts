import type {ProjectedPanel} from './projected-fill';

// Use the same four vertices per corner and perspective-correct edge
// distances as projected-fill.ts. The WebGL viewport starts at the bottom.
// Keep the vertex arithmetic in device coordinates and flip only on copy.
const vertex = `#version 300 es
uniform vec4 axisX, axisY, origin, sizeAndScale;
out vec4 edges;
void main() {
  int corner = gl_VertexID / 4;
  int part = gl_VertexID % 4;
  vec2 size = sizeAndScale.xy;
  vec2 offset = vec2(axisX.w, axisY.w);
  float x = corner == 1 || corner == 2 ? size.x : 0.;
  float y = corner >= 2 ? size.y : 0.;
  vec3 a = axisX.xyz, b = axisY.xyz, c = origin.xyz;
  vec3 point = a*(x+offset.x) + b*(y+offset.y) + c;

  vec3 cof = cross(b, c);
  float inv = 1. / (a.x*cof.x + (a.y*cof.y + a.z*cof.z));
  vec3 u = cof * inv;
  vec3 v = cross(c, a) * inv;
  vec3 w = cross(a, b) * inv;
  vec2 end = offset + size;
  vec4 gx = vec4(u.x-w.x*offset.x, v.x-w.x*offset.y, -u.x+w.x*end.x, -v.x+w.x*end.y);
  vec4 gy = vec4(u.y-w.y*offset.x, v.y-w.y*offset.y, -u.y+w.y*end.x, -v.y+w.y*end.y);
  edges = vec4(x, y, size.x-x, size.y-y) * inversesqrt(gx*gx + gy*gy) + point.z*.5;

  vec2 xy = point.xy;
  if (part != 3) {
    int next = (corner + 1) % 4;
    vec2 left = -normalize(vec2(gx[corner], gy[corner]));
    vec2 right = -normalize(vec2(gx[next], gy[next]));
    float turn = sign(left.x*right.y - left.y*right.x);
    vec2 middle = dot(left,right) < -0.8
      ? vec2(right.y-left.y, left.x-right.x)*turn : left+right;
    xy += (part == 1 ? normalize(middle) : part == 2 ? right : left) * point.z;
    edges -= point.z;
  }
  gl_Position = vec4(xy*sizeAndScale.zw - point.zz, 0., point.z);
}`;

const fragment = `#version 300 es
precision highp float;
in vec4 edges;
uniform vec4 color;
out vec4 outputColor;
void main() {
  vec2 d = min(edges.xy, edges.zw);
  float coverage = clamp(min(d.x, d.y) * gl_FragCoord.w, 0., 1.);
  outputColor = vec4(color.rgb, 1.) * color.a * coverage;
}`;

export const makeProjectedGl = (signal: AbortSignal, strip: number[]) => {
	const canvas = new OffscreenCanvas(1, 1);
	const gl = canvas.getContext('webgl2', {
		antialias: false,
		depth: false,
		stencil: false,
	});
	if (!gl) return null;
	const dispose = () => {
		canvas.width = 0;
		canvas.height = 0;
		gl.getExtension('WEBGL_lose_context')?.loseContext();
	};

	signal.addEventListener('abort', dispose, {once: true});
	const program = gl.createProgram();
	if (!program) throw new Error('Could not create projected fill program');
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) throw new Error('Could not create projected fill shader');
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}

	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS))
		throw new Error(
			gl.getProgramInfoLog(program) ?? 'Could not link projected fill program',
		);
	gl.useProgram(program);
	gl.disable(gl.DITHER);
	// The framebuffer and index buffer live until the export releases its context.
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ELEMENT_ARRAY_BUFFER,
		new Uint16Array(strip),
		gl.STATIC_DRAW,
	);
	// Blend into a copy of the backdrop. Compositing an intermediate
	// transparent canvas in 2D would round fractional alpha twice.
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
	gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gl.createFramebuffer());
	gl.framebufferTexture2D(
		gl.READ_FRAMEBUFFER,
		gl.COLOR_ATTACHMENT0,
		gl.TEXTURE_2D,
		texture,
		0,
	);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	const maxSize = Math.min(
		gl.getParameter(gl.MAX_TEXTURE_SIZE),
		gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
	);
	const axisX = gl.getUniformLocation(program, 'axisX');
	const axisY = gl.getUniformLocation(program, 'axisY');
	const origin = gl.getUniformLocation(program, 'origin');
	const sizeAndScale = gl.getUniformLocation(program, 'sizeAndScale');
	const color = gl.getUniformLocation(program, 'color');
	return (
		ctx: OffscreenCanvasRenderingContext2D,
		{matrix: m, dimensions: b, rgb, opacity}: ProjectedPanel & {rgb: number[]},
	) => {
		const {width, height} = ctx.canvas;
		const w = Math.ceil(width / 64) * 64;
		const h = Math.ceil(height / 64) * 64;
		if (signal.aborted || gl.isContextLost() || Math.max(w, h) > maxSize)
			return false;
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h)
			return false;
		gl.viewport(0, 0, w, h);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			ctx.canvas,
		);
		gl.blitFramebuffer(
			0,
			0,
			width,
			height,
			0,
			0,
			width,
			height,
			gl.COLOR_BUFFER_BIT,
			gl.NEAREST,
		);
		gl.uniform4f(axisX, m.a, m.b, m.m14, b.left);
		gl.uniform4f(axisY, m.c, m.d, m.m24, b.top);
		gl.uniform4f(origin, m.e, m.f, m.m44, 0);
		gl.uniform4f(sizeAndScale, b.width, b.height, 2 / w, 2 / h);
		gl.uniform4f(
			color,
			rgb[0],
			rgb[1],
			rgb[2],
			Math.floor(opacity * 255) / 255,
		);
		gl.drawElements(gl.TRIANGLE_STRIP, strip.length, gl.UNSIGNED_SHORT, 0);
		if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return false;
		ctx.save();
		try {
			ctx.setTransform(1, 0, 0, -1, 0, h);
			ctx.globalCompositeOperation = 'copy';
			ctx.drawImage(canvas, 0, 0);
		} finally {
			ctx.restore();
		}

		return true;
	};
};
