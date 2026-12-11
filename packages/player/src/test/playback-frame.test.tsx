import {expect, mock, spyOn, test} from 'bun:test';
import {createRef, useRef} from 'react';
import {useBufferState, useCurrentFrame} from 'remotion';
import type {PlayerRef} from '../player-methods.js';
import {Player} from '../Player.js';
import {usePlayerMethods} from '../use-player-methods.js';
import {act, cleanup, fireEvent, render} from './test-utils.js';

test('Playback advances from pending frames and resumes from an explicit seek', () => {
	let now = 0;
	let nextRaf = 0;
	const rafs = new Map<number, FrameRequestCallback>();
	const clock = spyOn(performance, 'now').mockImplementation(() => now);
	const raf = spyOn(globalThis, 'requestAnimationFrame').mockImplementation(
		(callback) => {
			const id = ++nextRaf;
			rafs.set(id, callback);
			return id;
		},
	);
	const cancel = spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(
		(id) => {
			rafs.delete(id);
		},
	);
	const player = createRef<PlayerRef>();
	const Composition = () => {
		const frame = useCurrentFrame();
		const {seek} = usePlayerMethods();

		return (
			<>
				<output>Frame {frame}</output>
				<button type="button" onClick={() => seek(100)}>
					Seek to frame 100
				</button>
			</>
		);
	};

	const tick = (time: number) => {
		now = time;
		const pending = [...rafs.values()];
		rafs.clear();
		for (const callback of pending) {
			callback(time);
		}
	};

	try {
		const view = render(
			<Player
				ref={player}
				component={Composition}
				durationInFrames={1000}
				initialFrame={100}
				compositionWidth={320}
				compositionHeight={180}
				fps={30}
				playbackRate={2}
				initiallyMuted
				numberOfSharedAudioTags={0}
			/>,
		);
		act(() => player.current!.play());
		act(() => {
			// Two 60 Hz ticks run before React commits either frame update.
			tick(17);
			tick(34);
		});
		expect(view.getByText('Frame 102')).toBeTruthy();
		act(() => tick(51));
		expect(view.getByText('Frame 103')).toBeTruthy();

		act(() => {
			tick(68);
			tick(85);
			// Seek while frames are pending, without pausing playback.
			fireEvent.click(view.getByRole('button', {name: 'Seek to frame 100'}));
			tick(102);
		});
		expect(view.getByText('Frame 101')).toBeTruthy();
		act(() => tick(119));
		expect(view.getByText('Frame 102')).toBeTruthy();
	} finally {
		cleanup();
		clock.mockRestore();
		raf.mockRestore();
		cancel.mockRestore();
	}
});

const mockPlaybackClock = () => {
	let now = 0;
	let nextId = 0;
	let visibility: DocumentVisibilityState = 'visible';
	const rafs = new Map<number, FrameRequestCallback>();
	const timeouts = new Map<number, {callback: () => void; time: number}>();
	const clock = spyOn(performance, 'now').mockImplementation(() => now);
	const raf = spyOn(globalThis, 'requestAnimationFrame').mockImplementation(
		(callback) => {
			const id = ++nextId;
			rafs.set(id, callback);
			return id;
		},
	);
	const cancel = spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(
		(id) => {
			rafs.delete(id);
		},
	);
	const timeout = spyOn(globalThis, 'setTimeout').mockImplementation(((
		...args: Parameters<typeof setTimeout>
	) => {
		const [callback, delay, ...callbackArgs] = args;
		const id = ++nextId;
		timeouts.set(id, {
			callback: () => callback(...callbackArgs),
			time: now + (delay ?? 0),
		});
		return id as unknown as ReturnType<typeof setTimeout>;
	}) as typeof setTimeout);
	const clear = spyOn(globalThis, 'clearTimeout').mockImplementation((id) => {
		timeouts.delete(Number(id));
	});
	const visibilityDescriptor = Object.getOwnPropertyDescriptor(
		document,
		'visibilityState',
	);
	Object.defineProperty(document, 'visibilityState', {
		configurable: true,
		get: () => visibility,
	});

	return {
		setTime: (time: number) => {
			now = time;
		},
		tick: (time: number, callbackTime = time) => {
			now = callbackTime;
			const pending = [...rafs.values()];
			rafs.clear();
			for (const callback of pending) {
				callback(time);
			}
		},
		runTimeouts: (time: number) => {
			now = time;
			const pending = [...timeouts.entries()].filter(
				([, timer]) => timer.time <= time,
			);
			for (const [id, timer] of pending) {
				if (timeouts.delete(id)) {
					timer.callback();
				}
			}
		},
		setVisibility: (state: DocumentVisibilityState) => {
			visibility = state;
			document.dispatchEvent(new Event('visibilitychange', {bubbles: true}));
		},
		restore: () => {
			clock.mockRestore();
			raf.mockRestore();
			cancel.mockRestore();
			timeout.mockRestore();
			clear.mockRestore();
			if (visibilityDescriptor) {
				Object.defineProperty(
					document,
					'visibilityState',
					visibilityDescriptor,
				);
			} else {
				Reflect.deleteProperty(document, 'visibilityState');
			}
		},
	};
};

