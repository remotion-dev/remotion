import type {InteractivitySchema} from 'remotion';
import {Internals} from 'remotion';
import {
	applyWebGpuSinglePass,
	cleanupWebGpuSinglePass,
	setupWebGpuSinglePass,
	type WebGpuSinglePassState,
} from '../webgpu-single-pass-runtime.js';
import {applyLut, cleanupLut, setupLut, type LutState} from './lut-runtime.js';
import {parseCubeLut, type ParsedCubeLut} from './parse-cube-lut.js';
import {LUT_WEBGPU_SHADER} from './webgpu-shader.js';

const {createEffect} = Internals;

const DEFAULT_LUT_CONTENT = `TITLE "Identity"
LUT_3D_SIZE 2

0 0 0
1 0 0
0 1 0
1 1 0
0 0 1
1 0 1
0 1 1
1 1 1`;

export const lutSchema = {
	content: {
		type: 'string',
		default: DEFAULT_LUT_CONTENT,
		description: 'Cube LUT content',
		keyframable: false,
	},
	src: {
		type: 'string',
		default: '',
		description: 'Cube LUT URL',
		keyframable: false,
	},
} as const satisfies InteractivitySchema;

export type LutParams =
	| {
			/** The inline contents of a 3D `.cube` LUT file. */
			readonly content: string;
			readonly src?: undefined;
	  }
	| {
			/** The URL of a 3D `.cube` LUT file. */
			readonly src: string;
			readonly content?: undefined;
	  };

type CachedLut = {
	readonly parsed: ParsedCubeLut;
	readonly effectKey: string;
};

const MAX_CACHED_LUTS = 4;
const parsedLuts = new Map<string, CachedLut>();

const getCachedLut = (content: string): CachedLut => {
	const cached = parsedLuts.get(content);
	if (cached) {
		parsedLuts.delete(content);
		parsedLuts.set(content, cached);
		return cached;
	}

	let firstHash = 2166136261;
	let secondHash = 5381;

	for (let i = 0; i < content.length; i++) {
		const character = content.charCodeAt(i);
		firstHash ^= character;
		firstHash = Math.imul(firstHash, 16777619);
		secondHash = Math.imul(secondHash, 33) ^ character;
	}

	const created = {
		parsed: parseCubeLut(content),
		effectKey: `lut-${content.length}-${firstHash >>> 0}-${secondHash >>> 0}`,
	};
	parsedLuts.set(content, created);

	if (parsedLuts.size > MAX_CACHED_LUTS) {
		const oldestContent = parsedLuts.keys().next().value;
		if (oldestContent !== undefined) {
			parsedLuts.delete(oldestContent);
		}
	}

	return created;
};

type LoadedLut =
	| {readonly status: 'loading'; readonly promise: Promise<void>}
	| {readonly status: 'loaded'; readonly lut: CachedLut}
	| {readonly status: 'failed'; readonly error: Error};

const loadedLuts = new Map<string, LoadedLut>();

const loadLut = (src: string): LoadedLut => {
	const existing = loadedLuts.get(src);
	if (existing) {
		return existing;
	}

	const loading: LoadedLut = {
		status: 'loading',
		promise: fetch(src)
			.then((response) => {
				if (!response.ok) {
					throw new Error(`HTTP status ${response.status}`);
				}

				return response.text();
			})
			.then(
				(content) => {
					loadedLuts.set(src, {
						status: 'loaded',
						lut: {parsed: parseCubeLut(content), effectKey: `lut-src-${src}`},
					});
				},
				(error: unknown) => {
					loadedLuts.set(src, {
						status: 'failed',
						error: new Error(
							`Could not load the LUT from ${src}: ${(error as Error).message}`,
							{cause: error},
						),
					});
				},
			),
	};
	loadedLuts.set(src, loading);
	return loading;
};

