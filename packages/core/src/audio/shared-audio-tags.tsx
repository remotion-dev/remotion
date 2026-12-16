import React, {
	createContext,
	createRef,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
	type AudioHTMLAttributes,
} from 'react';
import {useLogLevel, useMountTime} from '../log-level-context.js';
import {Log} from '../log.js';
import {playAndHandleNotAllowedError} from '../play-and-handle-not-allowed-error.js';
import {useIsomorphicLayoutEffect} from '../use-isomorphic-layout-effect.js';
import {useRemotionEnvironment} from '../use-remotion-environment.js';
import {
	type AudioContextMode,
	validateAudioContextMode,
} from './audio-context-mode.js';
import type {SharedElementSourceNode} from './shared-element-source-node.js';
import {makeSharedElementSourceNode} from './shared-element-source-node.js';
import type {RemotionAudioContextState} from './use-audio-context.js';
import {useSingletonAudioContext} from './use-audio-context.js';
import {
	type AudioContextResumeResult,
	waitUntilActuallyResumed,
} from './wait-until-actually-resumed.js';

/**
 * This functionality of Remotion will keep a certain amount
 * of <audio> tags pre-mounted and by default filled with an empty audio track.
 * If the user interacts, the empty audio will be played.
 * If one of Remotions <Html5Audio /> tags get mounted, the audio will not be rendered at this location, but into one of the prerendered audio tags.
 *
 * This helps with autoplay issues on iOS Safari and soon other browsers,
 * which only allow audio playback upon user interaction.
 *
 * The behavior can be disabled by passing `0` as the number of shared audio tracks.
 */

type AudioTagOptions = {
	aud: AudioHTMLAttributes<HTMLAudioElement>;
	premounting: boolean;
};

const EMPTY_AUDIO =
	'data:audio/mp3;base64,/+MYxAAJcAV8AAgAABn//////+/gQ5BAMA+D4Pg+BAQBAEAwD4Pg+D4EBAEAQDAPg++hYBH///hUFQVBUFREDQNHmf///////+MYxBUGkAGIMAAAAP/29Xt6lUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxDUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';

type AudioPlaybackListener = (playing: boolean) => void;

export type AudioSyncAnchorEvent = 'changed';

export type AudioSyncAnchorListener = (event: AudioSyncAnchorEvent) => void;

export type AudioSyncAnchorEmitter = {
	dispatch: (event: AudioSyncAnchorEvent) => void;
	subscribe: (listener: AudioSyncAnchorListener) => {remove: () => void};
};

type SharedAudioContextValue = {
	audioContextPending: boolean;
	sampleRate: number;
	audioContext: AudioContext | null;
	getAudioContextState: () => RemotionAudioContextState | null;
	getAudioContextPlaybackId: () => number | null;
	gainNode: GainNode | null;
	audioSyncAnchor: {value: number};
	audioSyncAnchorEmitter: AudioSyncAnchorEmitter;
	subscribeToAudioPlayback: (listener: AudioPlaybackListener) => () => void;
	resume: () => Promise<void>;
	resumeAsAutoPlay: () => Promise<void>;
	setPlaybackReady: (ready: boolean) => void;
	setPlaybackEnd: (
		time: number | null,
		getEndOnResume: () => number | null,
	) => void;
	suspend: () => Promise<void>;
	getIsResumingAudioContext: () => Promise<AudioContextResumeResult> | null;
	audioContextMode: AudioContextMode;
};

type SharedAudioTagsContextValue = {
	registerAudio: () => SharedAudioTag;
	unregisterAudio: (tag: SharedAudioTag) => void;
	updateAudio: (tag: SharedAudioTag, options: AudioTagOptions) => void;
	playAllAudios: () => void;
	numberOfAudioTags: number;
};

const compareProps = (
	a: AudioHTMLAttributes<HTMLAudioElement>,
	b: AudioHTMLAttributes<HTMLAudioElement>,
) => {
	const keys = Object.keys(a) as (keyof typeof a)[];
	return (
		keys.length === Object.keys(b).length &&
		keys.every(
			(key) =>
				Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key],
		)
	);
};

