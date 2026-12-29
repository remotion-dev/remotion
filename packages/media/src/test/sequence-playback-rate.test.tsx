import {Player, type PlayerRef} from '@remotion/player';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {
	Freeze,
	Internals,
	Sequence,
	type TRenderAsset,
	useCurrentFrame,
} from 'remotion';
import {assert, expect, test, vi} from 'vitest';
import {extractAudio} from '../audio-extraction/extract-audio';
import {Audio} from '../audio/audio';
import {getMaxVideoCacheSize, globalMediaCache} from '../caches';
import {Video} from '../video/video';

test('nested Sequence rates keep decoded video, looping, and scheduled audio in sync', async () => {
	const trimmedSrc = new URL(
		'../../../example/public/vp8-vorbis.webm',
		import.meta.url,
	).href;
	const createdNodes: AudioBufferSourceNode[] = [];
	const {createBufferSource} = AudioContext.prototype;
	const audioSpy = vi
		.spyOn(AudioContext.prototype, 'createBufferSource')
		.mockImplementation(function (this: AudioContext) {
			const node = createBufferSource.call(this);
			createdNodes.push(node);
			return node;
		});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = React.createRef<PlayerRef>();
	let nestedDraws = 0;
	let referenceDraws = 0;
	let trimmedDraws = 0;
	let trimmedReferenceDraws = 0;

	const Composition: React.FC = () => {
		const frame = useCurrentFrame();
		const sourceFrame = 12 + (((frame - 18) * 1.3125) % 27);
		return (
			<>
				<Sequence from={10} playbackRate={2} trimBefore={12}>
					<Sequence from={8} playbackRate={0.75} trimBefore={3}>
						<Sequence from={6} playbackRate={1.25}>
							<Video
								src="/bigbuckbunny.mp4"
								playbackRate={0.7}
								from={15}
								durationInFrames={4000}
								trimBefore={12}
								trimAfter={39}
								loop
								muted
								data-testid="nested-video"
								onVideoFrame={() => nestedDraws++}
							/>
							<Audio
								src="/bigbuckbunny.mp4"
								playbackRate={0.7}
								from={15}
								durationInFrames={4000}
								trimBefore={12}
								trimAfter={39}
								loop
							/>
						</Sequence>
					</Sequence>
				</Sequence>
				<Freeze frame={sourceFrame}>
					<Video
						src="/bigbuckbunny.mp4"
						muted
						data-testid="reference-video"
						onVideoFrame={() => referenceDraws++}
					/>
				</Freeze>
				<Sequence
					from={30}
					trimBefore={75}
					playbackRate={2}
					durationInFrames={90}
				>
					<Video
						src={trimmedSrc}
						playbackRate={0.7}
						trimBefore={197}
						trimAfter={224}
						loop
						muted
						data-testid="trimmed-video"
						onVideoFrame={() => trimmedDraws++}
					/>
				</Sequence>
				{frame >= 30 && frame < 75 ? (
					<Freeze frame={197 + ((((frame - 30) * 2 + 75) * 0.7) % 27)}>
						<Video
							src={trimmedSrc}
							muted
							data-testid="trimmed-reference"
							onVideoFrame={() => trimmedReferenceDraws++}
						/>
					</Freeze>
				) : null}
			</>
		);
	};

	try {
		root.render(
			<Player
				ref={playerRef}
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={2100}
				fps={30}
				initialFrame={18}
				playbackRate={0.5}
				inputProps={{}}
			/>,
		);

		await expect.poll(() => nestedDraws, {timeout: 10_000}).toBeGreaterThan(0);
		await expect
			.poll(() => referenceDraws, {timeout: 10_000})
			.toBeGreaterThan(0);
		await expect
			.poll(() => createdNodes.filter((node) => node.buffer !== null).length, {
				timeout: 10_000,
			})
			.toBeGreaterThan(0);
		for (const node of createdNodes.filter(
			(source) => source.buffer !== null,
		)) {
			expect(node.playbackRate.value).toBeCloseTo(0.65625);
		}

		for (const frame of [
			18, 37, 38, 39, 50, 58, 59, 60, 78, 79, 80, 99, 100, 101, 1889, 1890,
			1891, 59, 38,
		]) {
			if (frame !== 18) {
				const previousNestedDraws = nestedDraws;
				const previousReferenceDraws = referenceDraws;
				const previousTrimmedDraws = trimmedDraws;
				const previousTrimmedReferenceDraws = trimmedReferenceDraws;
				playerRef.current!.seekTo(frame);
				await expect
					.poll(() => nestedDraws, {
						timeout: 10_000,
						message: `nested video at frame ${frame}`,
					})
					.toBeGreaterThan(previousNestedDraws);
				await expect
					.poll(() => referenceDraws, {timeout: 10_000})
					.toBeGreaterThan(previousReferenceDraws);
				if (frame >= 30 && frame < 75) {
					await expect
						.poll(() => trimmedDraws, {timeout: 10_000})
						.toBeGreaterThan(previousTrimmedDraws);
					await expect
						.poll(() => trimmedReferenceDraws, {timeout: 10_000})
						.toBeGreaterThan(previousTrimmedReferenceDraws);
				}
			}

			const nested = container.querySelector<HTMLCanvasElement>(
				'[data-testid="nested-video"]',
			)!;
			const reference = container.querySelector<HTMLCanvasElement>(
				'[data-testid="reference-video"]',
			)!;
			expect(nested.width).toBeGreaterThan(0);
			// Decode both through the public component and compare the actual drawn pixels.
			expect(
				nested.toDataURL() === reference.toDataURL(),
				`nested video must match source frame at composition frame ${frame}`,
			).toBe(true);
			if (frame >= 30 && frame < 75) {
				const trimmed = container.querySelector<HTMLCanvasElement>(
					'[data-testid="trimmed-video"]',
				)!;
				const trimmedReference = container.querySelector<HTMLCanvasElement>(
					'[data-testid="trimmed-reference"]',
				)!;
				expect(
					trimmed.toDataURL() === trimmedReference.toDataURL(),
					`ancestor trim must match source frame at composition frame ${frame}`,
				).toBe(true);
			}
		}
	} finally {
		root.unmount();
		container.remove();
		audioSpy.mockRestore();
	}
}, 30_000);

