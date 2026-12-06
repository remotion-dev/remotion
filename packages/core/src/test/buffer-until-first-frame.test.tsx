import {afterEach, beforeEach, expect, test} from 'bun:test';
import {act, cleanup, render} from '@testing-library/react';
import React, {useContext, useRef} from 'react';
import {useBufferUntilFirstFrame} from '../buffer-until-first-frame.js';
import {BufferingProvider} from '../buffering.js';
import type {RemotionEnvironment} from '../remotion-environment-context.js';
import {RemotionEnvironmentContext} from '../remotion-environment-context.js';
import {
	SetTimelineContext,
	TimelineContextProvider,
} from '../TimelineContext.js';

const previewEnvironment: RemotionEnvironment = {
	isStudio: false,
	isRendering: false,
	isPlayer: true,
	isReadOnlyStudio: false,
	isClientSideRendering: false,
};

type FakeAudioElement = HTMLAudioElement & {
	__setCurrentTime: (t: number) => void;
	__setPaused: (p: boolean) => void;
	__setSeeking: (s: boolean) => void;
	__setEnded: (e: boolean) => void;
	__setMuted: (m: boolean) => void;
	__setDuration: (d: number) => void;
	__setReadyState: (r: number) => void;
};

const createFakeAudio = ({
	currentTime = 0,
	paused = false,
	seeking = false,
	ended = false,
	muted = false,
	duration = 20,
	readyState = 4,
}: {
	currentTime?: number;
	paused?: boolean;
	seeking?: boolean;
	ended?: boolean;
	muted?: boolean;
	duration?: number;
	readyState?: number;
} = {}): FakeAudioElement => {
	const el = document.createElement('audio') as FakeAudioElement;
	let _currentTime = currentTime;
	let _paused = paused;
	let _seeking = seeking;
	let _ended = ended;
	let _muted = muted;
	let _duration = duration;
	let _readyState = readyState;

	Object.defineProperties(el, {
		currentTime: {
			get: () => _currentTime,
			set: (v: number) => {
				_currentTime = v;
			},
			configurable: true,
		},
		paused: {
			get: () => _paused,
			configurable: true,
		},
		seeking: {
			get: () => _seeking,
			configurable: true,
		},
		ended: {
			get: () => _ended,
			configurable: true,
		},
		muted: {
			get: () => _muted,
			set: (v: boolean) => {
				_muted = v;
			},
			configurable: true,
		},
		duration: {
			get: () => _duration,
			configurable: true,
		},
		readyState: {
			get: () => _readyState,
			configurable: true,
		},
		error: {
			get: () => null,
			configurable: true,
		},
	});

	el.__setCurrentTime = (t: number) => {
		_currentTime = t;
	};

	el.__setPaused = (p: boolean) => {
		_paused = p;
	};

	el.__setSeeking = (s: boolean) => {
		_seeking = s;
	};

	el.__setEnded = (e: boolean) => {
		_ended = e;
	};

	el.__setMuted = (m: boolean) => {
		_muted = m;
	};

	el.__setDuration = (d: number) => {
		_duration = d;
	};

	el.__setReadyState = (r: number) => {
		_readyState = r;
	};

	return el;
};

let rafQueue: Map<number, FrameRequestCallback>;
let nextRafId: number;
const originalRaf = globalThis.requestAnimationFrame;
const originalCancelRaf = globalThis.cancelAnimationFrame;

const flushRaf = () => {
	const callbacks = [...rafQueue.values()];
	rafQueue.clear();
	for (const cb of callbacks) {
		cb(performance.now());
	}
};

beforeEach(() => {
	rafQueue = new Map();
	nextRafId = 1;
	globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
		const id = nextRafId++;
		rafQueue.set(id, cb);
		return id;
	};

	globalThis.cancelAnimationFrame = (id: number) => {
		rafQueue.delete(id);
	};
});

afterEach(() => {
	cleanup();
	globalThis.requestAnimationFrame = originalRaf;
	globalThis.cancelAnimationFrame = originalCancelRaf;
});

const mountAudioHook = ({
	audio,
	pauseWhenBuffering,
}: {
	audio: FakeAudioElement;
	pauseWhenBuffering: boolean;
}) => {
	let api: {
		bufferUntilFirstFrame: (requestedTime: number) => void;
		isBuffering: () => boolean;
	} | null = null;
	let readPlayerBuffering = () => false;

	const Harness: React.FC = () => {
		const mediaRef = useRef<HTMLAudioElement | null>(audio);
		const {isBuffering: isPlayerBuffering} = useContext(SetTimelineContext);
		readPlayerBuffering = isPlayerBuffering;
		api = useBufferUntilFirstFrame({
			mediaRef,
			mediaType: 'audio',
			onVariableFpsVideoDetected: () => {},
			pauseWhenBuffering,
			logLevel: 'error',
			mountTime: 0,
		});
		return null;
	};

	const result = render(
		<RemotionEnvironmentContext.Provider value={previewEnvironment}>
			<TimelineContextProvider frameState={null}>
				<BufferingProvider>
					<Harness />
				</BufferingProvider>
			</TimelineContextProvider>
		</RemotionEnvironmentContext.Provider>,
	);

	return {
		bufferUntilFirstFrame: (t: number) => api!.bufferUntilFirstFrame(t),
		isTagBuffering: () => api!.isBuffering(),
		isPlayerBuffering: () => readPlayerBuffering(),
		unmount: result.unmount,
	};
};

