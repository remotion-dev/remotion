// A circular corner's gradient at a pixel center is twice the sum of
// two half-integers. Cache the possible reciprocals for all four corners.
// GPU division can differ from JS followed by Math.fround by one ULP.
export const maxBackdropRadius = 128;
const count = 2 * maxBackdropRadius;
const byteSize = count * Float32Array.BYTES_PER_ELEMENT;
let gradients: Promise<Float32Array | null> | undefined;

const readGradients = async (signal: AbortSignal) => {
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
    @group(0) @binding(0) var<storage, read_write> inverse: array<f32>;
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3<u32>) {
      inverse[id.x] = 0.5 / f32(id.x + 1u);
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
