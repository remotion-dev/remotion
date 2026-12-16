// Project a solid quad with an antialiasing ramp one device pixel wide.
// The coverage calculation follows Skia Graphite's per-edge quad model.
// Only the nearest edge contributes at a corner. Interpolate all four
// distances in perspective, then undo the homogeneous scale per fragment.
const shader = `
struct Panel {
  xAxis: vec4f, yAxis: vec4f, origin: vec4f,
  sizeAndScale: vec4f, color: vec4f
}
@group(0) @binding(0) var<uniform> panel: Panel;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) edges: vec4f
}

@vertex fn project(@builtin(vertex_index) id: u32) -> Vertex {
  let corner = id / 4u;
  let part = id % 4u;
  let offset = vec2f(panel.xAxis.w, panel.yAxis.w);
  let size = panel.sizeAndScale.xy;
  let x = select(0., size.x, corner == 1u || corner == 2u);
  let y = select(0., size.y, corner >= 2u);
  let a = panel.xAxis.xyz;
  let b = panel.yAxis.xyz;
  let c = panel.origin.xyz;
  let point = a*(x+offset.x) + b*(y+offset.y) + c;

  // Rows of the inverse homography. Keep the product order stable near
  // subpixel boundaries where a one-ULP shift changes edge coverage.
  let cof = cross(b, c);
  let inv = 1. / (a.x*cof.x + (a.y*cof.y + a.z*cof.z));
  let u = cof * inv;
  let v = cross(c, a) * inv;
  let w = cross(a, b) * inv;
  let far = offset + size;
  let gx = vec4f(u.x-w.x*offset.x, v.x-w.x*offset.y, -u.x+w.x*far.x, -v.x+w.x*far.y);
  let gy = vec4f(u.y-w.y*offset.x, v.y-w.y*offset.y, -u.y+w.y*far.x, -v.y+w.y*far.y);
  var edges = vec4f(x, y, size.x-x, size.y-y) * inverseSqrt(gx*gx+gy*gy) + point.z*.5;
  var xy = point.xy;
  if (part != 3u) {
    let next = (corner + 1u) % 4u;
    let left = -normalize(vec2f(gx[corner], gy[corner]));
    let right = -normalize(vec2f(gx[next], gy[next]));
    // Use a perpendicular to the difference for nearly opposite normals.
    let turn = sign(left.x*right.y - left.y*right.x);
    let middle = select(left+right, vec2f(right.y-left.y, left.x-right.x)*turn,
                        dot(left,right) < -0.8);
    let normal = select(select(left, right, part == 2u), normalize(middle), part == 1u);
    xy += normal * point.z;
    edges -= point.z;
  }
  let clip = xy * panel.sizeAndScale.zw + vec2f(-point.z, point.z);
  return Vertex(vec4f(clip, 0., point.z), edges);
}

// Snap projected corners to the rasterizer's subpixel grid.
fn projected(x: f32, y: f32) -> vec2f {
  let p = panel.xAxis.xyz*x + panel.yAxis.xyz*y + panel.origin.xyz;
  return round(p.xy/p.z * 256.) / 256.;
}

fn side(a: vec2f, b: vec2f, p: vec2f) -> f32 {
  let edge = b-a;
  let delta = p-a;
  let crossProduct = edge.x*delta.y - edge.y*delta.x;
  // A sample exactly on a shared edge belongs to just one face.
  let topLeft = edge.y < 0. || (edge.y == 0. && edge.x > 0.);
  return select(crossProduct, select(-1., 1., topLeft), crossProduct == 0.);
}

fn inside(a: vec2f, b: vec2f, c: vec2f, d: vec2f, p: vec2f) -> f32 {
  let sides = vec4f(side(a,b,p), side(b,c,p), side(c,d,p), side(d,a,p));
  return f32(all(sides > vec4f(0.)) || all(sides < vec4f(0.)));
}

@fragment fn shade(vertex: Vertex) -> @location(0) vec4f {
  // origin.w flags thin clipped strips. Test the four sample locations
  // against the entire quad instead of using only the nearest edge.
  if (panel.origin.w > 0.) {
    let lo = vec2f(panel.xAxis.w, panel.yAxis.w);
    let hi = lo + panel.sizeAndScale.xy;
    let a = projected(lo.x, lo.y);
    let b = projected(hi.x, lo.y);
    let c = projected(hi.x, hi.y);
    let d = projected(lo.x, hi.y);
    let u = vec2f(-0.125, -0.375);
    let v = vec2f(0.375, -0.125);
    let p = vertex.pos.xy;
    let n = inside(a,b,c,d,p+u) + inside(a,b,c,d,p-u)
          + inside(a,b,c,d,p+v) + inside(a,b,c,d,p-v);
    return panel.color * (n * 0.25);
  }
  let d = min(vertex.edges.xy, vertex.edges.zw);
  return panel.color * clamp(min(d.x, d.y) * vertex.pos.w, 0., 1.);
}
`;

const prepare = async (device: GPUDevice) => {
	const module = device.createShaderModule({code: shader});
	const blend: GPUBlendComponent = {
		srcFactor: 'one',
		dstFactor: 'one-minus-src-alpha',
	};
	const pipeline = await device.createRenderPipelineAsync({
		layout: 'auto',
		vertex: {module, entryPoint: 'project'},
		fragment: {
			module,
			entryPoint: 'shade',
			targets: [{format: 'rgba8unorm', blend: {color: blend, alpha: blend}}],
		},
		primitive: {topology: 'triangle-strip', stripIndexFormat: 'uint16'},
	});
	// Each corner contributes an incoming normal, a bisector, an outgoing
	// normal and an anchor. Join the four edge strips and fill the center.
	const strip = [
		1, 2, 3, 4, 7, 5, 5, 6, 7, 8, 11, 9, 9, 10, 11, 12, 15, 13, 13, 14, 15, 0,
		3, 1, 3, 3, 7, 15, 11,
	];
	const indices = device.createBuffer({
		size: 60,
		usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
	});
	device.queue.writeBuffer(indices, 0, new Uint16Array([...strip, 0]));
	const params = device.createBuffer({
		size: 80,
		usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
	});
	const group = device.createBindGroup({
		layout: pipeline.getBindGroupLayout(0),
		entries: [{binding: 0, resource: {buffer: params}}],
	});
	return {pipeline, indices, params, group, count: strip.length};
};