const PlaybackComposition = () => {
	const frame = useCurrentFrame();
	const {delayPlayback} = useBufferState();
	const buffer = useRef<{unblock: () => void} | null>(null);

	return (
		<>
			<output>Frame {frame}</output>
			<button
				type="button"
				onClick={() => {
					buffer.current = delayPlayback();
				}}
			>
				Start buffering
			</button>
			<button type="button" onClick={() => buffer.current?.unblock()}>
				Resume after buffering
			</button>
		</>
	);
};

test.each([1, 2])(
	'Playback at rate %p follows rounded RAF timestamps and catches up after a stall',
	(playbackRate) => {
		const clock = mockPlaybackClock();
		const player = createRef<PlayerRef>();
		try {
			const view = render(
				<Player
					ref={player}
					component={PlaybackComposition}
					durationInFrames={2000}
					compositionWidth={320}
					compositionHeight={180}
					fps={60}
					playbackRate={playbackRate}
					initiallyMuted
					numberOfSharedAudioTags={0}
				/>,
			);
			clock.setTime(0.5);
			act(() => player.current!.play());
			// A fresh anchor can postdate the display timestamp of its first RAF.
			act(() => clock.tick(0, 0.8));
			expect(player.current!.getCurrentFrame()).toBe(0);
			for (let i = 1; i <= 600; i++) {
				const timestamp = Math.round((i * 10000) / 60) / 10;
				const delay = playbackRate === 1 ? (i % 2 ? 0.8 : 0.2) : i % 2 ? 7 : 9;
				act(() => clock.tick(timestamp, timestamp + delay));
				expect(player.current!.getCurrentFrame()).toBe(i * playbackRate - 1);
				expect(view.getByText(`Frame ${i * playbackRate - 1}`)).toBeTruthy();
			}

			act(() => clock.tick(10016.7, 10250.8));
			expect(player.current!.getCurrentFrame()).toBe(615 * playbackRate);

			clock.setTime(10300);
			act(() => player.current!.seekTo(0));
			for (let i = 1; i <= 60; i++) {
				const timestamp = 10300 + Math.round((i * 10000) / 60) / 10;
				act(() => clock.tick(timestamp, timestamp + 0.4));
				expect(player.current!.getCurrentFrame()).toBe(i * playbackRate);
			}

			expect(view.getByText(`Frame ${60 * playbackRate}`)).toBeTruthy();
		} finally {
			cleanup();
			clock.restore();
		}
	},
);

test.each([1, -1])(
	'Playback at rate %p does not reverse when a timer is followed by an older RAF timestamp',
	(playbackRate) => {
		const clock = mockPlaybackClock();
		const player = createRef<PlayerRef>();
		try {
			const view = render(
				<Player
					ref={player}
					component={PlaybackComposition}
					durationInFrames={2000}
					initialFrame={1000}
					compositionWidth={320}
					compositionHeight={180}
					fps={60}
					playbackRate={playbackRate}
					initiallyMuted
					numberOfSharedAudioTags={0}
				/>,
			);
			clock.setTime(0.5);
			act(() => player.current!.play());
			act(() => clock.tick(1000, 1000.8));
			act(() => clock.setVisibility('hidden'));
			act(() => clock.runTimeouts(1017.5));
			const expectedFrame = 1000 + 61 * playbackRate;
			expect(player.current!.getCurrentFrame()).toBe(expectedFrame);

			clock.setTime(1017.6);
			act(() => clock.setVisibility('visible'));
			act(() => clock.tick((61 * 1000) / 60, 1017.7));
			expect(player.current!.getCurrentFrame()).toBe(expectedFrame);
			expect(view.getByText(`Frame ${expectedFrame}`)).toBeTruthy();

			// A seek starts a new anchor, not a continuation of the elapsed bound.
			act(() => player.current!.seekTo(500));
			act(() => clock.tick(1035));
			expect(player.current!.getCurrentFrame()).toBe(500 + playbackRate);
			expect(view.getByText(`Frame ${500 + playbackRate}`)).toBeTruthy();

			// Buffering shifts the anchor but preserves elapsed sub-frame time.
			clock.setTime(1035.2);
			fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
			clock.setTime(2035.2);
			fireEvent.click(
				view.getByRole('button', {name: 'Resume after buffering'}),
			);
			act(() => clock.tick((122 * 1000) / 60, 2035.5));
			expect(player.current!.getCurrentFrame()).toBe(500 + playbackRate);
			act(() => clock.tick(2052));
			expect(player.current!.getCurrentFrame()).toBe(500 + 2 * playbackRate);
			expect(view.getByText(`Frame ${500 + 2 * playbackRate}`)).toBeTruthy();
			expect(player.current!.isPlaying()).toBe(true);
		} finally {
			cleanup();
			clock.restore();
		}
	},
);