type CollectAssetsRef = {collectAssets: () => TRenderAsset[]};

const waitForAssets = async (
	ref: React.RefObject<CollectAssetsRef | null>,
	count: number,
) => {
	const assets: TRenderAsset[] = [];
	await expect
		.poll(
			() => {
				if (ref.current) {
					assets.push(...ref.current.collectAssets());
				}

				return assets;
			},
			{timeout: 5000},
		)
		.toHaveLength(count);
	return assets;
};

test('client rendering resamples nested Sequence media at the combined rate', async () => {
	const environment = {
		isRendering: true,
		isClientSideRendering: true,
		isPlayer: false,
		isStudio: false,
		isReadOnlyStudio: false,
	};
	const originalAudioEnabled = window.remotion_audioEnabled;
	const originalVideoEnabled = window.remotion_videoEnabled;
	window.remotion_audioEnabled = true;
	window.remotion_videoEnabled = true;
	const collectAssets = React.createRef<CollectAssetsRef>();

	const Composition: React.FC = () => (
		<Internals.RemotionEnvironmentContext.Provider value={environment}>
			<Internals.RenderAssetManagerProvider collectAssets={collectAssets}>
				<Sequence from={10} playbackRate={2} trimBefore={24}>
					<Sequence from={12} playbackRate={0.75}>
						<Audio src="/bigbuckbunny.mp4" playbackRate={0.5} trimBefore={15} />
						<Video
							src="/bigbuckbunny.mp4"
							playbackRate={0.5}
							trimBefore={15}
							data-testid="rendered-nested"
						/>
					</Sequence>
					{/* On the flat part of this ramp, 2 × 0.625 × 0.6 is also
					    0.75. Crossing a local frame must not change the samples. */}
					<Sequence from={12} playbackRate={0.625}>
						<Audio
							src="/bigbuckbunny.mp4"
							playbackRate={(f) => (f < 30 ? 0.6 : 1)}
							trimBefore={15}
						/>
					</Sequence>
				</Sequence>
				<Audio
					src="/bigbuckbunny.mp4"
					from={4}
					playbackRate={0.75}
					trimBefore={15}
				/>
				<Video
					src="/bigbuckbunny.mp4"
					from={4}
					playbackRate={0.75}
					trimBefore={15}
					muted
					data-testid="rendered-reference"
				/>
			</Internals.RenderAssetManagerProvider>
		</Internals.RemotionEnvironmentContext.Provider>
	);
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = React.createRef<PlayerRef>();
	try {
		root.render(
			<Player
				ref={playerRef}
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={150}
				fps={30}
				sampleRate={48000}
				initialFrame={25}
				inputProps={{}}
			/>,
		);
		for (const frame of [25, 26]) {
			if (frame !== 25) {
				playerRef.current!.seekTo(frame);
			}

			const assets = await waitForAssets(collectAssets, 4);
			expect(assets.map((asset) => asset.frame)).toEqual([
				frame,
				frame,
				frame,
				frame,
			]);
			const audioAssets = assets.filter(
				(asset) => asset.type === 'inline-audio',
			);
			expect(audioAssets).toHaveLength(4);
			for (const asset of audioAssets) {
				// Codec sample boundaries may add one stereo sample when resampling.
				expect(Math.abs(asset.audio.length - 3200)).toBeLessThanOrEqual(2);
				expect(
					Math.abs(
						asset.timestamp - (1.025 + (frame - 25) * 0.025) * 1_000_000,
					),
				).toBeLessThanOrEqual(25);
				expect(asset.audio).toEqual(audioAssets[0].audio);
				expect(asset.audio.some((sample) => sample !== 0)).toBe(true);
			}

			const nested = container.querySelector<HTMLCanvasElement>(
				'[data-testid="rendered-nested"]',
			)!;
			const reference = container.querySelector<HTMLCanvasElement>(
				'[data-testid="rendered-reference"]',
			)!;
			await expect
				.poll(
					() =>
						nested.width > 0 && nested.toDataURL() === reference.toDataURL(),
				)
				.toBe(true);
		}
	} finally {
		root.unmount();
		container.remove();
		window.remotion_audioEnabled = originalAudioEnabled;
		window.remotion_videoEnabled = originalVideoEnabled;
	}
});

