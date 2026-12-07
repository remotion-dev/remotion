import {Player, type PlayerRef} from '@remotion/player';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Internals, Sequence} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {Audio} from '../audio/audio';

test('replaces queued audio after a suspension re-anchors a stationary Player', async () => {
	const createdNodes: {
		node: AudioBufferSourceNode;
		start: ReturnType<typeof vi.spyOn>;
		stop: ReturnType<typeof vi.spyOn>;
	}[] = [];
	const originalCreateBufferSource = AudioContext.prototype.createBufferSource;
	const createBufferSourceSpy = vi
		.spyOn(AudioContext.prototype, 'createBufferSource')
		.mockImplementation(function (this: AudioContext) {
			const node = originalCreateBufferSource.call(this);
			createdNodes.push({
				node,
				start: vi.spyOn(node, 'start'),
				stop: vi.spyOn(node, 'stop'),
			});
			return node;
		});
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
		await vi.waitFor(
			() => {
				expect(
					createdNodes.filter(({node}) => node.buffer !== null).length,
				).toBeGreaterThan(5);
			},
			{timeout: 10000},
		);
		if (!audioContext) throw new Error('Audio context did not initialize');
		const context: AudioContext = audioContext;
		const oldNodes = createdNodes.filter(({node}) => node.buffer !== null);
		const oldNodeCount = createdNodes.length;
		// Control only the browser clock/state: reproduce suspension after the
		// audio clock advanced beyond the frozen composition frame.
		vi.spyOn(context, 'currentTime', 'get').mockReturnValue(0.25);
		vi.spyOn(context, 'state', 'get').mockReturnValue('suspended');
		context.dispatchEvent(new Event('statechange'));
		await vi.waitFor(() => {
			for (const {start, stop} of oldNodes) {
				if (start.mock.calls.length > 0) expect(stop).toHaveBeenCalledWith();
				else expect(stop).not.toHaveBeenCalled();
			}

			const replacements = createdNodes
				.slice(oldNodeCount)
				.filter(({node}) => node.buffer !== null);
			expect(replacements.length).toBeGreaterThan(5);
		});
		expect(playerRef.current?.getCurrentFrame()).toBe(0);
		expect(playerRef.current?.isPlaying()).toBe(false);
		// Suspended contexts retain the replacement start commands until play.
		playerRef.current?.play();
		await vi.waitFor(() => {
			const replacements = createdNodes
				.slice(oldNodeCount)
				.filter(({node}) => node.buffer !== null);
			expect(replacements[0].start.mock.calls[0]?.[0]).toBeCloseTo(0.25, 4);
		});
	} finally {
		root.unmount();
		container.remove();
		createBufferSourceSpy.mockRestore();
		vi.restoreAllMocks();
	}
}, 15000);

test('paused seeks unschedule unstarted nodes while playing cleanup still stops started nodes', async () => {
	const nodes: {
		node: AudioBufferSourceNode;
		start: ReturnType<typeof vi.spyOn>;
		stop: ReturnType<typeof vi.spyOn>;
	}[] = [];
	const {createBufferSource} = AudioContext.prototype;
	const spy = vi
		.spyOn(AudioContext.prototype, 'createBufferSource')
		.mockImplementation(function (this: AudioContext) {
			const node = createBufferSource.call(this);
			nodes.push({
				node,
				start: vi.spyOn(node, 'start'),
				stop: vi.spyOn(node, 'stop'),
			});
			return node;
		});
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
		await vi.waitFor(() =>
			expect(
				nodes.filter(({node}) => node.buffer !== null).length,
			).toBeGreaterThan(5),
		);
		const pending = nodes.filter(({node}) => node.buffer !== null);
		expect(pending.every(({start}) => start.mock.calls.length === 0)).toBe(
			true,
		);
		const beforeSeek = nodes.length;
		playerRef.current!.seekTo(30);
		await vi.waitFor(() =>
			expect(
				nodes.slice(beforeSeek).filter(({node}) => node.buffer !== null).length,
			).toBeGreaterThan(5),
		);
		for (const {stop} of pending) expect(stop).not.toHaveBeenCalled();
		playerRef.current!.play();
		await vi.waitFor(() =>
			expect(
				nodes.some(
					({node, start}) =>
						node.buffer !== null && start.mock.calls.length > 0,
				),
			).toBe(true),
		);
		const started = nodes.filter(
			({node, start}) => node.buffer !== null && start.mock.calls.length > 0,
		);
		root.unmount();
		await vi.waitFor(() => {
			for (const {stop} of started) expect(stop).toHaveBeenCalledWith();
		});
		for (const {node, start, stop} of nodes) {
			if (node.buffer !== null && start.mock.calls.length === 0)
				expect(stop).not.toHaveBeenCalled();
		}
	} finally {
		if (container.hasChildNodes()) root.unmount();
		container.remove();
		spy.mockRestore();
		vi.restoreAllMocks();
	}
});

const keepAliveCases = [
	{from: 0, playbackRate: 1},
	{from: 90, playbackRate: 1},
	{from: 90, playbackRate: 0.01},
] as const;

test('keep-alive bounds paused audio at multiple offsets and rates without blocking playback', async () => {
	const nodes = new Map<AudioContext, AudioBufferSourceNode[]>();
	const originalCreateBufferSource = AudioContext.prototype.createBufferSource;
	const createBufferSourceSpy = vi
		.spyOn(AudioContext.prototype, 'createBufferSource')
		.mockImplementation(function (this: AudioContext) {
			const node = originalCreateBufferSource.call(this);
			const contextNodes = nodes.get(this) ?? [];
			contextNodes.push(node);
			nodes.set(this, contextNodes);
			return node;
		});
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
					(nodes.get(audioContext!) ?? []).reduce(
						(sum, node) => sum + (node.buffer?.duration ?? 0),
						0,
					),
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
			const decodedBuffers = new Set(
				(nodes.get(contexts[caseIndex]) ?? []).map((node) => node.buffer),
			);
			const decodedDuration = [...decodedBuffers].reduce(
				(sum, buffer) => sum + (buffer?.duration ?? 0),
				0,
			);
			// The final decoded chunk can straddle the two-second boundary.
			expect(decodedDuration).toBeGreaterThanOrEqual(
				Math.max(1.9 * playbackRate, 0.1),
			);
			expect(decodedDuration).toBeLessThan(Math.max(2.2 * playbackRate, 0.2));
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
		createBufferSourceSpy.mockRestore();
	}
}, 15000);
