import {afterEach, expect, spyOn, test} from 'bun:test';
import {createRef} from 'react';
import {useBufferState} from 'remotion';
import type {PlayerRef} from '../player-methods.js';
import {Player} from '../Player.js';
import {act, cleanup, render} from './test-utils.js';

afterEach(() => {
	cleanup();
});

test('Resolving buffering after synchronous pause does not queue another frame', () => {
	let nextRaf = 0;
	let rafCalls = 0;
	const raf = spyOn(globalThis, 'requestAnimationFrame').mockImplementation(
		() => {
			rafCalls++;
			return ++nextRaf;
		},
	);
	const cancel = spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(
		() => {},
	);

	const player = createRef<PlayerRef>();
	let delayPlayback: (() => {unblock: () => void}) | null = null;

	const Composition = () => {
		const bufferState = useBufferState();
		delayPlayback = bufferState.delayPlayback;
		return null;
	};

	try {
		render(
			<Player
				ref={player}
				acknowledgeRemotionLicense
				autoPlay
				component={Composition}
				compositionHeight={100}
				compositionWidth={100}
				durationInFrames={30}
				fps={30}
			/>,
		);

		expect(delayPlayback).not.toBeNull();
		let unblock: (() => void) | null = null;
		act(() => {
			unblock = delayPlayback!().unblock;
		});

		const rafCallsBeforePause = rafCalls;
		act(() => {
			player.current!.pause();
			// Resolve buffering in the same tick before React cleans up usePlayback
			unblock!();
		});

		expect(rafCalls).toBe(rafCallsBeforePause);
	} finally {
		raf.mockRestore();
		cancel.mockRestore();
	}
});