test('client rendering reads the next trimmed audio loop within a frame', async () => {
	const src = new URL('../../../remotion-media/ding.wav', import.meta.url).href;
	const environment = {
		isRendering: true,
		isClientSideRendering: true,
		isPlayer: false,
		isStudio: false,
		isReadOnlyStudio: false,
	};
	const originalAudioEnabled = window.remotion_audioEnabled;
	window.remotion_audioEnabled = true;
	const collectAssets = React.createRef<CollectAssetsRef>();

	const Composition: React.FC = () => (
		<Internals.RemotionEnvironmentContext.Provider value={environment}>
			<Internals.RenderAssetManagerProvider collectAssets={collectAssets}>
				{/* Frame 15 reads source frames 34–35, then wraps to 4–5. */}
				<Audio src={src} trimBefore={4} trimAfter={35} playbackRate={2} loop />
			</Internals.RenderAssetManagerProvider>
		</Internals.RemotionEnvironmentContext.Provider>
	);
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		root.render(
			<Player
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={60}
				fps={30}
				sampleRate={48000}
				initialFrame={15}
				inputProps={{}}
			/>,
		);
		const assets = await waitForAssets(collectAssets, 1);
		const asset = assets.find((item) => item.type === 'inline-audio');
		assert(asset);

		const referenceOptions = {
			sampleRate: 48000,
			src,
			audioStreamIndex: 0,
			durationInSeconds: 1 / 60,
			playbackRate: 2,
			fps: 30,
			logLevel: 'info' as const,
			loop: false,
			trimBefore: undefined,
			trimAfter: undefined,
			maxCacheSize: getMaxVideoCacheSize('info'),
			credentials: undefined,
			mediaCache: globalMediaCache,
		};
		const beforeWrap = await extractAudio({
			...referenceOptions,
			sourceTimeInSeconds: 34 / 30,
		});
		const afterWrap = await extractAudio({
			...referenceOptions,
			sourceTimeInSeconds: 4 / 30,
		});
		assert(typeof beforeWrap === 'object' && beforeWrap.data);
		assert(typeof afterWrap === 'object' && afterWrap.data);

		const output = new Int16Array(asset.audio);
		const firstHalfLength = beforeWrap.data.data.length;
		expect(output.length).toBe(firstHalfLength + afterWrap.data.data.length);
		const expected = new Int16Array(output.length);
		expected.set(beforeWrap.data.data);
		expected.set(afterWrap.data.data, firstHalfLength);
		let maximumError = 0;
		for (let i = 0; i < output.length; i++) {
			maximumError = Math.max(maximumError, Math.abs(output[i] - expected[i]));
		}

		expect(maximumError).toBeLessThanOrEqual(2);
		expect(afterWrap.data.data.some((sample) => sample !== 0)).toBe(true);
	} finally {
		root.unmount();
		container.remove();
		window.remotion_audioEnabled = originalAudioEnabled;
	}
});

