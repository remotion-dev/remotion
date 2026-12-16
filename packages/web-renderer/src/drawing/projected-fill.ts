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
  if (part != 3u && panel.origin.w < 2.) {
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
  // For a multisampled target, let the rasterizer cover the actual
  // samples. Premixing adjacent strips would blend their shared area twice.
  if (panel.origin.w == 2.) { return panel.color; }
  // On single-sample surfaces, approximate thin strips with four tests.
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

export type ProjectedPanel = {
	matrix: DOMMatrix;
	dimensions: DOMRect;
	sampleThinStrip: boolean;
	color: string;
};
type PanelInput = ProjectedPanel & {rgb: number[]};

// A multisample attachment can't receive a copyExternalImageToTexture.
// Seed all samples with the existing backdrop before painting the faces.
const prepareBackdrop = (device: GPUDevice) => {
	const module = device.createShaderModule({
		code: `
@group(0) @binding(0) var backdrop: texture_2d<f32>;
@vertex fn cover(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  return vec4f(vec2f(f32(i&1u), f32(i>>1u))*4.-1., 0., 1.);
}
@fragment fn backdropPixel(@builtin(position) p:vec4f)->@location(0) vec4f {
  return textureLoad(backdrop, vec2i(p.xy), 0);
}
`,
	});
	return device.createRenderPipelineAsync({
		layout: 'auto',
		vertex: {module, entryPoint: 'cover'},
		fragment: {
			module,
			entryPoint: 'backdropPixel',
			targets: [{format: 'rgba8unorm'}],
		},
		multisample: {count: 4},
	});
};

const prepare = async (device: GPUDevice, multisample: boolean) => {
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
		multisample: {count: multisample ? 4 : 1},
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
	return {
		pipeline,
		indices,
		params,
		group,
		count: strip.length,
		copy: multisample ? await prepareBackdrop(device) : null,
	};
};

// A changing camera can require the other pipeline halfway through an export.
// Bound both compilations and release the device if either stalls.
const withSetupTimeout = async <T>(
	controller: AbortController,
	setup: Promise<T>,
): Promise<T | null> => {
	const {signal} = controller;
	let onAbort: () => void = () => {};
	const aborted = new Promise<null>((resolve) => {
		onAbort = () => resolve(null);
		if (signal.aborted) onAbort();
		else signal.addEventListener('abort', onAbort, {once: true});
	});
	const timer = setTimeout(() => controller.abort(), 2000);
	try {
		return await Promise.race([setup, aborted]);
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort', onAbort);
	}
};

const shouldMultisample = (
	context: OffscreenCanvasRenderingContext2D,
	panels: ProjectedPanel[],
) => {
	if (!panels.some(({sampleThinStrip}) => sampleThinStrip)) return false;
	// The four-sample attachment and backdrop require 20 additional bytes
	// per padded pixel. Keep larger exports on the existing per-face path.
	const {width, height} = context.canvas;
	const extraBytes =
		Math.ceil(width / 64) * 64 * Math.ceil(height / 64) * 64 * 20;
	return extraBytes <= 192 * 1024 * 1024;
};

const createRenderer = async (controller: AbortController, multi: boolean) => {
	const {signal} = controller;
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
	const initial = await prepare(device, multi);
	let alternate: Promise<typeof initial | null> | undefined;
	if (signal.aborted || lost) return null;
	gpu.configure({
		device,
		format: 'rgba8unorm',
		alphaMode: 'premultiplied',
		usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
	} as GPUCanvasConfiguration);
	return async (
		ctx: OffscreenCanvasRenderingContext2D,
		panels: PanelInput[],
		multisampled: boolean,
	) => {
		const prepared =
			multisampled === multi
				? initial
				: await (alternate ??= withSetupTimeout(
						controller,
						prepare(device, multisampled),
					));
		if (!prepared) return false;
		const {pipeline, indices, params, group, count, copy} = prepared;
		if (signal.aborted || lost) return false;
		const {width, height} = ctx.canvas;
		// Chromium rounds its compositor backing size up to whole tiles.
		// The viewport scale affects subpixel rounding in the vertex stage.
		const w = Math.ceil(width / 64) * 64;
		const h = Math.ceil(height / 64) * 64;
		if (Math.max(w, h) > device.limits.maxTextureDimension2D) return false;
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		const stride =
			Math.ceil(80 / device.limits.minUniformBufferOffsetAlignment) *
			device.limits.minUniformBufferOffsetAlignment;
		const bufferSize = panels.length * stride;
		if (copy && bufferSize > device.limits.maxBufferSize) return false;
		let failed = false;
		let surface: GPUTexture | undefined;
		let backdrop: GPUTexture | undefined;
		let buffer: GPUBuffer | undefined;
		device.pushErrorScope('validation');
		device.pushErrorScope('out-of-memory');
		try {
			const texture = gpu.getCurrentTexture();
			if (copy) {
				surface = device.createTexture({
					size: [w, h],
					format: 'rgba8unorm',
					sampleCount: 4,
					usage: GPUTextureUsage.RENDER_ATTACHMENT,
				});
				backdrop = device.createTexture({
					size: [w, h],
					format: 'rgba8unorm',
					usage:
						GPUTextureUsage.COPY_DST |
						GPUTextureUsage.TEXTURE_BINDING |
						GPUTextureUsage.RENDER_ATTACHMENT,
				});
				buffer = device.createBuffer({
					size: bufferSize,
					usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
				});
			}

			device.queue.copyExternalImageToTexture(
				{source: ctx.canvas},
				{texture: backdrop ?? texture, premultipliedAlpha: true},
				[width, height],
			);
			const encoder = device.createCommandEncoder();
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					surface
						? {
								view: surface.createView(),
								resolveTarget: texture.createView(),
								loadOp: 'clear',
								storeOp: 'discard',
							}
						: {view: texture.createView(), loadOp: 'load', storeOp: 'store'},
				],
			});
			pass.setScissorRect(0, 0, width, height);
			if (copy && backdrop) {
				pass.setPipeline(copy);
				pass.setBindGroup(
					0,
					device.createBindGroup({
						layout: copy.getBindGroupLayout(0),
						entries: [{binding: 0, resource: backdrop.createView()}],
					}),
				);
				pass.draw(3);
			}

			pass.setPipeline(pipeline);
			pass.setIndexBuffer(indices, 'uint16');
			for (const [
				index,
				{matrix: m, dimensions: bounds, sampleThinStrip, rgb},
			] of panels.entries()) {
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
					sampleThinStrip ? (multisampled ? 2 : 1) : 0,
					bounds.width,
					bounds.height,
					2 / w,
					-2 / h,
					...rgb,
					1,
				]);
				const offset = index * stride;
				device.queue.writeBuffer(buffer ?? params, offset, values);
				pass.setBindGroup(
					0,
					buffer
						? device.createBindGroup({
								layout: pipeline.getBindGroupLayout(0),
								entries: [{binding: 0, resource: {buffer, offset, size: 80}}],
							})
						: group,
				);
				pass.drawIndexed(count);
			}

			pass.end();
			device.queue.submit([encoder.finish()]);
		} finally {
			surface?.destroy();
			backdrop?.destroy();
			buffer?.destroy();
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
		draw: async (
			context: OffscreenCanvasRenderingContext2D,
			panels: ProjectedPanel[],
		) => {
			if (
				!navigator.gpu ||
				signal?.aborted ||
				controller.signal.aborted ||
				context.globalAlpha !== 1 ||
				context.globalCompositeOperation !== 'source-over'
			)
				return false;
			const multisampled = shouldMultisample(context, panels);
			if (panels.length > 1 && !multisampled) return false;
			const inputs: PanelInput[] = [];
			for (const panel of panels) {
				const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(panel.color);
				if (!match) return false;
				inputs.push({
					...panel,
					rgb: match.slice(1).map((c) => Number(c) / 255),
				});
			}

			if (!pending) {
				signal?.addEventListener('abort', dispose, {once: true});
				pending = withSetupTimeout(
					controller,
					createRenderer(controller, multisampled),
				);
			}

			try {
				const draw = await pending;
				if (!draw) return false;
				return await draw(context, inputs, multisampled);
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
