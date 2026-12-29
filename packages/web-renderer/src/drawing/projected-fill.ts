import {fitsImageCache} from './draw-cropped-image';
import {makeProjectedGl} from './projected-gl';
import {transformDOMRect} from './transform-rect-with-matrix';

// Project a solid quad with an antialiasing ramp one device pixel wide.
// The coverage calculation follows Skia Graphite's per-edge quad model.
// Only the nearest edge contributes at a corner. Interpolate all four
// distances in perspective, then undo the homogeneous scale per fragment.
const shader = `
struct Panel {
  xAxis: vec4f, yAxis: vec4f, origin: vec4f,
  sizeAndScale: vec4f, color: vec4f
}
@group(0) @binding(0) var<storage, read> panels: array<Panel>;
@group(1) @binding(0) var source: texture_2d<f32>;
@group(1) @binding(1) var linearSampler: sampler;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) edges: vec4f,
  // Each vertex carries the same RGB and sampling mode. Flat interpolation
  // changes multisampled corner coverage on Metal.
  @location(1) @interpolate(linear) paint: vec4f,
  @location(2) @interpolate(linear) alpha: f32,
  @location(3) local: vec2f
}

@vertex fn project(@builtin(vertex_index) id: u32, @builtin(instance_index) index: u32) -> Vertex {
  let panel = panels[index];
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
  return Vertex(vec4f(clip, 0., point.z), edges, vec4f(panel.color.rgb, panel.origin.w), panel.color.a, vec2f(x, y) + offset);
}

// Snap projected corners to the rasterizer's subpixel grid.
fn projected(x: f32, y: f32) -> vec2f {
  let panel = panels[0];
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

// Extend the outer texels over the AA ramp. Sampling transparent
// padding instead makes edge softness depend on the perspective scale.
@fragment fn shadeTexture(vertex: Vertex) -> @location(0) vec4f {
  // Keep partially visible texels, but never blend across a crop edge
  // into a source row or column that was completely clipped by object-fit.
  let panel = panels[0];
  let start = vec2f(panel.xAxis.w, panel.yAxis.w);
  let lo = floor(start) + 0.5;
  let hi = ceil(start + panel.sizeAndScale.xy) - 0.5;
  let uv = clamp(vertex.local, lo, hi) / vec2f(textureDimensions(source));
  let texel = textureSampleLevel(source, linearSampler, uv, 0.);
  // Apply the plane coverage once, after blending the premultiplied texel
  // over its solid backing. A transparent backing leaves the texel intact.
  let backing = vec4f(vertex.paint.rgb, 1.) * vertex.alpha;
  let color = texel + backing * (1. - texel.a);
  let d = min(vertex.edges.xy, vertex.edges.zw);
  return color * clamp(min(d.x, d.y) * vertex.pos.w, 0., 1.);
}

@fragment fn shade(vertex: Vertex) -> @location(0) vec4f {
  let color = vec4f(vertex.paint.rgb, 1.) * vertex.alpha;
  // For a multisampled target, let the rasterizer cover the actual
  // samples. Premixing adjacent strips would blend their shared area twice.
  if (vertex.paint.w > 1.5) { return color; }
  // The single-sample path submits exactly one panel. Approximate its
  // thin strips with four tests.
  if (vertex.paint.w > 0.5) {
    let panel = panels[0];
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
    return color * (n * 0.25);
  }
  let d = min(vertex.edges.xy, vertex.edges.zw);
  return color * clamp(min(d.x, d.y) * vertex.pos.w, 0., 1.);
}
`;

export type ProjectedPanel = {
	matrix: DOMMatrix;
	dimensions: DOMRect;
	opacity: number;
	sampleThinStrip: boolean;
} & (
	| {color: string; texture?: never}
	| {
			texture: {
				clipped: boolean;
				source: OffscreenCanvas | HTMLCanvasElement | HTMLImageElement;
				width: number;
				height: number;
				x: number;
				y: number;
			};
			color: string | null;
	  }
);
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

// Five vec4f values per WGSL Panel, packed in one storage buffer.
const panelFloats = 20;
const panelBytes = panelFloats * Float32Array.BYTES_PER_ELEMENT;