test('Seeking from browser media controls during playback counts elapsed time from the latest seek, including same-frame seeks', () => {
	const clock = mockPlaybackClock();
	const player = createRef<PlayerRef>();
	const mediaSessionHandlers = new Map<
		MediaSessionAction,
		MediaSessionActionHandler
	>();
	const mediaSessionDescriptor = Object.getOwnPropertyDescriptor(
		navigator,
		'mediaSession',
	);
	Object.defineProperty(navigator, 'mediaSession', {
		configurable: true,
		value: {
			metadata: null,
			playbackState: 'none',
			setActionHandler: (
				action: MediaSessionAction,
				handler: MediaSessionActionHandler | null,
			) => {
				if (handler) {
					mediaSessionHandlers.set(action, handler);
				} else {
					mediaSessionHandlers.delete(action);
				}
			},
			setPositionState: () => undefined,
		},
	});
	const seekFromMediaControls = (frame: number) => {
		act(() =>
			mediaSessionHandlers.get('seekto')!({
				action: 'seekto',
				seekTime: frame / 30,
			}),
		);
	};

	try {
		const view = render(
			<Player
				ref={player}
				component={PlaybackComposition}
				durationInFrames={1000}
				compositionWidth={320}
				compositionHeight={180}
				fps={30}
				initiallyMuted
				numberOfSharedAudioTags={0}
				browserMediaControlsBehavior={{mode: 'register-media-session'}}
			/>,
		);
		act(() => player.current!.play());
		act(() => clock.tick(34));
		expect(view.getByText('Frame 1')).toBeTruthy();

		clock.setTime(800);
		seekFromMediaControls(100);
		act(() => clock.tick(834));
		expect(view.getByText('Frame 101')).toBeTruthy();
		act(() => clock.tick(867));
		expect(view.getByText('Frame 102')).toBeTruthy();

		clock.setTime(900);
		seekFromMediaControls(102);
		act(() => clock.tick(920));
		expect(view.getByText('Frame 102')).toBeTruthy();
		act(() => clock.tick(934));
		expect(view.getByText('Frame 103')).toBeTruthy();

		clock.setTime(1000);
		seekFromMediaControls(100);
		clock.setTime(1030);
		seekFromMediaControls(100);
		act(() => clock.tick(1050));
		expect(view.getByText('Frame 100')).toBeTruthy();
		act(() => clock.tick(1064));
		expect(view.getByText('Frame 101')).toBeTruthy();
		expect(player.current!.isPlaying()).toBe(true);
	} finally {
		cleanup();
		clock.restore();
		if (mediaSessionDescriptor) {
			Object.defineProperty(navigator, 'mediaSession', mediaSessionDescriptor);
		} else {
			Reflect.deleteProperty(navigator, 'mediaSession');
		}
	}
});

test('Buffering before a delayed endpoint callback holds playback and resumes from the held frame', () => {
	const clock = mockPlaybackClock();
	const player = createRef<PlayerRef>();
	const ended = mock(() => {});
	try {
		const view = render(
			<Player
				ref={player}
				component={PlaybackComposition}
				durationInFrames={30}
				initialFrame={28}
				moveToBeginningWhenEnded={false}
				compositionWidth={320}
				compositionHeight={180}
				fps={30}
				initiallyMuted
				numberOfSharedAudioTags={0}
			/>,
		);
		player.current!.addEventListener('ended', ended);
		act(() => player.current!.play());
		clock.setTime(20);
		fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
		act(() => clock.tick(100));
		expect(view.getByText('Frame 28')).toBeTruthy();
		expect(player.current!.isPlaying()).toBe(true);
		expect(ended).not.toHaveBeenCalled();

		clock.setTime(1000);
		fireEvent.click(view.getByRole('button', {name: 'Resume after buffering'}));
		act(() => clock.tick(1034));
		expect(view.getByText('Frame 29')).toBeTruthy();
		expect(player.current!.isPlaying()).toBe(true);
		act(() => clock.tick(1040, 1290));
		expect(view.getByText('Frame 29')).toBeTruthy();
		expect(player.current!.isPlaying()).toBe(false);
		expect(ended).toHaveBeenCalledTimes(1);
	} finally {
		cleanup();
		clock.restore();
	}
});

