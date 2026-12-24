import {Player, type PlayerRef} from '@remotion/player';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Internals, Sequence} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {Audio} from '../audio/audio';
import {observeAudioWorklets} from './observe-audio-worklets';

test('keeps queued samples when suspension re-anchors a stationary Player', async () => {
	const {streams, chunks} = observeAudioWorklets();
	let audioContext: AudioContext | null = null;
	const Composition: React.FC = () => {
		audioContext =
			React.useContext(Internals.SharedAudioContext)?.audioContext ?? null;
		return <Audio src="/voice-note.m4a" disallowFallbackToHtml5Audio />;
	};

	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = React.createRef<PlayerRef>();
	root.render(
		<Player
			ref={playerRef}
			acknowledgeRemotionLicense
			component={Composition}
			compositionWidth={100}
			compositionHeight={100}
			durationInFrames={300}
			fps={30}
			inputProps={{}}
		/>,
	);
	try {
		await vi.waitFor(() => expect(chunks.length).toBeGreaterThan(5), {
			timeout: 10000,
		});
		if (!audioContext) throw new Error('Audio context did not initialize');
		const context: AudioContext = audioContext;
		// Control only the browser clock/state: reproduce suspension after the
		// audio clock advanced beyond the frozen composition frame.
		vi.spyOn(context, 'currentTime', 'get').mockReturnValue(0.25);
		vi.spyOn(context, 'state', 'get').mockReturnValue('suspended');
		context.dispatchEvent(new Event('statechange'));
		expect(playerRef.current?.getCurrentFrame()).toBe(0);
		expect(playerRef.current?.isPlaying()).toBe(false);
		expect(streams[0].startFrames).toEqual([]);
		playerRef.current?.play();
		await vi.waitFor(() =>
			expect(streams[0].startFrames[0] / context.sampleRate).toBeCloseTo(
				0.25,
				4,
			),
		);
		expect(streams).toHaveLength(1);
	} finally {
		root.unmount();
		container.remove();
		vi.restoreAllMocks();
	}
}, 15000);

test('a paused seek outside the queue discards the old stream and unmount stops the playing stream', async () => {
	const {streams, chunks} = observeAudioWorklets();
	const Composition: React.FC = () => (
		<Audio src="/voice-note.m4a" disallowFallbackToHtml5Audio />
	);
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = React.createRef<PlayerRef>();
	root.render(
		<Player
			ref={playerRef}
			acknowledgeRemotionLicense
			component={Composition}
			compositionWidth={100}
			compositionHeight={100}
			durationInFrames={300}
			fps={30}
			inputProps={{}}
		/>,
	);
	try {
		await vi.waitFor(() => expect(chunks.length).toBeGreaterThan(5));
		const pending = streams[0];
		expect(pending.startFrames).toEqual([]);
		playerRef.current!.seekTo(90);
		await vi.waitFor(() => expect(streams.length).toBeGreaterThan(1));
		expect(pending.disposed).toBe(true);
		playerRef.current!.play();
		await vi.waitFor(() =>
			expect(streams.some((s) => s.startFrames.length > 0)).toBe(true),
		);
		expect(pending.startFrames).toEqual([]);
		root.unmount();
		await vi.waitFor(() =>
			expect(streams.every((stream) => stream.disposed)).toBe(true),
		);
	} finally {
		if (container.hasChildNodes()) root.unmount();
		container.remove();
		vi.restoreAllMocks();
	}
});

const keepAliveCases = [
	{from: 0, playbackRate: 1},
	{from: 90, playbackRate: 1},
	{from: 90, playbackRate: 0.01},
] as const;

test('keep-alive bounds paused audio at multiple offsets and rates without blocking playback', async () => {
	const {chunks} = observeAudioWorklets();
	const decodedDuration = (context: AudioContext) =>
		chunks.reduce(
			(total, chunk) =>
				chunk.stream.context === context
					? total + (chunk.message.until - chunk.message.timestamp)
					: total,
			0,
		);
	const audioContexts: (AudioContext | null)[] = keepAliveCases.map(() => null);
	const Composition: React.FC<{readonly caseIndex: number}> = ({caseIndex}) => {
		audioContexts[caseIndex] =
			React.useContext(Internals.SharedAudioContext)?.audioContext ?? null;
		const {from, playbackRate} = keepAliveCases[caseIndex];
		return (
			<Sequence from={from} premountFor={from}>
				<Audio
					src="/voice-note.m4a"
					playbackRate={playbackRate}
					disallowFallbackToHtml5Audio
				/>
			</Sequence>
		);
	};

	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRefs = keepAliveCases.map(() => React.createRef<PlayerRef>());
	root.render(
		<>
			{keepAliveCases.map(({from, playbackRate}, caseIndex) => (
				<Player
					key={`${from}-${playbackRate}`}
					ref={playerRefs[caseIndex]}
					acknowledgeRemotionLicense
					component={Composition}
					compositionWidth={100}
					compositionHeight={100}
					durationInFrames={4000}
					fps={30}
					inputProps={{caseIndex}}
					audioContextMode="keep-alive"
				/>
			))}
		</>,
	);
	try {
		await vi.waitFor(() => {
			for (const [caseIndex, audioContext] of audioContexts.entries()) {
				expect(audioContext, `audio context ${caseIndex}`).not.toBeNull();
				expect(
					decodedDuration(audioContext!),
					`decoded audio ${caseIndex}`,
				).toBeGreaterThanOrEqual(0.1);
			}
		});
		const contexts = audioContexts as AudioContext[];
		const resumeButton = document.createElement('button');
		resumeButton.textContent = 'Resume audio contexts';
		resumeButton.onclick = async () => {
			await Promise.all(contexts.map((context) => context.resume()));
		};

		container.appendChild(resumeButton);

		await page.getByRole('button', {name: 'Resume audio contexts'}).click();
		await vi.waitFor(() => {
			for (const context of contexts) expect(context.state).toBe('running');
		});
		const startedAt = contexts.map((context) => context.currentTime);
		// Let the real audio clock move beyond the two-second decode horizon.
		await vi.waitFor(
			() => {
				for (const [caseIndex, context] of contexts.entries()) {
					expect(
						context.currentTime - startedAt[caseIndex],
						`audio clock ${caseIndex}`,
					).toBeGreaterThan(3);
				}
			},
			{timeout: 5000},
		);
		for (const [caseIndex, {playbackRate}] of keepAliveCases.entries()) {
			expect(playerRefs[caseIndex].current?.getCurrentFrame()).toBe(0);
			expect(playerRefs[caseIndex].current?.isPlaying()).toBe(false);
			const duration = decodedDuration(contexts[caseIndex]);
			// The final decoded chunk can straddle the two-second boundary.
			expect(duration).toBeGreaterThanOrEqual(
				Math.max(1.9 * playbackRate, 0.1),
			);
			expect(duration).toBeLessThan(Math.max(2.2 * playbackRate, 0.2));
			playerRefs[caseIndex].current?.play();
		}

		await vi.waitFor(
			() => {
				for (const [caseIndex, {from}] of keepAliveCases.entries()) {
					expect(
						playerRefs[caseIndex].current?.getCurrentFrame(),
						`playing frame ${caseIndex}`,
					).toBeGreaterThan(from + 5);
				}
			},
			{timeout: 5000},
		);
	} finally {
		root.unmount();
		container.remove();
	}
}, 15000);
