import type {InteractivitySchema} from 'remotion';
import {Internals} from 'remotion';
import {parseColorRgba, type ParsedColorRgba} from './color-utils.js';
import {
	EFFECT_COORDINATES_GLSL,
	setEffectCoordinateUniforms,
} from './effect-coordinates.js';
import {LINEAR_GRADIENT_WEBGPU_SHADER} from './linear-gradient-webgpu-shader.js';
import type {LinearGradientParams} from './linear-gradient.js';
import type {UvCoordinate} from './uv-coordinate.js';
import {
	assertEffectParamsObject,
	assertOptionalColor,
} from './validate-effect-param.js';
import {
	applyWebGpuSinglePass,
	cleanupWebGpuSinglePass,
	setupWebGpuSinglePass,
	type WebGpuSinglePassState,
} from './webgpu-single-pass-runtime.js';

const {createEffect, createWebGL2ContextError} = Internals;

type LinearGradientResolved = {
	readonly start: UvCoordinate;
	readonly end: UvCoordinate;
	readonly startColor: string;
	readonly endColor: string;
};

type LinearGradientState = {
	readonly gl: WebGL2RenderingContext;
	readonly program: WebGLProgram;
	readonly vao: WebGLVertexArrayObject;
	readonly vbo: WebGLBuffer;
	readonly uniforms: {
		readonly uContentRect: WebGLUniformLocation | null;
		readonly uEffectTextureSize: WebGLUniformLocation | null;
		readonly uRepeating: WebGLUniformLocation | null;
		readonly uOutputScale: WebGLUniformLocation | null;
		readonly uStart: WebGLUniformLocation | null;
		readonly uEnd: WebGLUniformLocation | null;
		readonly uStartColor: WebGLUniformLocation | null;
		readonly uEndColor: WebGLUniformLocation | null;
	};
	readonly colorCtx: CanvasRenderingContext2D;
	cachedStartColor: string;
	cachedStartColorRgba: ParsedColorRgba;
	cachedEndColor: string;
	cachedEndColorRgba: ParsedColorRgba;
};

const resolve = (
	p: LinearGradientParams,
	defaults: LinearGradientResolved,
): LinearGradientResolved => ({
	start: p.start ?? defaults.start,
	end: p.end ?? defaults.end,
	startColor: p.startColor ?? defaults.startColor,
	endColor: p.endColor ?? defaults.endColor,
});

const assertOptionalUvCoordinate = (value: unknown, name: string): void => {
	if (value === undefined) {
		return;
	}

	if (
		!Array.isArray(value) ||
		value.length !== 2 ||
		!Number.isFinite(value[0]) ||
		!Number.isFinite(value[1])
	) {
		throw new TypeError(`"${name}" must be a [number, number] tuple`);
	}
};

const VERTEX_SHADER = /* glsl */ `#version 300 es
in vec2 aPos;
in vec2 aUv;
out vec2 vUv;

void main() {
	vUv = aUv;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

${EFFECT_COORDINATES_GLSL}
in vec2 vUv;
out vec4 fragColor;

uniform bool uRepeating;
uniform vec2 uOutputScale;
uniform vec2 uStart;
uniform vec2 uEnd;
uniform vec4 uStartColor;
uniform vec4 uEndColor;

float gradientProgress() {
	vec2 gradient;
	vec2 projection;
	vec2 offset;
	if (uRepeating) {
		vec2 pixel = vec2(gl_FragCoord.x, uEffectTextureSize.y - gl_FragCoord.y) - uContentRect.xy;
		vec2 startPixel = uStart * uContentRect.zw;
		gradient = uEnd * uContentRect.zw - startPixel;
		projection = gradient * uOutputScale * uOutputScale;
		offset = pixel - startPixel;
	} else {
		gradient = uEnd - uStart;
		projection = gradient;
		offset = textureUvToElementUv(vec2(vUv.x, 1.0 - vUv.y), uEffectTextureSize) - uStart;
	}

	float gradientLengthSq = dot(gradient, projection);
	if (gradientLengthSq <= 0.0000001) {
		return 0.0;
	}

	float progress = dot(offset, projection) / gradientLengthSq;
	if (uRepeating) {
		// Measure from the nearest stop in texture pixels so division cannot wrap an exact seam to the end color.
		vec2 fromNearestStop = offset - round(progress) * gradient;
		return fract(dot(fromNearestStop, projection) / gradientLengthSq);
	}

	return clamp(progress, 0.0, 1.0);
}

void main() {
	vec4 color = mix(uStartColor, uEndColor, gradientProgress());
	fragColor = vec4(color.rgb * color.a, color.a);
}
`;

const compileShader = (
	gl: WebGL2RenderingContext,
	type: number,
	source: string,
): WebGLShader => {
	const shader = gl.createShader(type);
	if (!shader) {
		throw new Error('Failed to create WebGL shader');
	}

	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(shader);
		gl.deleteShader(shader);
		throw new Error(
			`Linear gradient shader compile failed: ${log ?? '(no log)'}`,
		);
	}

	return shader;
};