const didPropChange = (key: string, newProp: unknown, prevProp: unknown) => {
	// /music.mp3 and http://localhost:3000/music.mp3 are the same
	if (
		key === 'src' &&
		!(prevProp as string).startsWith('data:') &&
		!(newProp as string).startsWith('data:')
	) {
		return (
			new URL(prevProp as string, document.baseURI).toString() !==
			new URL(newProp as string, document.baseURI).toString()
		);
	}

	if (prevProp === newProp) {
		return false;
	}

	return true;
};

type SharedAudioTag = {
	id: number;
	ref: React.RefObject<HTMLAudioElement | null>;
	mediaElementSourceNode: SharedElementSourceNode;
};

export const SharedAudioContext = createContext<SharedAudioContextValue | null>(
	null,
);

export const SharedAudioTagsContext =
	createContext<SharedAudioTagsContextValue | null>(null);

type AudioContextResumeAttempt = {
	abortController: AbortController;
	id: number;
	promise: Promise<AudioContextResumeResult>;
};

export const SharedAudioContextProvider: React.FC<{
	readonly children: React.ReactNode;
	readonly audioLatencyHint: AudioContextLatencyCategory;
	readonly audioEnabled: boolean;
	readonly previewSampleRate: number | null;
	readonly audioContextMode: AudioContextMode;
}> = ({
	children,
	audioLatencyHint,
	audioEnabled,
	previewSampleRate,
	audioContextMode,
}) => {
	const logLevel = useLogLevel();
	const env = useRemotionEnvironment();
	const sampleRate = previewSampleRate ?? 48000;

	const ctxAndGain = useSingletonAudioContext({
		logLevel,
		latencyHint: audioLatencyHint,
		audioEnabled,
		sampleRate,
	});
	const audioContextIsPlayingEventually = useRef<AudioContext | null>(null);
	const playbackRequested = useRef(false);
	validateAudioContextMode(audioContextMode);
	const initialAudioContextMode = useRef(audioContextMode);

	if (initialAudioContextMode.current !== audioContextMode) {
		throw new Error('`audioContextMode` cannot be changed dynamically.');
	}

	const isResuming = useRef<AudioContextResumeAttempt | null>(null);
	const playbackId = useRef(0);
	const nextResumeIsAutoPlayAttempt = useRef(false);

	const audioSyncAnchor = useMemo(() => ({value: 0}), []);

	const audioSyncAnchorListeners = useRef<AudioSyncAnchorListener[]>([]);
	const audioSyncAnchorEmitter: AudioSyncAnchorEmitter = useMemo(() => {
		return {
			dispatch: (event) => {
				audioSyncAnchorListeners.current.forEach((l) => l(event));
			},
			subscribe: (listener) => {
				audioSyncAnchorListeners.current.push(listener);
				return {
					remove: () => {
						audioSyncAnchorListeners.current =
							audioSyncAnchorListeners.current.filter((l) => l !== listener);
					},
				};
			},
		};
	}, []);

	const playbackReady = useRef(false);
	const playbackListeners = useRef(new Set<AudioPlaybackListener>());
	const setPlaybackReady = useCallback((ready: boolean) => {
		if (playbackReady.current === ready) return;
		playbackReady.current = ready;
		if (audioContextIsPlayingEventually.current) {
			playbackListeners.current.forEach((listener) => listener(ready));
		}
	}, []);

	const subscribeToAudioPlayback = useCallback(
		(listener: AudioPlaybackListener) => {
			listener(
				playbackReady.current &&
					audioContextIsPlayingEventually.current === ctxAndGain?.audioContext,
			);
			playbackListeners.current.add(listener);
			return () => {
				playbackListeners.current.delete(listener);
			};
		},
		[ctxAndGain],
	);

	const playbackEnd = useRef<number | null>(null);
	const playbackEndOnResume = useRef<(() => number | null) | null>(null);
	const fadeStartedAt = useRef<number | null>(null);
	const applyPlaybackGain = useCallback(() => {
		if (!ctxAndGain || fadeStartedAt.current === null) {
			return;
		}

		const now = ctxAndGain.audioContext.currentTime;
		const end = playbackEnd.current;
		const fadeEnd = fadeStartedAt.current + 0.03;
		const {gain} = ctxAndGain.gainNode;
		gain.cancelScheduledValues(now);
		if (!playbackRequested.current || (end !== null && end <= now)) {
			gain.setValueAtTime(0, now);
			return;
		}

		gain.setValueAtTime(Math.min(1, (now - fadeStartedAt.current) / 0.03), now);
		if (now < fadeEnd) {
			const rampEnd = end === null ? fadeEnd : Math.min(fadeEnd, end);
			gain.linearRampToValueAtTime(
				(rampEnd - fadeStartedAt.current) / 0.03,
				rampEnd,
			);
		}

		if (end !== null) {
			gain.setValueAtTime(0, end);
		}
	}, [ctxAndGain]);

	const setPlaybackEnd = useCallback(
		(time: number | null, getEndOnResume: () => number | null) => {
			playbackEndOnResume.current = getEndOnResume;
			if (playbackEnd.current === time) {
				return;
			}

			playbackEnd.current = time;
			applyPlaybackGain();
		},
		[applyPlaybackGain],
	);

	const resume = useCallback(() => {
		playbackRequested.current = true;
		if (!ctxAndGain) {
			return Promise.resolve();
		}

		const isAutoPlayAttempt = nextResumeIsAutoPlayAttempt.current;
		nextResumeIsAutoPlayAttempt.current = false;
		if (audioContextIsPlayingEventually.current === ctxAndGain.audioContext) {
			return Promise.resolve();
		}

		audioContextIsPlayingEventually.current = ctxAndGain.audioContext;
		// A seek can briefly gate the worklet while the same native playback
		// continues. Only a fresh resume starts a new playback interval.
		const resumeAttemptId = ++playbackId.current;

		playbackEnd.current = playbackEndOnResume.current?.() ?? null;
		fadeStartedAt.current = ctxAndGain.audioContext.currentTime;
		applyPlaybackGain();

		// resume() must run in the user gesture. A keep-alive context may
		// already be running with the anchor from before the pause.
		if (playbackReady.current) {
			playbackListeners.current.forEach((listener) => listener(true));
		}

		if (
			audioContextMode === 'keep-alive' &&
			ctxAndGain.audioContext.state === 'running'
		) {
			// The context was never suspended, so there is nothing to wait for:
			// the resume-wait machinery, its timeout and the mute-on-failure
			// path are not entered.
			return Promise.resolve();
		}

		const resumePromise = ctxAndGain.resume();
		const abortController = new AbortController();

		const waitPromise = new Promise<AudioContextResumeResult>((resolve) => {
			waitUntilActuallyResumed(
				ctxAndGain.audioContext,
				logLevel,
				abortController.signal,
				isAutoPlayAttempt,
			).then(resolve);
			resumePromise.catch((err) => {
				// Closing a replaced context can reject its cancelled resume.
				if (abortController.signal.aborted) return;

				Log.warn(
					{logLevel, tag: 'audio'},
					'AudioContext resume rejected, muting playback and continuing without audio',
					err,
				);
				abortController.abort();
				resolve('failed');
			});
		}).finally(() => {
			if (isResuming.current?.id === resumeAttemptId) {
				isResuming.current = null;
			}
		});
		isResuming.current = {
			abortController,
			id: resumeAttemptId,
			promise: waitPromise,
		};

		return resumePromise.catch(() => {
			// Already logged above; swallow to avoid unhandled rejection
			// since callers (e.g. use-playback.ts) do not await this.
		});
	}, [ctxAndGain, audioContextMode, logLevel, applyPlaybackGain]);

	const resumeAsAutoPlay = useCallback(() => {
		nextResumeIsAutoPlayAttempt.current = true;
		return resume();
	}, [resume]);

	const getIsResumingAudioContext = useCallback(() => {
		return isResuming.current?.promise ?? null;
	}, []);

	const suspend = useCallback(() => {
		playbackRequested.current = false;
		nextResumeIsAutoPlayAttempt.current = false;
		isResuming.current?.abortController.abort();

		if (!ctxAndGain) {
			return Promise.resolve();
		}

		if (audioContextIsPlayingEventually.current !== ctxAndGain.audioContext) {
			return Promise.resolve();
		}

		audioContextIsPlayingEventually.current = null;
		if (playbackReady.current) {
			playbackListeners.current.forEach((listener) => listener(false));
		}

		if (audioContextMode === 'keep-alive') {
			// Silence through the gain instead of suspending, so the context
			// clock keeps running and the next resume() is instant.
			ctxAndGain.gainNode.gain.cancelScheduledValues(
				ctxAndGain.audioContext.currentTime,
			);
			ctxAndGain.gainNode.gain.setValueAtTime(
				0,
				ctxAndGain.audioContext.currentTime,
			);
			return Promise.resolve();
		}

		return ctxAndGain.suspend().catch((err) => {
			// Swallow to avoid an unhandled rejection, since callers
			// (e.g. use-playback.ts, use-player-methods.ts) do not await this.
			Log.verbose(
				{logLevel, tag: 'audio'},
				'AudioContext suspend rejected',
				err,
			);
		});
	}, [ctxAndGain, audioContextMode, logLevel]);

	// In keep-alive mode, start the context as early as
	// possible so the first play never waits on the suspended→running transition. Where
	// no autoplay restriction applies (e.g. Electron with
	// `no-user-gesture-required`), the mount attempt succeeds immediately;
	// in a browser the first user gesture starts it. suspend() never reaches
	// the native context in this mode, so once running it stays running.
	useIsomorphicLayoutEffect(() => {
		if (audioContextMode !== 'keep-alive') {
			return;
		}

		if (!ctxAndGain) {
			return;
		}

		if (typeof window === 'undefined') {
			return;
		}

		const wake = () => {
			if (ctxAndGain.audioContext.state === 'running') {
				return;
			}

			ctxAndGain.resume().catch(() => {
				// A rejection here means autoplay is still blocked; a later
				// gesture will retry.
			});
		};

		wake();
		window.addEventListener('pointerdown', wake, {
			capture: true,
			passive: true,
		});
		window.addEventListener('keydown', wake, {capture: true, passive: true});

		return () => {
			window.removeEventListener('pointerdown', wake, {capture: true});
			window.removeEventListener('keydown', wake, {capture: true});
		};
	}, [ctxAndGain, audioContextMode]);

	const audioContextPending =
		audioEnabled &&
		!env.isRendering &&
		typeof AudioContext !== 'undefined' &&
		ctxAndGain === null;

	const audioContextValue: SharedAudioContextValue = useMemo(() => {
		return {
			sampleRate,
			audioContextPending,
			audioContext: ctxAndGain?.audioContext ?? null,
			getAudioContextState: () => ctxAndGain?.getState() ?? null,
			getAudioContextPlaybackId: () =>
				audioContextIsPlayingEventually.current === ctxAndGain?.audioContext
					? playbackId.current
					: null,
			gainNode: ctxAndGain?.gainNode ?? null,
			audioSyncAnchor,
			audioSyncAnchorEmitter,
			subscribeToAudioPlayback,
			resume,
			resumeAsAutoPlay,
			setPlaybackReady,
			setPlaybackEnd,
			suspend,
			getIsResumingAudioContext,
			audioContextMode,
		};
	}, [
		sampleRate,
		audioContextPending,
		ctxAndGain,
		audioSyncAnchor,
		audioSyncAnchorEmitter,
		subscribeToAudioPlayback,
		resume,
		resumeAsAutoPlay,
		setPlaybackReady,
		setPlaybackEnd,
		suspend,
		getIsResumingAudioContext,
		audioContextMode,
	]);

	useIsomorphicLayoutEffect(() => {
		if (!ctxAndGain) {
			audioContextIsPlayingEventually.current = null;
			return;
		}

		// Autoplay may request playback before the context commits. A replacement
		// context must also resume when the Player is already playing.
		if (playbackRequested.current) {
			resume();
		}

		return () => {
			isResuming.current?.abortController.abort();
		};
	}, [ctxAndGain, resume]);

	return (
		<SharedAudioContext.Provider value={audioContextValue}>
			{children}
		</SharedAudioContext.Provider>
	);
};

