import {useEffect, useMemo, useRef, useState} from 'react';
import type {LogLevel} from '../log';
import {Log} from '../log';
import {useRemotionEnvironment} from '../use-remotion-environment';

// The native AudioContext.state can be 'closed' | 'interrupted' | 'running' | 'suspended'.
// resume() and suspend() do not change the state immediately, so we expose two
// additional transition states to reflect that a change is in progress.
export type RemotionAudioContextState =
	| AudioContextState
	| 'running-to-suspended'
	| 'suspended-to-running';

type OwnedAudioContext = {
	audioContext: AudioContext;
	gainNode: GainNode;
	getState: () => RemotionAudioContextState;
	resume: () => Promise<void>;
	suspend: () => Promise<void>;
};

let warned = false;

const warnOnce = (logLevel: LogLevel) => {
	if (warned) {
		return;
	}

	warned = true;

	// Don't pullute logs if in SSR
	if (typeof window !== 'undefined') {
		Log.warn(
			{logLevel, tag: null},
			'AudioContext is not supported in this browser',
		);
	}
};

export const useSingletonAudioContext = ({
	logLevel,
	latencyHint,
	audioEnabled,
	sampleRate,
}: {
	logLevel: LogLevel;
	latencyHint: AudioContextLatencyCategory;
	audioEnabled: boolean;
	sampleRate: number;
}) => {
	const env = useRemotionEnvironment();
	const initialSampleRate = useRef(sampleRate);

	if (sampleRate !== initialSampleRate.current) {
		throw new Error(
			`Changing the AudioContext sample rate dynamically is not supported. The sample rate was initialized with ${initialSampleRate.current} Hz, but ${sampleRate} Hz was passed later.`,
		);
	}

	const options = useMemo(
		() => ({
			logLevel,
			latencyHint,
			sampleRate,
			enabled: audioEnabled && !env.isRendering,
		}),
		[logLevel, latencyHint, sampleRate, audioEnabled, env.isRendering],
	);
	const [context, setContext] = useState<{
		options: typeof options;
		value: OwnedAudioContext;
	} | null>(null);

	useEffect(() => {
		if (!options.enabled) {
			setContext(null);
			return;
		}

		if (typeof AudioContext === 'undefined') {
			warnOnce(options.logLevel);
			setContext(null);
			return;
		}

		const audioContext = new AudioContext({
			latencyHint: options.latencyHint,
			// By default, this can end up being 44100Hz.
			// Playing a 48000Hz file in a 44100Hz context, such as https://remotion.media/video.mp4 in a @remotion/media tag
			// we observe some issues that seem to go away when we set the sample rate to 48000 with Sony LinkBuds Bluetooth headphones.
			sampleRate: options.sampleRate,
		});

		const gainNode = audioContext.createGain();
		gainNode.connect(audioContext.destination);
		Log.trace(
			{logLevel: options.logLevel, tag: 'audio'},
			'Creating new audio context',
		);

		// Safari can reject this with "InvalidStateError: AudioDestinationNode is
		// not initialized" while the output device is still starting. The context
		// is then left in its initial state, which resume() handles later.
		audioContext.suspend().catch((err) => {
			Log.verbose(
				{logLevel: options.logLevel, tag: 'audio'},
				'Initial AudioContext suspend() was rejected',
				err,
			);
		});

		// Tracks the state we are transitioning towards while resume()/suspend()
		// have been called but the native state has not updated yet.
		let transitionTarget: 'running' | 'suspended' | null = null;
		let transitionId = 0;
		let pendingResume: Promise<void> | null = null;

		const getState = (): RemotionAudioContextState => {
			const nativeState = audioContext.state;

			if (transitionTarget === 'running' && nativeState !== 'running') {
				return 'suspended-to-running';
			}

			if (transitionTarget === 'suspended' && nativeState !== 'suspended') {
				return 'running-to-suspended';
			}

			return nativeState;
		};

		const resume = () => {
			const id = ++transitionId;
			transitionTarget = 'running';
			// Keep resume synchronous so it retains the browser's user activation.
			const promise = audioContext.resume();
			pendingResume = promise;

			return promise.finally(() => {
				if (pendingResume === promise) {
					pendingResume = null;
				}

				if (transitionId === id) {
					transitionTarget = null;
				}
			});
		};

		const suspend = () => {
			const id = ++transitionId;
			transitionTarget = 'suspended';
			// Chromium can freeze the audio clock if suspend runs before an
			// in-flight resume settles, while its reported state is still suspended.
			// A newer playback request must cancel this deferred suspension.
			const promise = pendingResume
				? pendingResume
						.catch(() => {})
						.then(() => {
							if (transitionId !== id) {
								return;
							}

							return audioContext.suspend();
						})
				: audioContext.suspend();

			return promise.finally(() => {
				if (transitionId === id) {
					transitionTarget = null;
				}
			});
		};

		setContext({
			options,
			value: {audioContext, gainNode, getState, resume, suspend},
		});

		return () => {
			// Invalidate a suspend waiting on a pending resume before closing.
			transitionId++;
			transitionTarget = null;
			gainNode.disconnect(audioContext.destination);
			audioContext.close().catch((err) => {
				Log.verbose(
					{logLevel: options.logLevel, tag: 'audio'},
					'AudioContext close() was rejected',
					err,
				);
			});
		};
	}, [options]);

	// During replacement, this commit closes the old context before the
	// new one is published. Do not let media attach worklets to the old one.
	return context?.options === options ? context.value : null;
};