const createProgram = (gl: WebGL2RenderingContext): WebGLProgram => {
	const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
	const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
	const program = gl.createProgram();
	if (!program) {
		throw new Error('Failed to create WebGL program');
	}

	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	gl.deleteShader(vs);
	gl.deleteShader(fs);

	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		const log = gl.getProgramInfoLog(program);
		gl.deleteProgram(program);
		throw new Error(
			`Linear gradient program link failed: ${log ?? '(no log)'}`,
		);
	}

	return program;
};

const setupLinearGradient = (
	target: HTMLCanvasElement,
	slug: string,
): LinearGradientState => {
	const gl = target.getContext('webgl2', {
		premultipliedAlpha: true,
		alpha: true,
		preserveDrawingBuffer: true,
	});
	if (!gl) {
		throw createWebGL2ContextError(`${slug.replaceAll('-', ' ')} effect`);
	}

	const program = createProgram(gl);

	const vao = gl.createVertexArray();
	if (!vao) {
		throw new Error('Failed to create WebGL vertex array');
	}

	gl.bindVertexArray(vao);

	const data = new Float32Array([
		-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1,
	]);

	const vbo = gl.createBuffer();
	if (!vbo) {
		throw new Error('Failed to create WebGL buffer');
	}

	gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
	gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

	const aPos = gl.getAttribLocation(program, 'aPos');
	const aUv = gl.getAttribLocation(program, 'aUv');
	gl.enableVertexAttribArray(aPos);
	gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
	gl.enableVertexAttribArray(aUv);
	gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

	gl.bindVertexArray(null);

	const colorCanvas = document.createElement('canvas');
	colorCanvas.width = 1;
	colorCanvas.height = 1;
	const colorCtx = colorCanvas.getContext('2d', {willReadFrequently: true});
	if (!colorCtx) {
		throw new Error('Failed to acquire 2D context for color parsing');
	}

	return {
		gl,
		program,
		vao,
		vbo,
		uniforms: {
			uContentRect: gl.getUniformLocation(program, 'uContentRect'),
			uEffectTextureSize: gl.getUniformLocation(program, 'uEffectTextureSize'),
			uRepeating: gl.getUniformLocation(program, 'uRepeating'),
			uOutputScale: gl.getUniformLocation(program, 'uOutputScale'),
			uStart: gl.getUniformLocation(program, 'uStart'),
			uEnd: gl.getUniformLocation(program, 'uEnd'),
			uStartColor: gl.getUniformLocation(program, 'uStartColor'),
			uEndColor: gl.getUniformLocation(program, 'uEndColor'),
		},
		colorCtx,
		cachedStartColor: '',
		cachedStartColorRgba: [0, 0, 0, 255],
		cachedEndColor: '',
		cachedEndColorRgba: [255, 255, 255, 255],
	};
};

const normalizedRgba = (
	color: ParsedColorRgba,
): readonly [number, number, number, number] => {
	return [color[0] / 255, color[1] / 255, color[2] / 255, color[3] / 255];
};

const getParsedColors = (
	state: Pick<
		LinearGradientState,
		| 'colorCtx'
		| 'cachedStartColor'
		| 'cachedStartColorRgba'
		| 'cachedEndColor'
		| 'cachedEndColorRgba'
	>,
	resolved: LinearGradientResolved,
): {
	start: ParsedColorRgba;
	end: ParsedColorRgba;
} => {
	if (state.cachedStartColor !== resolved.startColor) {
		state.cachedStartColor = resolved.startColor;
		state.cachedStartColorRgba = parseColorRgba(
			state.colorCtx,
			resolved.startColor,
		);
	}

	if (state.cachedEndColor !== resolved.endColor) {
		state.cachedEndColor = resolved.endColor;
		state.cachedEndColorRgba = parseColorRgba(
			state.colorCtx,
			resolved.endColor,
		);
	}

	return {
		start: state.cachedStartColorRgba,
		end: state.cachedEndColorRgba,
	};
};