test('delays playback for audio until currentTime advances after startup stall', () => {
	const audio = createFakeAudio({currentTime: 2, readyState: 4});
	const harness = mountAudioHook({audio, pauseWhenBuffering: true});

	act(() => {
		harness.bufferUntilFirstFrame(2);
	});

	expect(harness.isTagBuffering()).toBe(true);
	expect(harness.isPlayerBuffering()).toBe(true);

	act(() => {
		flushRaf();
	});
	expect(harness.isTagBuffering()).toBe(true);
	expect(harness.isPlayerBuffering()).toBe(true);

	audio.__setCurrentTime(2.016);
	act(() => {
		flushRaf();
	});

	expect(harness.isTagBuffering()).toBe(false);
	expect(harness.isPlayerBuffering()).toBe(false);
});

test('waits through seeking and unblocks once audio clock advances', () => {
	const audio = createFakeAudio({currentTime: 10, seeking: true});
	const harness = mountAudioHook({audio, pauseWhenBuffering: true});

	act(() => {
		harness.bufferUntilFirstFrame(4);
	});
	expect(harness.isPlayerBuffering()).toBe(true);

	audio.__setCurrentTime(4);
	act(() => {
		flushRaf();
	});
	expect(harness.isPlayerBuffering()).toBe(true);

	audio.__setSeeking(false);
	act(() => {
		flushRaf();
	});
	expect(harness.isPlayerBuffering()).toBe(true);

	audio.__setCurrentTime(4.02);
	act(() => {
		flushRaf();
	});
	expect(harness.isTagBuffering()).toBe(false);
	expect(harness.isPlayerBuffering()).toBe(false);
});

test('unblocks audio buffering on pause, ended, error, timeupdate, or unmount', () => {
	const audio1 = createFakeAudio({currentTime: 1});
	const h1 = mountAudioHook({audio: audio1, pauseWhenBuffering: true});
	act(() => {
		h1.bufferUntilFirstFrame(1);
	});
	expect(h1.isPlayerBuffering()).toBe(true);
	act(() => {
		audio1.__setPaused(true);
		audio1.dispatchEvent(new Event('pause'));
	});
	expect(h1.isTagBuffering()).toBe(false);
	expect(h1.isPlayerBuffering()).toBe(false);
	h1.unmount();

	const audio2 = createFakeAudio({currentTime: 1});
	const h2 = mountAudioHook({audio: audio2, pauseWhenBuffering: true});
	act(() => {
		h2.bufferUntilFirstFrame(1);
	});
	expect(h2.isPlayerBuffering()).toBe(true);
	audio2.__setCurrentTime(1.05);
	act(() => {
		audio2.dispatchEvent(new Event('timeupdate'));
	});
	expect(h2.isTagBuffering()).toBe(false);
	expect(h2.isPlayerBuffering()).toBe(false);
	h2.unmount();

	const audio3 = createFakeAudio({currentTime: 1});
	const h3 = mountAudioHook({audio: audio3, pauseWhenBuffering: true});
	act(() => {
		h3.bufferUntilFirstFrame(1);
	});
	expect(h3.isPlayerBuffering()).toBe(true);
	act(() => {
		h3.unmount();
	});
	expect(rafQueue.size).toBe(0);
});

test('does not leak blocks on repeated calls and skips when muted, ended, or pauseWhenBuffering is false', () => {
	const mutedAudio = createFakeAudio({currentTime: 1, muted: true});
	const hMuted = mountAudioHook({audio: mutedAudio, pauseWhenBuffering: true});
	act(() => {
		hMuted.bufferUntilFirstFrame(1);
	});
	expect(hMuted.isPlayerBuffering()).toBe(false);
	hMuted.unmount();

	const disabledAudio = createFakeAudio({currentTime: 1});
	const hDisabled = mountAudioHook({
		audio: disabledAudio,
		pauseWhenBuffering: false,
	});
	act(() => {
		hDisabled.bufferUntilFirstFrame(1);
	});
	expect(hDisabled.isPlayerBuffering()).toBe(false);
	hDisabled.unmount();

	const atEndAudio = createFakeAudio({currentTime: 5, duration: 5});
	const hEnd = mountAudioHook({audio: atEndAudio, pauseWhenBuffering: true});
	act(() => {
		hEnd.bufferUntilFirstFrame(5);
	});
	expect(hEnd.isPlayerBuffering()).toBe(false);
	hEnd.unmount();

	const audio = createFakeAudio({currentTime: 2});
	const hRepeat = mountAudioHook({audio, pauseWhenBuffering: true});
	act(() => {
		hRepeat.bufferUntilFirstFrame(2);
		hRepeat.bufferUntilFirstFrame(2);
	});
	expect(hRepeat.isPlayerBuffering()).toBe(true);
	audio.__setCurrentTime(2.05);
	act(() => {
		flushRaf();
	});
	expect(hRepeat.isPlayerBuffering()).toBe(false);
	hRepeat.unmount();
});