// Each corner contributes an incoming normal, a bisector, an outgoing
// normal and an anchor. Join the four edge strips and fill the center.
const quadIndices = [
	1, 2, 3, 4, 7, 5, 5, 6, 7, 8, 11, 9, 9, 10, 11, 12, 15, 13, 13, 14, 15, 0, 3,
	1, 3, 3, 7, 15, 11,
];

const prepare = async (
	device: GPUDevice,
	multisample: boolean,
	textured: boolean,
) => {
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
			entryPoint: textured ? 'shadeTexture' : 'shade',
			targets: [{format: 'rgba8unorm', blend: {color: blend, alpha: blend}}],
		},
		multisample: {count: multisample ? 4 : 1},
		primitive: {topology: 'triangle-strip', stripIndexFormat: 'uint16'},
	});
	const indices = device.createBuffer({
		size: 60,
		usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
	});
	device.queue.writeBuffer(indices, 0, new Uint16Array([...quadIndices, 0]));
	const params = device.createBuffer({
		size: panelBytes,
		usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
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
		count: quadIndices.length,
		sampler: textured
			? device.createSampler({minFilter: 'linear', magFilter: 'linear'})
			: null,
		copy: multisample ? await prepareBackdrop(device) : null,
	};
};

// A changing camera can require the other pipeline halfway through an export.
// A stalled alternate compilation must leave the first pipeline usable.
const withSetupTimeout = async <T>(
	signal: AbortSignal,
	setup: Promise<T>,
): Promise<T | null> => {
	let onAbort: () => void = () => {};
	const aborted = new Promise<null>((resolve) => {
		onAbort = () => resolve(null);
		if (signal.aborted) onAbort();
		else signal.addEventListener('abort', onAbort, {once: true});
	});
	const timer = setTimeout(onAbort, 2000);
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
	if (panels.length < 2 || !panels.some(({sampleThinStrip}) => sampleThinStrip))
		return false;
	// The four-sample attachment and backdrop require 20 additional bytes
	// per padded pixel. Keep larger exports on the existing per-face path.
	const {width, height} = context.canvas;
	const extraBytes =
		Math.ceil(width / 64) * 64 * Math.ceil(height / 64) * 64 * 20;
	return extraBytes <= 192 * 1024 * 1024;
};

// For disjoint rows, submitting faces that share the clipped strip's
// paint first matches Chrome's multisample coverage at the far corners.
// Preserve depth order whenever coverage can overlap, including the 1px
// antialiasing ramp on each side. Keep the strip in its own draw.
const orderHorizontalPanels = (panels: PanelInput[]) => {
	if (panels.length < 3 || !panels[0].sampleThinStrip) return panels;
	const [strip, ...faces] = panels;
	if (faces.some((face) => face.sampleThinStrip)) return panels;

	const rows = faces
		.map(({matrix, dimensions, color}) => ({
			bounds: transformDOMRect({matrix, rect: dimensions}),
			color,
		}))
		.sort((a, b) => a.bounds.top - b.bounds.top);
	// A wide row can contain shorter rows of the same color.
	let {bottom} = rows[0].bounds;
	for (let i = 1; i < rows.length; i++) {
		const {bounds, color} = rows[i];
		if (color !== rows[i - 1].color && !(bounds.top - bottom > 2)) {
			return null;
		}

		bottom = Math.max(bottom, bounds.bottom);
	}

	return [
		strip,
		...faces.filter((face) => face.color === strip.color),
		...faces.filter((face) => face.color !== strip.color),
	];
};

// A browser may expose WebGPU but reject device creation or fail to
// provide an OffscreenCanvas context. Release any partially acquired device
// before trying the same fallback as a missing adapter.
const openWebGpu = async (signal: AbortSignal) => {
	let device: GPUDevice | null = null;
	try {
		const adapter = await navigator.gpu?.requestAdapter();
		if (!adapter || signal.aborted) return null;
		device = await adapter.requestDevice();
		if (!signal.aborted) {
			const canvas = new OffscreenCanvas(1, 1);
			const gpu = canvas.getContext('webgpu');
			if (gpu) return {device, canvas, gpu};
		}
	} catch {
		// WebGPU initialization failed. WebGL may still be available.
	}

	device?.destroy();
	return null;
};