test('Returning to a visible tab resumes playback on the next paint, including through buffering', () => {
	const clock = mockPlaybackClock();
	const player = createRef<PlayerRef>();
	try {
		const view = render(
			<Player
				ref={player}
				component={PlaybackComposition}
				durationInFrames={1000}
				compositionWidth={320}
				compositionHeight={180}
				fps={30}
				initiallyMuted
				numberOfSharedAudioTags={0}
			/>,
		);
		act(() => player.current!.play());
		act(() => clock.tick(34));
		expect(view.getByText('Frame 1')).toBeTruthy();

		clock.setTime(40);
		act(() => clock.setVisibility('hidden'));
		// Background timeouts may be heavily throttled.
		clock.setTime(1000);
		act(() => clock.setVisibility('visible'));
		act(() => clock.tick(1017));
		expect(view.getByText('Frame 30')).toBeTruthy();
		act(() => clock.runTimeouts(1018));
		expect(view.getByText('Frame 30')).toBeTruthy();

		clock.setTime(1020);
		act(() => clock.setVisibility('hidden'));
		act(() => clock.runTimeouts(1201));
		expect(view.getByText('Frame 36')).toBeTruthy();
		clock.setTime(1220);
		act(() => clock.setVisibility('visible'));
		act(() => clock.tick(1234));
		expect(view.getByText('Frame 37')).toBeTruthy();

		for (const state of [
			'visible',
			'hidden',
			'visible',
			'hidden',
			'visible',
		] as const) {
			act(() => clock.setVisibility(state));
		}

		act(() => clock.tick(1267));
		expect(view.getByText('Frame 38')).toBeTruthy();

		clock.setTime(1270);
		fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
		for (const state of ['hidden', 'visible', 'hidden', 'visible'] as const) {
			act(() => clock.setVisibility(state));
		}

		act(() => clock.tick(1400));
		expect(view.getByText('Frame 38')).toBeTruthy();
		clock.setTime(2000);
		fireEvent.click(view.getByRole('button', {name: 'Resume after buffering'}));
		act(() => clock.tick(2034));
		expect(view.getByText('Frame 39')).toBeTruthy();

		fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
		act(() => clock.tick(2068));
		act(() => player.current!.pause());
		fireEvent.click(view.getByRole('button', {name: 'Resume after buffering'}));
		act(() => clock.tick(2102));
		expect(view.getByText('Frame 39')).toBeTruthy();
		act(() => player.current!.play());
		act(() => clock.tick(2136));
		expect(view.getByText('Frame 40')).toBeTruthy();
	} finally {
		cleanup();
		clock.restore();
	}
});

test('Buffering indicator appears after the delay even when buffering briefly stops and restarts within one frame', () => {
	const clock = mockPlaybackClock();
	const player = createRef<PlayerRef>();
	try {
		const view = render(
			<Player
				ref={player}
				component={PlaybackComposition}
				durationInFrames={300}
				compositionWidth={320}
				compositionHeight={180}
				fps={30}
				initiallyMuted
				numberOfSharedAudioTags={0}
				bufferStateDelayInMilliseconds={300}
				showPosterWhenBuffering
				renderPoster={({isBuffering}) =>
					isBuffering ? <div>Buffering spinner</div> : null
				}
			/>,
		);
		act(() => player.current!.play());

		fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
		fireEvent.click(view.getByRole('button', {name: 'Resume after buffering'}));
		fireEvent.click(view.getByRole('button', {name: 'Start buffering'}));
		act(() => clock.tick(16));
		act(() => clock.runTimeouts(200));
		expect(view.queryByText('Buffering spinner')).toBe(null);

		act(() => clock.tick(332));
		act(() => clock.runTimeouts(332));
		expect(view.getByText('Buffering spinner')).toBeTruthy();

		act(() => {
			fireEvent.click(
				view.getByRole('button', {name: 'Resume after buffering'}),
			);
		});
		act(() => clock.tick(348));
		expect(view.queryByText('Buffering spinner')).toBe(null);
	} finally {
		cleanup();
		clock.restore();
	}
});