export const SharedAudioTagsContextProvider: React.FC<{
	readonly numberOfAudioTags: number;
	readonly children: React.ReactNode;
}> = ({children, numberOfAudioTags}) => {
	const registrations = useRef(
		new Map<SharedAudioTag, AudioTagOptions | null>(),
	);
	const [initialNumberOfAudioTags] = useState(numberOfAudioTags);

	if (numberOfAudioTags !== initialNumberOfAudioTags) {
		throw new Error(
			'The number of shared audio tags has changed dynamically. Once you have set this property, you cannot change it afterwards.',
		);
	}

	const logLevel = useLogLevel();
	const mountTime = useMountTime();
	const env = useRemotionEnvironment();
	const audioCtx = useContext(SharedAudioContext);
	const audioContext = audioCtx?.audioContext ?? null;
	const resume = audioCtx?.resume;

	const [refs] = useState(() => {
		return new Array(numberOfAudioTags).fill(true).map((): SharedAudioTag => {
			const ref = createRef<HTMLAudioElement>();
			return {
				id: Math.random(),
				ref,
				mediaElementSourceNode: makeSharedElementSourceNode({
					audioContext,
					ref,
				}),
			};
		});
	});

	for (const {mediaElementSourceNode} of refs) {
		mediaElementSourceNode.setAudioContext(audioContext);
	}

	/**
	 * Effects in React 18 fire twice, and we are looking for a way to only fire it once.
	 * - useInsertionEffect only fires once. If it's available we are in React 18.
	 * - useLayoutEffect only fires once in React 17.
	 *
	 * Need to import it from React to fix React 17 ESM support.
	 */
	const effectToUse = React.useInsertionEffect ?? React.useLayoutEffect;

	// Disconnecting the SharedElementSourceNodes if the Player unmounts to prevent leak.
	// https://github.com/remotion-dev/remotion/issues/6285
	// But useInsertionEffect will fire before other effects, meaning the
	// nodes might still be used. Using rAF to ensure it's after other effects.
	effectToUse(() => {
		return () => {
			requestAnimationFrame(() => {
				refs.forEach(({mediaElementSourceNode}) => {
					mediaElementSourceNode.cleanup();
				});
			});
		};
	}, [refs]);

	const registerAudio = useCallback(() => {
		const tag = refs.find((ref) => !registrations.current.has(ref));
		if (!tag) {
			throw new Error(
				`Tried to simultaneously mount ${
					numberOfAudioTags + 1
				} <Html5Audio /> tags at the same time. With the current settings, the maximum amount of <Html5Audio /> tags is limited to ${numberOfAudioTags} at the same time. Remotion pre-mounts silent audio tags to help avoid browser autoplay restrictions. See https://remotion.dev/docs/player/autoplay#using-the-numberofsharedaudiotags-prop for more information on how to increase this limit.`,
			);
		}

		registrations.current.set(tag, null);
		return tag;
	}, [numberOfAudioTags, refs]);

	const unregisterAudio = useCallback((tag: SharedAudioTag) => {
		registrations.current.delete(tag);
		const audio = tag.ref.current;
		if (audio && audio.src !== EMPTY_AUDIO) {
			audio.src = EMPTY_AUDIO;
		}
	}, []);

	const updateAudio = useCallback(
		(tag: SharedAudioTag, options: AudioTagOptions) => {
			const previous = registrations.current.get(tag);
			registrations.current.set(tag, options);

			const audio = tag.ref.current;
			if (!audio || (previous && compareProps(options.aud, previous.aud))) {
				return;
			}

			Object.keys(options.aud).forEach((key) => {
				// @ts-expect-error
				if (didPropChange(key, options.aud[key], audio[key])) {
					// @ts-expect-error
					audio[key] = options.aud[key];
				}
			});
		},
		[],
	);

	const playAllAudios = useCallback(() => {
		refs.forEach((ref) => {
			const audio = registrations.current.get(ref);
			if (audio?.premounting) {
				return;
			}

			playAndHandleNotAllowedError({
				mediaRef: ref.ref,
				mediaType: 'audio',
				onAutoPlayError: null,
				logLevel,
				mountTime,
				reason: 'playing all audios',
				isPlayer: env.isPlayer,
			});
		});
		resume?.();
	}, [logLevel, mountTime, refs, env.isPlayer, resume]);

	const audioTagsValue: SharedAudioTagsContextValue = useMemo(() => {
		return {
			registerAudio,
			unregisterAudio,
			updateAudio,
			playAllAudios,
			numberOfAudioTags,
		};
	}, [
		numberOfAudioTags,
		playAllAudios,
		registerAudio,
		unregisterAudio,
		updateAudio,
	]);
	const sharedAudioTagElements = useMemo(() => {
		return refs.map(({id, ref}) => {
			return (
				// Without preload="metadata", iOS will seek the time internally
				// but not actually with sound. Adding `preload="metadata"` helps here.
				// https://discord.com/channels/809501355504959528/817306414069710848/1130519583367888906
				<audio key={id} ref={ref} preload="metadata" src={EMPTY_AUDIO} />
			);
		});
	}, [refs]);

	return (
		<SharedAudioTagsContext.Provider value={audioTagsValue}>
			{sharedAudioTagElements}
			{children}
		</SharedAudioTagsContext.Provider>
	);
};