test('trimmed loop volume matches live playback for repeat and extend', async () => {
	const environment = {
		isRendering: false,
		isClientSideRendering: false,
		isPlayer: false,
		isStudio: true,
		isReadOnlyStudio: false,
	};
	let sequences: ReturnType<typeof Internals.useSequenceManagerSequences> = [];
	const observedFrames = {repeat: -1, extend: -1};
	const repeatVolume = (frame: number) => {
		observedFrames.repeat = frame;
		return 0.25 + frame / 200;
	};

	const extendVolume = (frame: number) => {
		observedFrames.extend = frame;
		return 0.25 + frame / 200;
	};

	const ObserveSequences: React.FC = () => {
		sequences = Internals.useSequenceManagerSequences();
		return null;
	};

	let videoDraws = 0;
	const Composition: React.FC = () => (
		<Internals.RemotionEnvironmentContext.Provider value={environment}>
			<Internals.SequenceManagerProvider>
				<Internals.SequenceRegistrationContext.Provider value>
					<Sequence
						from={10}
						playbackRate={2}
						trimBefore={75}
						durationInFrames={60}
					>
						<Audio
							src="/bigbuckbunny.mp4"
							from={5}
							durationInFrames={130}
							trimBefore={12}
							trimAfter={39}
							playbackRate={0.7}
							loop
							name="repeat audio"
							volume={repeatVolume}
						/>
						<Video
							src="/bigbuckbunny.mp4"
							from={5}
							durationInFrames={130}
							trimBefore={12}
							trimAfter={39}
							playbackRate={0.7}
							loop
							name="extend video"
							volume={extendVolume}
							loopVolumeCurveBehavior="extend"
							muted
							onVideoFrame={() => videoDraws++}
						/>
					</Sequence>
					<ObserveSequences />
				</Internals.SequenceRegistrationContext.Provider>
			</Internals.SequenceManagerProvider>
		</Internals.RemotionEnvironmentContext.Provider>
	);
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = React.createRef<PlayerRef>();
	try {
		root.render(
			<Player
				ref={playerRef}
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={150}
				fps={30}
				initialFrame={10}
				inputProps={{}}
			/>,
		);
		await expect.poll(() => videoDraws).toBeGreaterThan(0);
		await expect
			.poll(
				() =>
					sequences.filter(
						(sequence) =>
							sequence.type === 'audio' || sequence.type === 'video',
					).length,
			)
			.toBe(2);
		for (const behavior of ['repeat', 'extend'] as const) {
			const sequence = sequences.find(
				(item) =>
					item.displayName ===
					`${behavior} ${behavior === 'repeat' ? 'audio' : 'video'}`,
			)!;
			assert(sequence.type === 'audio' || sequence.type === 'video');
			expect(sequence).not.toHaveProperty('volume');
		}

		for (const frame of [11, 13, 14, 20, 33, 38, 14]) {
			const previousDraws = videoDraws;
			playerRef.current!.seekTo(frame);
			await expect.poll(() => videoDraws).toBeGreaterThan(previousDraws);
			expect(observedFrames.extend).toBeCloseTo((frame - 10) * 2);
			expect(observedFrames.repeat).toBeCloseTo(
				Math.min((frame - 10) * 2, (70 + (frame - 10) * 2) % (27 / 0.7)),
			);
		}
	} finally {
		root.unmount();
		container.remove();
	}
});

