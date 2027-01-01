import type * as NodeCrypto from 'node:crypto';
import type * as NodeFsPromises from 'node:fs/promises';
import type * as NodePath from 'node:path';
import {importNodeModule} from './import-node-module';
import {
	getHostedVideoMattingModelId,
	getVideoMattingModelInfo,
	getVideoMattingModelOptions,
	type VideoMattingModel,
} from './models';

export type VideoMattingModelDownloadProgress = {
	file: string | null;
	progress: number;
	loadedBytes: number;
	totalBytes: number;
};

export type DownloadVideoMattingModelOptions = {
	model: VideoMattingModel;
	signal?: AbortSignal;
	onProgress?: (progress: VideoMattingModelDownloadProgress) => void;
};

export type DownloadVideoMattingModelResult = {
	alreadyDownloaded: boolean;
};

export const downloadVideoMattingModel = ({
	model,
	signal,
	onProgress,
}: DownloadVideoMattingModelOptions): Promise<DownloadVideoMattingModelResult> => {
	const modelInfo = getVideoMattingModelInfo(model);
	const totalBytes = modelInfo.webGpuDownloadSize;
	const hostedModelId = getHostedVideoMattingModelId(model);
	if (signal?.aborted) {
		return Promise.reject(signal.reason);
	}

	const transformers = import('@huggingface/transformers');
	const download = transformers.then(async ({env, ModelRegistry}) => {
		signal?.throwIfAborted();
		const cache = env.useCustomCache
			? env.customCache
			: env.useBrowserCache && typeof caches !== 'undefined'
				? await caches.open(env.cacheKey)
				: null;
		const useFileCache = cache === null && env.useFSCache;
		if (cache === null && !useFileCache) {
			throw new Error(
				'A Transformers.js model cache is required to download a video matting model.',
			);
		}

		const registryOptions = getVideoMattingModelOptions(modelInfo);
		const cacheStatus = await ModelRegistry.is_pipeline_cached_files(
			'background-removal',
			hostedModelId,
			registryOptions,
		);
		signal?.throwIfAborted();
		if (cacheStatus.allCached) {
			onProgress?.({
				file: null,
				progress: 1,
				loadedBytes: totalBytes,
				totalBytes,
			});
			signal?.throwIfAborted();
			return {alreadyDownloaded: true};
		}

		let loadedBytes = 0;
		const emitProgress = (file: string | null) => {
			onProgress?.({
				file,
				progress: Math.min(loadedBytes / totalBytes, 0.99),
				loadedBytes,
				totalBytes,
			});
		};

		emitProgress(null);

		const {remoteHost, remotePathTemplate} = registryOptions.env;
		const modelUrl = `${remoteHost}${remotePathTemplate.replace('{model}', hostedModelId)}`;
		for (const {file, cached} of cacheStatus.files) {
			signal?.throwIfAborted();
			if (cached) {
				continue;
			}

			const url = `${modelUrl}${file}`;
			// Transformers.js keys browser caches by URL and its FileCache by model/file.
			const cacheKey = cache === null ? `${hostedModelId}/${file}` : url;
			const response = await env.fetch(url, {signal});
			if (!response.ok || response.body === null) {
				throw new Error(`Could not download ${url}: HTTP ${response.status}.`);
			}

			const reader = response.body.getReader();
			const onAbort = () => {
				reader.cancel(signal?.reason).catch(() => undefined);
			};

			signal?.addEventListener('abort', onAbort, {once: true});
			try {
				signal?.throwIfAborted();
				if (cache !== null) {
					const stream = new ReadableStream<Uint8Array>({
						async pull(controller) {
							try {
								const {done, value} = await reader.read();
								signal?.throwIfAborted();
								if (done) {
									controller.close();
									return;
								}

								loadedBytes += value.byteLength;
								emitProgress(file);
								signal?.throwIfAborted();
								controller.enqueue(value);
							} catch (error) {
								controller.error(error);
							}
						},
						cancel: () => reader.cancel(),
					});
					await cache.put(
						cacheKey,
						new Response(stream, {headers: response.headers}),
					);
				} else {
					// Match Transformers.js FileCache's model/file layout without loading ONNX.
					const [{mkdir, open, rename, unlink}, {join, dirname}, {randomUUID}] =
						await Promise.all([
							importNodeModule<typeof NodeFsPromises>('node:fs/promises'),
							importNodeModule<typeof NodePath>('node:path'),
							importNodeModule<typeof NodeCrypto>('node:crypto'),
						]);
					if (env.cacheDir === null) {
						throw new Error('Transformers.js env.cacheDir must be set.');
					}

					const destination = join(env.cacheDir, cacheKey);
					const temporary = `${destination}.tmp.${randomUUID()}`;
					await mkdir(dirname(destination), {recursive: true});
					const handle = await open(temporary, 'wx');
					try {
						while (true) {
							const {done, value} = await reader.read();
							signal?.throwIfAborted();
							if (done) {
								break;
							}

							await handle.writeFile(value);
							loadedBytes += value.byteLength;
							emitProgress(file);
						}

						await handle.close();
						signal?.throwIfAborted();
						await rename(temporary, destination);
					} catch (error) {
						await Promise.allSettled([handle.close(), reader.cancel(error)]);
						await unlink(temporary).catch(() => undefined);
						throw error;
					}
				}
			} finally {
				signal?.removeEventListener('abort', onAbort);
				await reader.cancel().catch(() => undefined);
				reader.releaseLock();
			}
		}

		signal?.throwIfAborted();
		if (
			!(await ModelRegistry.is_pipeline_cached(
				'background-removal',
				hostedModelId,
				registryOptions,
			))
		) {
			throw new Error(
				`The video matting model "${model}" was not fully cached.`,
			);
		}

		signal?.throwIfAborted();
		onProgress?.({
			file: null,
			progress: 1,
			loadedBytes: totalBytes,
			totalBytes,
		});
		signal?.throwIfAborted();
		return {alreadyDownloaded: false};
	});

	return download.catch((error) => {
		signal?.throwIfAborted();
		throw error;
	});
};