export const useSharedAudio = ({aud, premounting}: AudioTagOptions) => {
	const audioCtx = useContext(SharedAudioContext);
	const tagsCtx = useContext(SharedAudioTagsContext);
	const pool = tagsCtx && tagsCtx.numberOfAudioTags > 0 ? tagsCtx : null;
	const registerAudio = pool?.registerAudio ?? null;
	const unregisterAudio = pool?.unregisterAudio ?? null;
	const updateAudio = pool?.updateAudio ?? null;
	const el = useRef<HTMLAudioElement | null>(null);
	const tag = useRef<SharedAudioTag | null>(null);
	const audioContext = audioCtx?.audioContext ?? null;
	const [localSource] = useState(() =>
		pool ? null : makeSharedElementSourceNode({audioContext, ref: el}),
	);
	localSource?.setAudioContext(audioContext);

	useIsomorphicLayoutEffect(() => {
		if (!registerAudio || !unregisterAudio) {
			return;
		}

		const registeredTag = registerAudio();
		tag.current = registeredTag;
		el.current = registeredTag.ref.current;

		return () => {
			el.current = null;
			tag.current = null;
			unregisterAudio(registeredTag);
		};
	}, [registerAudio, unregisterAudio]);

	useIsomorphicLayoutEffect(() => {
		if (tag.current) {
			updateAudio?.(tag.current, {aud, premounting});
		}
	}, [aud, premounting, registerAudio, unregisterAudio, updateAudio]);

	const getSource = useCallback(
		() => tag.current?.mediaElementSourceNode ?? localSource,
		[localSource],
	);

	return {
		el,
		getSource,
		cleanupOnMediaTagUnmount: localSource?.cleanup ?? null,
	};
};