export const createLinearGradient = <P extends LinearGradientParams>({
	type,
	name,
	slug,
	repeating,
	defaults,
}: {
	type: string;
	name: string;
	slug: string;
	repeating: boolean;
	defaults: LinearGradientResolved;
}) =>
	createEffect<P>({
		type,
		label: `${name}()`,
		documentationLink: `https://www.remotion.dev/effects/${slug}`,
		calculateKey: (params) => {
			const r = resolve(params, defaults);
			return `${slug}-${r.start.join(':')}-${r.end.join(':')}-${r.startColor}-${r.endColor}`;
		},
		implementations: {
			webgl2: Internals.createEffectImplementation<
				LinearGradientParams,
				LinearGradientState
			>({
				setup: (target) => setupLinearGradient(target, slug),
				apply: ({
					width,
					height,
					outputWidth,
					outputHeight,
					contentRect,
					params,
					state,
				}) => {
					const r = resolve(params, defaults);
					const {start, end} = getParsedColors(state, r);
					const [sr, sg, sb, sa] = normalizedRgba(start);
					const [er, eg, eb, ea] = normalizedRgba(end);
					const {gl, program, uniforms, vao} = state;

					gl.viewport(0, 0, width, height);
					gl.bindFramebuffer(gl.FRAMEBUFFER, null);
					gl.clearColor(0, 0, 0, 0);
					gl.clear(gl.COLOR_BUFFER_BIT);
					gl.useProgram(program);
					setEffectCoordinateUniforms(
						gl,
						uniforms.uContentRect,
						uniforms.uEffectTextureSize,
						contentRect,
						width,
						height,
					);

					gl.uniform1i(uniforms.uRepeating, Number(repeating));
					gl.uniform2f(
						uniforms.uOutputScale,
						outputWidth / width,
						outputHeight / height,
					);
					if (uniforms.uStart)
						gl.uniform2f(uniforms.uStart, r.start[0], r.start[1]);
					if (uniforms.uEnd) gl.uniform2f(uniforms.uEnd, r.end[0], r.end[1]);
					if (uniforms.uStartColor) {
						gl.uniform4f(uniforms.uStartColor, sr, sg, sb, sa);
					}

					if (uniforms.uEndColor) {
						gl.uniform4f(uniforms.uEndColor, er, eg, eb, ea);
					}

					gl.bindVertexArray(vao);
					gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
					gl.bindVertexArray(null);
					gl.useProgram(null);
				},
				cleanup: ({gl, program, vao, vbo}) => {
					gl.deleteBuffer(vbo);
					gl.deleteProgram(program);
					gl.deleteVertexArray(vao);
				},
			}),
			webgpu: Internals.createEffectImplementation<
				LinearGradientParams,
				WebGpuSinglePassState &
					Pick<
						LinearGradientState,
						| 'colorCtx'
						| 'cachedStartColor'
						| 'cachedStartColorRgba'
						| 'cachedEndColor'
						| 'cachedEndColorRgba'
					>
			>({
				setup: (target) => {
					const colorCanvas = document.createElement('canvas');
					colorCanvas.width = 1;
					colorCanvas.height = 1;
					const colorCtx = colorCanvas.getContext('2d', {
						willReadFrequently: true,
					});
					if (!colorCtx) {
						throw new Error('Failed to acquire 2D context for color parsing');
					}

					return {
						...setupWebGpuSinglePass(target, slug),
						colorCtx,
						cachedStartColor: '',
						cachedStartColorRgba: [0, 0, 0, 255] as ParsedColorRgba,
						cachedEndColor: '',
						cachedEndColorRgba: [255, 255, 255, 255] as ParsedColorRgba,
					};
				},
				apply: ({
					source,
					width,
					height,
					outputWidth,
					outputHeight,
					params,
					state,
					gpuDevice,
				}) => {
					if (!gpuDevice) {
						throw new Error(
							`A WebGPU device is required for the ${slug} effect`,
						);
					}

					const r = resolve(params, defaults);
					const {start, end} = getParsedColors(state, r);
					applyWebGpuSinglePass({
						state,
						source,
						width,
						height,
						device: gpuDevice as GPUDevice,
						shader: LINEAR_GRADIENT_WEBGPU_SHADER,
						uniformData: new Float32Array([
							...r.start,
							...r.end,
							...normalizedRgba(start),
							...normalizedRgba(end),
							Number(repeating),
							0,
							outputWidth / width,
							outputHeight / height,
						]),
					});
				},
				cleanup: cleanupWebGpuSinglePass,
			}),
		},
		schema: {
			start: {
				type: 'uv-coordinate',
				min: -1,
				max: 2,
				step: 0.01,
				default: defaults.start,
				description: 'Start',
				visual: {
					type: 'line',
					to: 'end',
				},
			},
			end: {
				type: 'uv-coordinate',
				min: -1,
				max: 2,
				step: 0.01,
				default: defaults.end,
				description: 'End',
			},
			startColor: {
				type: 'color',
				default: defaults.startColor,
				description: 'Start color',
			},
			endColor: {
				type: 'color',
				default: defaults.endColor,
				description: 'End color',
			},
		} as const satisfies InteractivitySchema,
		validateParams: (params) => {
			assertEffectParamsObject(
				params,
				repeating ? 'Repeating linear gradient' : 'Linear gradient',
			);
			assertOptionalUvCoordinate(params.start, 'start');
			assertOptionalUvCoordinate(params.end, 'end');
			assertOptionalColor(params.startColor, 'startColor');
			assertOptionalColor(params.endColor, 'endColor');
		},
	});
