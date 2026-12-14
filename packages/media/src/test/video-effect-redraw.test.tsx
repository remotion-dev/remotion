import {Player, type PlayerRef} from '@remotion/player';
import React from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {createEffect, Freeze, Internals, useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {Video} from '../video/video';
import {findLargestCanvas, waitFor} from './player-frame-accuracy-utils';

test.each([false, true])(
	'coalesces frame/effect updates and preserves paused edits and resizing (one-frame loop: %s)',
	async (singleFrameLoop) => {
		const applications: number[] = [];
		const effect = createEffect<{frame: number; tint: number}, null>({
			type: 'redraw-regression',
			label: 'Redraw regression',
			backend: '2d',
			documentationLink: null,
			schema: {},
			calculateKey: ({frame, tint}) => `${frame}-${tint}`,
			validateParams: () => {},
			setup: () => null,
			cleanup: () => {},
			apply: ({target, width, height, params}) => {
				applications.push(params.frame);
				const ctx = target.getContext('2d')!;
				ctx.fillStyle = `rgb(${params.frame + params.tint}, ${width - 160}, 0)`;
				ctx.fillRect(0, 0, width, height);
			},
		});
		const Composition = ({
			tint,
			effectFrame,
		}: {
			readonly tint: number;
			readonly effectFrame: number | null;
		}) => {
			const frame = useCurrentFrame();
			return (
				<Video
					src="/bigbuckbunny.mp4"
					muted
					trimAfter={singleFrameLoop ? 1 : undefined}
					loop={singleFrameLoop}
					effects={[effect({frame: effectFrame ?? frame, tint})]}
					effectsOutputSize={
						effectFrame === null ? null : {width: 160 + frame * 16, height: 90}
					}
				/>
			);
		};

		const container = document.createElement('div');
		document.body.appendChild(container);
		const root = createRoot(container);
		const ref = React.createRef<PlayerRef>();
		const render = (tint: number, effectFrame: number | null = null) =>
			flushSync(() =>
				root.render(
					<Player
						ref={ref}
						component={Composition}
						inputProps={{tint, effectFrame}}
						compositionWidth={320}
						compositionHeight={180}
						durationInFrames={300}
						fps={30}
						initiallyMuted
						numberOfSharedAudioTags={0}
					/>,
				),
			);
		const pixel = () =>
			findLargestCanvas(container).getContext('2d')!.getImageData(0, 0, 1, 1)
				.data;
		try {
			render(0);
			await waitFor(() => applications.length > 0);
			for (let frame = 1; frame <= 5; frame++) {
				flushSync(() => ref.current!.seekTo(frame));
				await waitFor(() => applications.includes(frame));
				await new Promise((resolve) => setTimeout(resolve, 30));
				expect(applications.filter((value) => value === frame)).toHaveLength(1);
				expect(pixel()[0]).toBe(frame);
			}

			render(100);
			await waitFor(() => pixel()[0] === 105);
			expect(ref.current!.getCurrentFrame()).toBe(5);

			// Keep effect parameters fixed while the next frame changes only the
			// effect resolution, including when the media timestamp stays at zero.
			render(100, 5);
			await waitFor(() => pixel()[1] === 80);
			const applicationsBeforeResize = applications.length;
			flushSync(() => ref.current!.seekTo(6));
			await waitFor(() => pixel()[1] === 96);
			expect(pixel()[0]).toBe(105);
			expect(applications).toHaveLength(applicationsBeforeResize + 1);

			const applicationsBeforeSeek = applications.length;
			render(150);
			flushSync(() => ref.current!.seekTo(8));
			await waitFor(() => pixel()[0] === 158);
			expect(applications.slice(applicationsBeforeSeek)).toEqual([8]);
		} finally {
			root.unmount();
			container.remove();
		}
	},
);

test.each([
	'paused',
	'seek',
	'initial paint',
	'return seek',
	'consecutive seeks',
	'one-frame loop',
	'frozen video',
])('presents the expected video effects during %s', async (scenario) => {
	const advancing =
		scenario === 'consecutive seeks' ||
		scenario === 'one-frame loop' ||
		scenario === 'frozen video';
	type Color = 'blue' | 'red' | 'lime';
	const gates = new Map<Color, () => void>();
	const effect = createEffect<{color: Color}, null>({
		type: 'pending-video-effect',
		label: 'Pending video effect',
		backend: '2d',
		documentationLink: null,
		schema: {},
		calculateKey: ({color}) => color,
		validateParams: () => {},
		setup: () => null,
		cleanup: () => {},
		apply: ({target, width, height, params: {color}}) => {
			const ctx = target.getContext('2d')!;
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, width, height);
			if (color !== 'blue' && !gates.has(color)) {
				// Hold the same validation step used by GPU effects.
				Internals.getEffectChainLink(target)!.check = new Promise((resolve) => {
					gates.set(color, () => resolve(true));
				});
			}
		},
	});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const ref = React.createRef<PlayerRef>();
	const pixel = () =>
		Array.from(
			findLargestCanvas(container).getContext('2d')!.getImageData(0, 0, 1, 1)
				.data,
		);
	const callbacks: {color: Color; pixel: number[]}[] = [];
	const Composition = ({color}: {readonly color: Color}) => {
		const video = (
			<Video
				src="/video.mp4"
				trimAfter={scenario === 'one-frame loop' ? 1 : undefined}
				loop={scenario === 'one-frame loop'}
				muted
				effects={[effect({color})]}
				onVideoFrame={() => callbacks.push({color, pixel: pixel()})}
			/>
		);
		return scenario === 'frozen video' ? (
			<Freeze frame={0}>{video}</Freeze>
		) : (
			video
		);
	};

	const render = (color: Color) =>
		flushSync(() => {
			if (color !== 'blue' && advancing) {
				ref.current!.seekTo(color === 'red' ? 2 : 5);
			} else if (color === 'red' && scenario === 'return seek') {
				ref.current!.seekTo(1);
			} else if (color === 'lime' && scenario === 'seek') {
				ref.current!.seekTo(5);
			}

			root.render(
				<Player
					ref={ref}
					component={Composition}
					inputProps={{color}}
					compositionWidth={320}
					compositionHeight={180}
					durationInFrames={30}
					fps={30}
					initiallyMuted
					numberOfSharedAudioTags={0}
				/>,
			);
		});
	try {
		if (scenario !== 'initial paint') {
			render('blue');
			await waitFor(() => callbacks.length > 0);
			expect(pixel()).toEqual([0, 0, 255, 255]);
			callbacks.length = 0;
		}

		render('red');
		await waitFor(() => gates.has('red'));
		const held = pixel();
		render('lime');
		gates.get('red')!();
		await waitFor(() => gates.has('lime'));
		if (advancing) {
			// A slow decoded frame still presents while scrubbing forward.
			expect(pixel()).toEqual([255, 0, 0, 255]);
			expect(callbacks.map((callback) => callback.pixel)).toEqual([
				[255, 0, 0, 255],
			]);
			callbacks.length = 0;
		} else {
			expect(pixel()).toEqual(held);
			expect(callbacks).toEqual([]);
		}

		gates.get('lime')!();
		await waitFor(() => callbacks.length > 0);
		expect(pixel()).toEqual([0, 255, 0, 255]);
		expect(callbacks).toEqual([{color: 'lime', pixel: [0, 255, 0, 255]}]);
		if (scenario === 'return seek') {
			callbacks.length = 0;
			flushSync(() => ref.current!.seekTo(0));
			await waitFor(() => callbacks.length > 0);
		}
	} finally {
		for (const release of gates.values()) release();
		const canvas = container.querySelector('canvas');
		root.unmount();
		container.remove();
		if (scenario === 'initial paint' && canvas) {
			expect(canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data[3]).toBe(0);
		}
	}
});
