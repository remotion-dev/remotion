// Chromium 158's legacy analytic clip uses a normalized radial distance.
// Chromium 159 uses the screen-space gradient of the implicit circle.
// Both shaders can differ from JS by one ULP near a channel boundary.
export const maxBackdropRadius = 128;
export const usesRadialClip = () =>
	Number(/Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent)?.[1]) < 159;
let gradients: Promise<Float32Array | null> | undefined;

const readGradients = async (signal: AbortSignal) => {
	const radial = usesRadialClip();
	// For any pixel center only the nearest integer radius can partially
	// cover it. This bounds the legacy table to 64 KiB across all radii.
	// The newer shader needs only one reciprocal per possible dx + dy.
	const count = radial ? maxBackdropRadius ** 2 : 2 * maxBackdropRadius;
	const byteSize = count * Float32Array.BYTES_PER_ELEMENT;
	const adapter = await navigator.gpu?.requestAdapter();
	if (!adapter || signal.aborted) return null;
	const device = await adapter.requestDevice();
	const destroy = () => device.destroy();
	signal.addEventListener('abort', destroy, {once: true});
	try {
		if (signal.aborted) return null;
		const output = device.createBuffer({
			size: byteSize,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
		});
		const result = device.createBuffer({
			size: byteSize,
			usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
		});
		const module = device.createShaderModule({
			code: `
    @group(0) @binding(0) var<storage, read_write> values: array<f32>;
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3<u32>) {
      ${
				radial
					? `
      let size = ${maxBackdropRadius}u;
      let d = vec2f(f32(id.x % size), f32(id.x / size)) + vec2f(0.5);
      let r = round(length(d)) + 0.5;
      values[id.x] = r * (1.0 - length(d * (1.0 / r)));`
					: 'values[id.x] = 0.5 / f32(id.x + 1u);'
			}
    }`,
		});
		const pipeline = await device.createComputePipelineAsync({
			layout: 'auto',
			compute: {module, entryPoint: 'main'},
		});
		const cmd = device.createCommandEncoder();
		const pass = cmd.beginComputePass();
		pass.setPipeline(pipeline);
		pass.setBindGroup(
			0,
			device.createBindGroup({
				layout: pipeline.getBindGroupLayout(0),
				entries: [{binding: 0, resource: {buffer: output}}],
			}),
		);
		pass.dispatchWorkgroups(count / 64);
		pass.end();
		cmd.copyBufferToBuffer(output, 0, result, 0, byteSize);
		device.queue.submit([cmd.finish()]);
		await result.mapAsync(GPUMapMode.READ);
		const values = new Float32Array(result.getMappedRange()).slice();
		result.unmap();
		// Validation errors and device loss may return a zeroed buffer.
		if (radial) {
			return values.every((value, i) => {
				const dx = (i % maxBackdropRadius) + 0.5;
				const dy = Math.floor(i / maxBackdropRadius) + 0.5;
				const distance = Math.sqrt(dx * dx + dy * dy);
				return (
					Math.abs(value - (Math.round(distance) + 0.5 - distance)) < 0.0001
				);
			})
				? values
				: null;
		}

		return values.every((value, i) => Math.abs(value * (2 * i + 2) - 1) < 1e-6)
			? values
			: null;
	} finally {
		signal.removeEventListener('abort', destroy);
		device.destroy();
	}
};

export const getBackdropGradients = () => {
	// This precision probe is optional. Keep the same JS fallback for the
	// entire render if WebGPU is unavailable or the adapter stalls.
	if (!gradients) {
		const controller = new AbortController();
		gradients = new Promise<Float32Array | null>((resolve) => {
			const timer = setTimeout(() => {
				controller.abort();
				resolve(null);
			}, 2000);
			readGradients(controller.signal)
				.catch(() => null)
				.then((values) => {
					clearTimeout(timer);
					resolve(values);
				});
		});
	}

	return gradients;
};