// The crop and transform live on the panel. A whole photo can stay on the
// device while either changes. Canvas pixels, including video, are live.
const makeProjectedTextures = (device: GPUDevice) => {
	const images = new Map<
		HTMLImageElement,
		{src: string; texture: GPUTexture; clear: () => void}
	>();
	let pixels = 0;
	const acquire = ({
		source,
		x,
		y,
		width,
		height,
	}: NonNullable<ProjectedPanel['texture']>) => {
		const area = width * height;
		const image =
			source instanceof HTMLImageElement &&
			source.complete &&
			source.currentSrc &&
			x === 0 &&
			y === 0 &&
			width === source.naturalWidth &&
			height === source.naturalHeight &&
			fitsImageCache(area, 1)
				? source
				: null;
		if (image) {
			const cached = images.get(image);
			if (
				cached &&
				cached.src === image.currentSrc &&
				cached.texture.width === width &&
				cached.texture.height === height
			) {
				images.delete(image);
				images.set(image, cached);
				return {texture: cached.texture, cached: true};
			}

			cached?.clear();
			for (const entry of images.values()) {
				if (fitsImageCache(pixels + area, images.size + 1)) break;
				entry.clear();
			}
		}

		const size: GPUExtent3D = [width, height];
		const texture = device.createTexture({
			size,
			format: 'rgba8unorm',
			usage:
				GPUTextureUsage.COPY_DST |
				GPUTextureUsage.TEXTURE_BINDING |
				GPUTextureUsage.RENDER_ATTACHMENT,
		});
		try {
			device.queue.copyExternalImageToTexture(
				{source, origin: [x, y]},
				{texture, premultipliedAlpha: true},
				size,
			);
		} catch (err) {
			texture.destroy();
			throw err;
		}

		if (!image) return {texture, cached: false};

		// Reloading the same URL can replace the pixels.
		const clear = () => {
			image.removeEventListener('load', clear);
			image.removeEventListener('error', clear);
			images.delete(image);
			pixels -= area;
			texture.destroy();
		};

		image.addEventListener('load', clear);
		image.addEventListener('error', clear);
		images.set(image, {src: image.currentSrc, texture, clear});
		pixels += area;
		return {texture, cached: true};
	};

	return {
		acquire,
		clear: () => {
			for (const entry of images.values()) entry.clear();
		},
	};
};

