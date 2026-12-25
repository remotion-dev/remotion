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

const makeNode = (started: number[]) => {
	return {
		playbackRate: {value: 1},
		start: (scheduledTime: number) => {
			started.push(scheduledTime);
		},
		stop: () => undefined,
	} as unknown as AudioBufferSourceNode;
};

const scheduleAt = (
	value: NonNullable<React.ContextType<typeof SharedAudioContext>>,
	node: AudioBufferSourceNode,
	scheduledTime: number,
) => {
	return value.scheduleAudioNode({
		node,
		mediaTimestamp: 0,
		sourceOffset: 0,
		scheduledTime,
		duration: 1,
		offset: 0,
		originalUnloopedMediaTimestamp: 0,
	});
};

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

test('keep-alive mode queues nodes scheduled while silenced', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('keep-alive');

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});

		const startedWhileRunning: number[] = [];
		scheduleAt(value, makeNode(startedWhileRunning), 1);
		expect(startedWhileRunning).toEqual([1]);

		await act(async () => {
			value.suspend();
			await Promise.resolve();
		});

		// The native state is still 'running' here, so the node must be queued
		// based on the silenced state rather than on the context state.
		const startedWhileSilenced: number[] = [];
		scheduleAt(value, makeNode(startedWhileSilenced), 2);
		expect(startedWhileSilenced).toEqual([]);

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});
		expect(startedWhileSilenced).toEqual([2]);

		// The Player can publish a new position before an async seek cleans up its old nodes.
		value.audioSyncAnchor.advancing = false;
		await value.suspend();
		const stale: number[] = [];
		const aligned: number[] = [];
		scheduleAt(value, makeNode(stale), 2);
		await value.resume();
		expect(stale).toEqual([]);
		const subscription = value.audioSyncAnchorEmitter.subscribe(() => {
			scheduleAt(value, makeNode(aligned), 3);
		});
		value.audioSyncAnchor.advancing = true;
		value.audioSyncAnchorEmitter.dispatch('changed');
		value.startAudioSchedule();
		expect(stale).toEqual([]);
		expect(aligned).toEqual([3]);
		subscription.remove();

		// An OS interruption can queue nodes while the Player's schedule stays active.
		const native = contexts[contexts.length - 1];
		for (const alreadyRecovered of [false, true]) {
			native.state = 'interrupted';
			const started: number[] = [];
			scheduleAt(value, makeNode(started), 4);
			expect(started).toEqual([]);
			if (alreadyRecovered) {
				native.state = 'running';
			}

			const gainEvents = gainValues.length;
			await value.resume();
			await value.resume();
			expect(started).toEqual([4]);
			expect(gainValues.length).toBe(gainEvents);
		}

		await value.suspend();
	});
});

test('keep-alive mode advances offset for overdue queued nodes and skips expired ones', async () => {
	await withMockedAudioContext(async () => {
		const value = renderProvider('keep-alive');

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});

		await act(async () => {
			value.suspend();
			await Promise.resolve();
		});

		const partialCalls: {when: number; offset: number}[] = [];
		const partialStops: number[] = [];
		const partialNode = {
			playbackRate: {value: 1},
			start: (when: number, offset: number) => {
				partialCalls.push({when, offset});
			},
			stop: (when: number) => {
				partialStops.push(when);
			},
		} as unknown as AudioBufferSourceNode;

		const expiredCalls: number[] = [];
		const expiredNode = {
			playbackRate: {value: 1},
			start: (when: number) => {
				expiredCalls.push(when);
			},
			stop: () => undefined,
		} as unknown as AudioBufferSourceNode;

		value.scheduleAudioNode({
			node: partialNode,
			mediaTimestamp: 0,
			sourceOffset: 0,
			scheduledTime: 2,
			offset: 0.1,
			duration: 1,
			originalUnloopedMediaTimestamp: 0,
		});
		value.scheduleAudioNode({
			node: expiredNode,
			mediaTimestamp: 0,
			sourceOffset: 0,
			scheduledTime: 1,
			offset: 0,
			duration: 0.5,
			originalUnloopedMediaTimestamp: 0,
		});

		// Advance the running AudioContext clock while silenced
		(value.audioContext as unknown as {currentTime: number}).currentTime = 2.4;

		await act(async () => {
			value.resume();
			await Promise.resolve();
		});

		expect(expiredCalls).toEqual([]);
		expect(partialCalls).toHaveLength(1);
		expect(partialCalls[0].when).toBeCloseTo(2.4);
		expect(partialCalls[0].offset).toBeCloseTo(0.5);
		expect(partialStops).toHaveLength(1);
		expect(partialStops[0]).toBeCloseTo(3);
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