const getLut = (params: LutParams): CachedLut => {
	if (!params.src) {
		return getCachedLut(params.content as string);
	}

	const loaded = loadLut(params.src);
	if (loaded.status === 'failed') {
		throw loaded.error;
	}

	if (loaded.status === 'loading') {
		throw new Error(`The LUT from ${params.src} has not been loaded yet`);
	}

	return loaded.lut;
};

const validateLutParams = (params: LutParams): void => {
	if (params === null || typeof params !== 'object') {
		throw new TypeError(
			`LUT effect requires a parameters object, but got ${JSON.stringify(params)}`,
		);
	}

	if (params.src !== undefined) {
		if (params.content !== undefined) {
			throw new TypeError(
				'Pass either "content" or "src" to the LUT effect, but not both',
			);
		}

		if (typeof params.src !== 'string' || params.src.trim().length === 0) {
			throw new TypeError(
				`"src" must be a non-empty string, but got ${JSON.stringify(params.src)}`,
			);
		}

		return;
	}

	if (
		typeof params.content !== 'string' ||
		params.content.trim().length === 0
	) {
		throw new TypeError(
			`"content" must be a non-empty string, but got ${JSON.stringify(params.content)}`,
		);
	}

	getCachedLut(params.content);
};

export const lut = createEffect<LutParams>({
	type: 'remotion/lut',
	label: 'lut()',
	documentationLink: 'https://www.remotion.dev/effects/lut',
	calculateKey: (params) =>
		params.src
			? `lut-src-${params.src}`
			: getCachedLut(params.content as string).effectKey,
	prepare: (params) => {
		if (!params.src) {
			return null;
		}

		const loaded = loadLut(params.src);
		return loaded.status === 'loading' ? loaded.promise : null;
	},
	implementations: {
		webgpu: Internals.createEffectImplementation<
			LutParams,
			WebGpuSinglePassState & {
				cached: {
					effectKey: string;
					data: Float32Array<ArrayBuffer>;
					width: number;
					height: number;
				} | null;
			}
		>({
			setup: (target) => ({
				...setupWebGpuSinglePass(target, 'lut'),
				cached: null,
			}),
			apply: ({source, width, height, params, state, gpuDevice}) => {
				if (!gpuDevice)
					throw new Error('A WebGPU device is required for the LUT effect');
				const device = gpuDevice as GPUDevice;
				const {parsed, effectKey} = getLut(params);
				const textureWidth = Math.min(
					parsed.size * parsed.size,
					device.limits.maxTextureDimension2D,
				);
				const textureHeight = Math.ceil(parsed.size ** 3 / textureWidth);
				if (textureHeight > device.limits.maxTextureDimension2D)
					throw new Error(
						`LUT_3D_SIZE ${parsed.size} exceeds this browser's maximum LUT texture size`,
					);
				if (
					state.cached?.effectKey !== effectKey ||
					state.cached.width !== textureWidth
				) {
					const data = new Float32Array(textureWidth * textureHeight * 4);
					data.set(parsed.data);
					state.cached = {
						effectKey,
						data,
						width: textureWidth,
						height: textureHeight,
					};
				}

				applyWebGpuSinglePass(
					{
						state,
						source,
						width,
						height,
						device,
						shader: LUT_WEBGPU_SHADER,
						uniformData: new Float32Array([
							...parsed.domainMin,
							parsed.size,
							...parsed.domainMax,
							0,
						]),
					},
					{
						sourceFilter: null,
						auxiliaryTexture: {
							data: state.cached.data,
							width: textureWidth,
							height: textureHeight,
							format: 'rgba32float',
						},
					},
				);
			},
			cleanup: cleanupWebGpuSinglePass,
		}),
		webgl2: Internals.createEffectImplementation<LutParams, LutState>({
			setup: setupLut,
			apply: ({source, width, height, params, state, flipSourceY}) => {
				const {parsed, effectKey} = getLut(params);
				applyLut({
					state,
					source,
					width,
					height,
					effectKey,
					parsed,
					flipSourceY,
				});
			},
			cleanup: cleanupLut,
		}),
	},
	schema: lutSchema,
	validateParams: validateLutParams,
});