const createRenderer = async (signal: AbortSignal) => {
	const adapter = await navigator.gpu?.requestAdapter();
	if (!adapter || signal.aborted) return null;
	const device = await adapter.requestDevice();
	if (signal.aborted) {
		device.destroy();
		return null;
	}

	const canvas = new OffscreenCanvas(1, 1);
	const gpu = canvas.getContext('webgpu');
	if (!gpu) {
		device.destroy();
		return null;
	}

	const cleanup = () => {
		gpu.unconfigure();
		canvas.width = 0;
		canvas.height = 0;
		device.destroy();
	};

	signal.addEventListener('abort', cleanup, {once: true});
	let lost = false;
	device.lost.then(() => {
		lost = true;
	});
	const {pipeline, indices, params, group, count} = await prepare(device);
	if (signal.aborted || lost) return null;
	gpu.configure({
		device,
		format: 'rgba8unorm',
		alphaMode: 'premultiplied',
		usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
	} as GPUCanvasConfiguration);
	return async (
		ctx: OffscreenCanvasRenderingContext2D,
		transform: DOMMatrix,
		{bounds, sampleThinStrip}: {bounds: DOMRect; sampleThinStrip: boolean},
		rgb: number[],
	) => {
		if (signal.aborted || lost) return false;
		const {width, height} = ctx.canvas;
		// Chromium rounds its compositor backing size up to whole tiles.
		// The viewport scale affects subpixel rounding in the vertex stage.
		const w = Math.ceil(width / 64) * 64;
		const h = Math.ceil(height / 64) * 64;
		if (Math.max(w, h) > device.limits.maxTextureDimension2D) return false;
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		const m = transform;
		const values = new Float32Array([
			m.a,
			m.b,
			m.m14,
			bounds.left,
			m.c,
			m.d,
			m.m24,
			bounds.top,
			m.e,
			m.f,
			m.m44,
			Number(sampleThinStrip),
			bounds.width,
			bounds.height,
			2 / w,
			-2 / h,
			...rgb,
			1,
		]);
		let failed = false;
		device.pushErrorScope('validation');
		device.pushErrorScope('out-of-memory');
		try {
			const texture = gpu.getCurrentTexture();
			// Blend against the painted background in the same render pass.
			// Compositing an 8-bit transparent intermediate rounds the edge twice.
			device.queue.copyExternalImageToTexture(
				{source: ctx.canvas},
				{texture, premultipliedAlpha: true},
				[width, height],
			);
			device.queue.writeBuffer(params, 0, values);
			const encoder = device.createCommandEncoder();
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					{view: texture.createView(), loadOp: 'load', storeOp: 'store'},
				],
			});
			pass.setScissorRect(0, 0, width, height);
			pass.setPipeline(pipeline);
			pass.setBindGroup(0, group);
			pass.setIndexBuffer(indices, 'uint16');
			pass.drawIndexed(count);
			pass.end();
			device.queue.submit([encoder.finish()]);
		} finally {
			const errors = await Promise.all([
				device.popErrorScope(),
				device.popErrorScope(),
			]);
			failed = errors.some(Boolean);
		}

		if (failed || lost || signal.aborted) return false;
		ctx.save();
		try {
			ctx.resetTransform();
			ctx.globalCompositeOperation = 'copy';
			ctx.drawImage(canvas, 0, 0);
		} finally {
			ctx.restore();
		}

		return true;
	};
};

// Keep the device and surface local to one export. Concurrent screenshots
// must not share uniforms or an in-flight background copy with video frames.
export const makeProjectedFill = (signal: AbortSignal | null) => {
	let pending: ReturnType<typeof createRenderer> | undefined;
	const controller = new AbortController();
	const dispose = () => controller.abort();
	return {
		draw: async ({
			context,
			matrix,
			dimensions,
			sampleThinStrip,
			color,
		}: {
			context: OffscreenCanvasRenderingContext2D;
			matrix: DOMMatrix;
			dimensions: DOMRect;
			sampleThinStrip: boolean;
			color: string;
		}) => {
			if (
				!navigator.gpu ||
				signal?.aborted ||
				controller.signal.aborted ||
				context.globalAlpha !== 1 ||
				context.globalCompositeOperation !== 'source-over'
			)
				return false;
			const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
			if (!match) return false;
			if (!pending) {
				signal?.addEventListener('abort', dispose, {once: true});
				const timer = setTimeout(dispose, 2000);
				pending = Promise.race([
					createRenderer(controller.signal),
					new Promise<null>((resolve) =>
						controller.signal.addEventListener('abort', () => resolve(null), {
							once: true,
						}),
					),
				]).finally(() => clearTimeout(timer));
			}

			try {
				const draw = await pending;
				if (!draw) return false;
				return await draw(
					context,
					matrix,
					{bounds: dimensions, sampleThinStrip},
					match.slice(1).map((c) => Number(c) / 255),
				);
			} catch {
				dispose();
				return false;
			}
		},
		[Symbol.dispose]: () => {
			signal?.removeEventListener('abort', dispose);
			dispose();
		},
	};
};
