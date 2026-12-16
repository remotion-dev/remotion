import {afterEach, expect, test} from 'bun:test';
import {act, cleanup, render} from '@testing-library/react';
import type React from 'react';
import {StrictMode, useContext} from 'react';
import {renderToString} from 'react-dom/server';
import type {AudioContextMode} from '../audio/audio-context-mode.js';
import {
	SharedAudioContext,
	SharedAudioContextProvider,
} from '../audio/shared-audio-tags.js';
import {RemotionEnvironmentContext} from '../remotion-environment-context.js';
import {WrapSequenceContext} from './wrap-sequence-context.js';

afterEach(() => {
	cleanup();
});

const previewEnvironment = {
	isClientSideRendering: false,
	isPlayer: true,
	isReadOnlyStudio: false,
	isRendering: false,
	isStudio: false,
};

const contexts: TrackedAudioContext[] = [];
let nativeSuspendCalls = 0;
let gainValues: number[] = [];

class TrackedAudioContext {
	public closeCalls = 0;
	constructor() {
		contexts.push(this);
	}

	public state = 'suspended' as AudioContextState;
	public baseLatency = 0;
	public outputLatency = 0;
	public currentTime = 0;
	public destination = {};

	addEventListener() {
		return undefined;
	}

	removeEventListener() {
		return undefined;
	}

	close() {
		this.closeCalls++;
		this.state = 'closed';
		return Promise.resolve();
	}

	createGain() {
		return {
			connect: () => undefined,
			disconnect: () => undefined,
			gain: {
				cancelScheduledValues: () => undefined,
				linearRampToValueAtTime: () => undefined,
				setValueAtTime: (value: number) => {
					gainValues.push(value);
				},
			},
		};
	}

	suspend() {
		nativeSuspendCalls++;
		this.state = 'suspended';
		return Promise.resolve();
	}

	resume() {
		this.state = 'running';
		return Promise.resolve();
	}

	getOutputTimestamp() {
		return {contextTime: this.currentTime, performanceTime: 0};
	}

	createMediaElementSource() {
		return {
			connect: () => undefined,
			disconnect: () => undefined,
		};
	}
}

const renderProvider = (audioContextMode: AudioContextMode, strict = false) => {
	const ref: {
		current: NonNullable<React.ContextType<typeof SharedAudioContext>> | null;
	} = {current: null};

	const Probe: React.FC = () => {
		ref.current = useContext(SharedAudioContext);
		return null;
	};

	const tree = (
		<RemotionEnvironmentContext.Provider value={previewEnvironment}>
			<WrapSequenceContext>
				<SharedAudioContextProvider
					audioEnabled
					audioLatencyHint="interactive"
					previewSampleRate={null}
					audioContextMode={audioContextMode}
				>
					<Probe />
				</SharedAudioContextProvider>
			</WrapSequenceContext>
		</RemotionEnvironmentContext.Provider>
	);

	render(strict ? <StrictMode>{tree}</StrictMode> : tree);

	if (!ref.current) {
		throw new Error('Expected the shared audio context to be available');
	}

	return ref.current;
};

const withMockedAudioContext = async (fn: () => Promise<void> | void) => {
	const originalAudioContext = globalThis.AudioContext;
	globalThis.AudioContext =
		TrackedAudioContext as unknown as typeof AudioContext;
	nativeSuspendCalls = 0;
	gainValues = [];
	try {
		await fn();
	} finally {
		globalThis.AudioContext = originalAudioContext;
	}
};

test('suspend() suspends the AudioContext by default', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('suspend-when-idle');

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});
		nativeSuspendCalls = 0;

		await act(async () => {
			value.suspend();
			await Promise.resolve();
		});
		expect(nativeSuspendCalls).toBe(1);
	});
});

test('keep-alive mode silences the gain instead of suspending', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('keep-alive');

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});
		nativeSuspendCalls = 0;
		gainValues = [];

		await act(async () => {
			value.suspend();
			await Promise.resolve();
		});
		expect(nativeSuspendCalls).toBe(0);
		expect(gainValues).toContain(0);
	});
});

test('keep-alive mode holds new streams until playback resumes', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('keep-alive');
		await act(async () => {
			await value.resume();
		});

		value.setPlaybackReady(true);
		const states: boolean[] = [];
		const unsubscribe = value.subscribeToAudioPlayback((playing) =>
			states.push(playing),
		);
		expect(states).toEqual([true]);
		await act(async () => {
			await value.suspend();
		});
		expect(value.audioContext?.state).toBe('running');
		expect(states).toEqual([true, false]);
		unsubscribe();

		const addedWhilePaused: boolean[] = [];
		const remove = value.subscribeToAudioPlayback((playing) =>
			addedWhilePaused.push(playing),
		);
		expect(addedWhilePaused).toEqual([false]);
		await act(async () => {
			await value.resume();
		});
		expect(addedWhilePaused).toEqual([false, true]);
		expect(states).toEqual([true, false]);
		remove();
	});
});

test('keep-alive mode starts queued streams against the live clock exactly once', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('keep-alive');
		const starts: number[] = [];
		const unsubscribe = value.subscribeToAudioPlayback((playing) => {
			if (playing) starts.push(value.audioContext!.currentTime);
		});

		(value.audioContext as unknown as {currentTime: number}).currentTime = 2.4;
		await act(async () => {
			await value.resume();
			await value.resume();
		});

		expect(starts).toEqual([]);
		value.setPlaybackReady(true);
		expect(starts).toEqual([2.4]);
		unsubscribe();
	});
});

// Repeated Player closure leaked every context; StrictMode also allocated an
// abandoned render-time context. Every committed resource must have one owner.
test.each([false, true])(
	'closes every context after repeated mounts (StrictMode=%s)',
	async (strict) => {
		await withMockedAudioContext(async () => {
			contexts.length = 0;
			for (let cycle = 0; cycle < 3; cycle++) {
				const value = renderProvider('suspend-when-idle', strict);
				expect(value.audioContext?.state).toBe('suspended');
				expect(
					contexts.filter((context) => context.state !== 'closed'),
				).toHaveLength(1);
				await act(async () => {
					await value.resume();
				});
				expect(value.audioContext?.state).toBe('running');
				cleanup();
				expect(contexts.every((context) => context.closeCalls === 1)).toBe(
					true,
				);
			}
		});
	},
);

test('an uncommitted preview render allocates no AudioContext', async () => {
	await withMockedAudioContext(() => {
		contexts.length = 0;
		renderToString(
			<RemotionEnvironmentContext.Provider value={previewEnvironment}>
				<WrapSequenceContext>
					<SharedAudioContextProvider
						audioEnabled
						audioLatencyHint="interactive"
						previewSampleRate={null}
						audioContextMode="suspend-when-idle"
					>
						<div />
					</SharedAudioContextProvider>
				</WrapSequenceContext>
			</RemotionEnvironmentContext.Provider>,
		);
		expect(contexts).toHaveLength(0);
	});
});