const createRenderer = async (signal: AbortSignal) => {
	const webGpu = await openWebGpu(signal);
	if (signal.aborted) {
		webGpu?.device.destroy();
		return null;
	}

	// Keep setup lazy. A multisampled group or thin strip still needs
	// the existing Canvas fallback when no adapter is available.
	let render: ReturnType<typeof makeProjectedGl> | undefined;
	const fallback = (
		ctx: OffscreenCanvasRenderingContext2D,
		panels: PanelInput[],
	) => {
		if (
			signal.aborted ||
			panels.length !== 1 ||
			panels[0].texture ||
			panels[0].sampleThinStrip
		)
			return false;
		if (render === undefined) render = makeProjectedGl(signal, quadIndices);
		return render?.(ctx, panels[0]) ?? false;
	};

	if (!webGpu) return fallback;

	const {device, canvas, gpu} = webGpu;
	const textures = makeProjectedTextures(device);
	const cleanup = () => {
		textures.clear();
		gpu.unconfigure();
		canvas.width = 0;
		canvas.height = 0;
		device.destroy();
	};

	signal.addEventListener('abort', cleanup, {once: true});
	let lost = false;
	device.lost.then(() => {
		lost = true;
		textures.clear();
	});
	// Compile just the pipelines used by this export, including when
	// the first projected layer is a texture.
	const pipelines = new Map<
		string,
		Promise<Awaited<ReturnType<typeof prepare>> | null>
	>();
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
		const input = panels[0].texture;
		const kind = input ? 'texture' : multisampled ? 'multisampled' : 'solid';
		let pending = pipelines.get(kind);
		if (!pending) {
			pending = withSetupTimeout(
				signal,
				prepare(device, multisampled, Boolean(input)).catch(() => null),
			);
			pipelines.set(kind, pending);
		}

		const prepared = await pending;
		if (!prepared) return false;
		const {pipeline, indices, params, group, count, copy} = prepared;
		if (signal.aborted || lost) return fallback(ctx, panels);
		const {width, height} = ctx.canvas;
		// Chromium rounds its compositor backing size up to whole tiles.
		// The viewport scale affects subpixel rounding in the vertex stage.
		const w = Math.ceil(width / 64) * 64;
		const h = Math.ceil(height / 64) * 64;
		if (Math.max(w, h) > device.limits.maxTextureDimension2D) return false;
		if (canvas.width !== w) canvas.width = w;
		if (canvas.height !== h) canvas.height = h;
		const bufferSize = panels.length * panelBytes;
		if (bufferSize > device.limits.maxStorageBufferBindingSize) return false;
		let failed = false;
		let temporary: GPUTexture | undefined;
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
					usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
				});
			}

			// Composite the projected bitmap over the destination once. Replacing
			// a copied backdrop through a partial clip can reduce its alpha.
			if (!input?.clipped) {
				device.queue.copyExternalImageToTexture(
					{source: ctx.canvas},
					{texture: backdrop ?? texture, premultipliedAlpha: true},
					[width, height],
				);
			}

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
						: {
								view: texture.createView(),
								loadOp: input?.clipped ? 'clear' : 'load',
								storeOp: 'store',
							},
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
			if (input && prepared.sampler) {
				const {texture: pixels, cached} = textures.acquire(input);
				if (!cached) temporary = pixels;
				pass.setBindGroup(
					1,
					device.createBindGroup({
						layout: pipeline.getBindGroupLayout(1),
						entries: [
							{binding: 0, resource: pixels.createView()},
							{binding: 1, resource: prepared.sampler},
						],
					}),
				);
			}

			pass.setIndexBuffer(indices, 'uint16');
			// Consecutive floor or ceiling panels share edge coverage when
			// drawn as instances. Keep separate draws for mixed wall axes.
			const horizontal = panels.every(
				({matrix}) => matrix.m14 === 0 && matrix.b === 0 && matrix.m24 !== 0,
			);
			const instances = horizontal ? orderHorizontalPanels(panels) : null;
			const ordered = instances ?? panels;
			const values = new Float32Array(panels.length * panelFloats);
			for (const [
				index,
				{matrix: m, dimensions: bounds, sampleThinStrip, rgb, opacity},
			] of ordered.entries()) {
				values.set(
					[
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
						// Chromium truncates a solid quad's opacity to a byte
						// before applying fractional coverage at the edges.
						Math.floor(opacity * 255) / 255,
					],
					index * panelFloats,
				);
			}

			device.queue.writeBuffer(buffer ?? params, 0, values);
			pass.setBindGroup(
				0,
				buffer
					? device.createBindGroup({
							layout: pipeline.getBindGroupLayout(0),
							entries: [{binding: 0, resource: {buffer}}],
						})
					: group,
			);
			for (let first = 0; first < panels.length; ) {
				let end = first + 1;
				if (instances) {
					while (
						end < panels.length &&
						ordered[end].sampleThinStrip === ordered[first].sampleThinStrip
					)
						end++;
				}

				pass.drawIndexed(count, end - first, 0, 0, first);
				first = end;
			}

			pass.end();
			device.queue.submit([encoder.finish()]);
		} finally {
			temporary?.destroy();
			surface?.destroy();
			backdrop?.destroy();
			buffer?.destroy();
			const errors = await Promise.all([
				device.popErrorScope(),
				device.popErrorScope(),
			]);
			failed = errors.some(Boolean);
			if (failed) textures.clear();
		}

		if (failed || lost || signal.aborted) return fallback(ctx, panels);
		ctx.save();
		try {
			ctx.resetTransform();
			if (!input?.clipped) ctx.globalCompositeOperation = 'copy';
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
				signal?.aborted ||
				controller.signal.aborted ||
				context.globalAlpha !== 1 ||
				context.globalCompositeOperation !== 'source-over'
			)
				return false;
			const multisampled = shouldMultisample(context, panels);
			if (
				panels.length > 1 &&
				(!multisampled || panels.some((panel) => panel.texture))
			)
				return false;
			const inputs: PanelInput[] = [];
			for (const panel of panels) {
				if (panel.color === null) {
					inputs.push({...panel, opacity: 0, rgb: [0, 0, 0]});
					continue;
				}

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
					controller.signal,
					createRenderer(controller.signal),
				);
			}

			try {
				const draw = await pending;
				if (!draw) {
					dispose();
					return false;
				}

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