test('seeking across a speed ramp shows the correct source pixels and callback frame on both loop clocks', async () => {
	const src = '/bigbuckbunny.mp4';
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const ref = React.createRef<PlayerRef>();
	const draws = [0, 0, 0, 0];
	const volumes = [0, 0];
	const pitches = [0, 0];
	const Composition = () => {
		const frame = useCurrentFrame();
		return (['repeat', 'extend'] as const).map((behavior, i) => {
			// Three frames at 1x and three at 2x cover the nine kept frames.
			const elapsed = behavior === 'repeat' ? frame % 6 : frame;
			const distance = elapsed <= 3 ? elapsed : 3 + (elapsed - 3) * 2;
			return (
				<React.Fragment key={behavior}>
					<Video
						src={src}
						loop
						trimBefore={30}
						durationInFrames={9}
						muted
						loopBehavior={behavior}
						playbackRate={(f) => (f < 3 ? 1 : 2)}
						volume={(f) => {
							volumes[i] = f;
							return 1;
						}}
						toneFrequency={(f) => {
							pitches[i] = f;
							return 1;
						}}
						data-testid={behavior}
						onVideoFrame={() => draws[2 * i]++}
					/>
					<Freeze frame={30 + (distance % 9)}>
						<Video
							src={src}
							muted
							data-testid={behavior + '-source'}
							onVideoFrame={() => draws[2 * i + 1]++}
						/>
					</Freeze>
				</React.Fragment>
			);
		});
	};

	try {
		root.render(
			<Player
				ref={ref}
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={60}
				fps={30}
			/>,
		);
		await expect.poll(() => draws.every((n) => n > 0)).toBe(true);
		for (const frame of [5, 6, 7, 14, 3, 24, 2]) {
			const before = [...draws];
			ref.current!.seekTo(frame);
			await expect
				.poll(() => draws.every((n, i) => n > before[i]), {
					message: 'Draw at frame ' + frame,
					timeout: 10000,
				})
				.toBe(true);
			for (const behavior of ['repeat', 'extend']) {
				const pixels = (name: string) =>
					container
						.querySelector<HTMLCanvasElement>('[data-testid="' + name + '"]')!
						.toDataURL();
				expect(
					pixels(behavior) === pixels(behavior + '-source'),
					behavior + ' at ' + frame,
				).toBe(true);
			}

			expect(volumes).toEqual([frame % 6, frame]);
			expect(pitches).toEqual(volumes);
		}
	} finally {
		root.unmount();
		container.remove();
	}
}, 30000);

test('Studio registers the frozen frame shown by a ramp that first wraps on a later pass', async () => {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const ref = React.createRef<PlayerRef>();
	let sequences: ReturnType<typeof Internals.useSequenceManagerSequences> = [];
	const ObserveSequences = () => {
		sequences = Internals.useSequenceManagerSequences();
		return null;
	};

	const draws = [0, 0];
	const src = '/bigbuckbunny.mp4';
	const Composition = () => (
		<Internals.SequenceManagerProvider>
			<Internals.SequenceRegistrationContext.Provider value>
				<Sequence durationInFrames={8} loop>
					<Video
						src={src}
						name="ramp"
						trimBefore={30}
						durationInFrames={6}
						playbackRate={(f) => (f < 8 ? 0.5 : 2)}
						loopBehavior="extend"
						loop
						freeze={7}
						muted
						data-testid="ramp"
						onVideoFrame={() => draws[0]++}
					/>
				</Sequence>
				<Video
					src={src}
					freeze={32}
					muted
					data-testid="reference"
					onVideoFrame={() => draws[1]++}
				/>
				<ObserveSequences />
			</Internals.SequenceRegistrationContext.Provider>
		</Internals.SequenceManagerProvider>
	);
	try {
		root.render(
			<Player
				ref={ref}
				acknowledgeRemotionLicense
				component={Composition}
				compositionHeight={720}
				compositionWidth={1280}
				durationInFrames={48}
				initialFrame={11}
				fps={30}
			/>,
		);
		await expect.poll(() => draws.every((n) => n > 0)).toBe(true);
		const pixels = (id: string) =>
			container
				.querySelector<HTMLCanvasElement>('[data-testid="' + id + '"]')!
				.toDataURL();
		// The first pass covers four frames. In the next pass frame 7
		// has advanced by 14, reaching frame 2 of the six-frame source.
		expect(pixels('ramp') === pixels('reference')).toBe(true);
		const registered = () => {
			const item = sequences.find(
				(sequence) => sequence.displayName === 'ramp',
			);
			assert(item?.type === 'video');
			return item;
		};

		expect(registered().loopDisplay?.sourceDurationInFrames).toBe(6);
		expect(registered().frozenMediaFrame).toBe(32);
		ref.current!.seekTo(3);
		await expect.poll(() => registered().frozenMediaFrame).toBe(33.5);
		ref.current!.seekTo(20);
		await expect.poll(() => registered().frozenMediaFrame).toBe(32);
	} finally {
		root.unmount();
		container.remove();
	}
});
