import type {LogLevel} from 'remotion';
import {globalMediaCache} from '../caches';
import type {PcmS16AudioData} from '../convert-audiodata/convert-audiodata';
import {extractFrameAndAudio} from '../extract-frame-and-audio';
import type {MediaRequestInit} from '../request-init';

export type MessageFromMainTab =
	| {
			type: 'response-success';
			id: string;
			frame: ImageBitmap | null;
			audio: PcmS16AudioData | null;
			durationInSeconds: number | null;
	  }
	| {
			type: 'response-error';
			id: string;
			errorStack: string;
	  }
	| {
			type: 'response-cannot-decode';
			error: Error;
			id: string;
			durationInSeconds: number | null;
	  }
	| {
			type: 'response-cannot-decode-prores';
			id: string;
			durationInSeconds: number | null;
	  }
	| {
			type: 'response-cannot-decode-alpha';
			id: string;
			durationInSeconds: number | null;
	  }
	| {
			type: 'response-network-error';
			id: string;
			error: {name: string; message: string; stack: string | null} | null;
	  }
	| {
			type: 'response-unknown-container-format';
			id: string;
			error: {name: string; message: string; stack: string | null} | null;
	  }
	| {
			type: 'main-tab-ready';
			mainTabId: string;
	  };

export type ExtractFrameRequest = {
	type: 'request';
	sampleRate: number;
	src: string;
	timeInSeconds: number;
	durationInSeconds: number;
	playbackRate: number;
	id: string;
	logLevel: LogLevel;
	includeAudio: boolean;
	includeVideo: boolean;
	loop: boolean;
	audioStreamIndex: number | null;
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	fps: number;
	maxCacheSize: number;
	credentials: RequestCredentials | undefined;
	requestInit?: MediaRequestInit;
};

// Send to other channels a message to let them know that the
// tab was loaded and is ready to receive requests.
// Keep announcing readiness so newly opened tabs can also send requests.
const emitReadiness = (channel: BroadcastChannel) => {
	const message: MessageFromMainTab = {
		type: 'main-tab-ready',
		mainTabId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
	};
	channel.postMessage(message);

	setInterval(() => {
		channel.postMessage(message);
	}, 300);
};

export const addBroadcastChannelListener = () => {
	if (typeof window === 'undefined' || !window.remotion_broadcastChannel) {
		return;
	}

	if (window.remotion_renderMediaSources) {
		window.remotion_renderMediaSources.cache = {
			flushMountedSources: globalMediaCache.flushMountedSources,
			takeMountedSources: globalMediaCache.takeMountedSources,
			setSourceMountedByRenderTabs:
				globalMediaCache.setSourceMountedByRenderTabs,
		};
	}

	if (!window.remotion_isMainTab) {
		return;
	}

	window.remotion_broadcastChannel.addEventListener(
		'message',
		async (event) => {
			const data = event.data as ExtractFrameRequest;
			if (data.type === 'request') {
				try {
					const result = await extractFrameAndAudio({
						sampleRate: data.sampleRate,
						src: data.src,
						timeInSeconds: data.timeInSeconds,
						logLevel: data.logLevel,
						durationInSeconds: data.durationInSeconds,
						playbackRate: data.playbackRate,
						includeAudio: data.includeAudio,
						includeVideo: data.includeVideo,
						loop: data.loop,
						audioStreamIndex: data.audioStreamIndex,
						trimAfter: data.trimAfter,
						trimBefore: data.trimBefore,
						fps: data.fps,
						maxCacheSize: data.maxCacheSize,
						credentials: data.credentials,
						requestInit: data.requestInit,
						mediaCache: globalMediaCache,
					});

					if (result.type === 'cannot-decode') {
						// This transport is used by the server's Chromium rendering tabs,
						// whose structured clone preserves Error causes, including DOMExceptions.
						// Firefox/Safari client-side rendering bypasses this channel entirely.
						const cannotDecodeResponse: MessageFromMainTab = {
							type: 'response-cannot-decode',
							error: result.error,
							id: data.id,
							durationInSeconds: result.durationInSeconds,
						};

						window.remotion_broadcastChannel!.postMessage(cannotDecodeResponse);
						return;
					}

					if (result.type === 'cannot-decode-prores') {
						const cannotDecodeProresResponse: MessageFromMainTab = {
							type: 'response-cannot-decode-prores',
							id: data.id,
							durationInSeconds: result.durationInSeconds,
						};

						window.remotion_broadcastChannel!.postMessage(
							cannotDecodeProresResponse,
						);
						return;
					}

					if (result.type === 'cannot-decode-alpha') {
						const cannotDecodeAlphaResponse: MessageFromMainTab = {
							type: 'response-cannot-decode-alpha',
							id: data.id,
							durationInSeconds: result.durationInSeconds,
						};

						window.remotion_broadcastChannel!.postMessage(
							cannotDecodeAlphaResponse,
						);
						return;
					}

					if (
						result.type === 'network-error' ||
						result.type === 'unknown-container-format'
					) {
						const mediaErrorResponse: MessageFromMainTab = {
							type:
								result.type === 'network-error'
									? 'response-network-error'
									: 'response-unknown-container-format',
							id: data.id,
							error: result.error
								? {
										name: result.error.name,
										message: result.error.message,
										stack: result.error.stack ?? null,
									}
								: null,
						};

						window.remotion_broadcastChannel!.postMessage(mediaErrorResponse);
						return;
					}

					const {frame, audio, durationInSeconds} = result;

					const imageBitmap = frame ? await createImageBitmap(frame) : null;
					if (frame) {
						frame.close();
					}

					const response: MessageFromMainTab = {
						type: 'response-success',
						id: data.id,
						frame: imageBitmap,
						audio,
						durationInSeconds: durationInSeconds ?? null,
					};

					try {
						window.remotion_broadcastChannel!.postMessage(response);
					} finally {
						// BroadcastChannel clones ImageBitmaps instead of transferring them.
						// Release the sender-side GPU resource after synchronous serialization.
						imageBitmap?.close();
					}
				} catch (error) {
					const response: MessageFromMainTab = {
						type: 'response-error',
						id: data.id,
						errorStack: (error as Error).stack ?? 'No stack trace',
					};

					window.remotion_broadcastChannel!.postMessage(response);
				}
			} else if (data.type === 'main-tab-ready') {
				// can happen: https://discord.com/channels/809501355504959528/990308056627806238/1471899489978679387
			} else {
				throw new Error('Invalid message: ' + JSON.stringify(data));
			}
		},
	);

	emitReadiness(window.remotion_broadcastChannel!);
};

let mainTabIsReadyProm = null as Promise<void> | null;
let mainTabId: string | null = null;

export const waitForMainTabToBeReady = async (channel: BroadcastChannel) => {
	if (!mainTabIsReadyProm) {
		mainTabIsReadyProm = new Promise<void>((resolve) => {
			const onMessage = (event: MessageEvent) => {
				const data = event.data as MessageFromMainTab;
				if (data.type === 'main-tab-ready') {
					mainTabId = data.mainTabId;
					resolve();
				}
			};

			// Track replacements for requests started after the first main tab loaded.
			channel.addEventListener('message', onMessage);
		});
	}

	await mainTabIsReadyProm;
	return mainTabId!;
};
