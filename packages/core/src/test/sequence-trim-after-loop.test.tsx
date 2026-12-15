import {afterEach, expect, test} from 'bun:test';
import {cleanup, render} from '@testing-library/react';
import type {ReactNode} from 'react';
import {AbsoluteFill} from '../AbsoluteFill.js';
import {useFrameForVolumeProp} from '../audio/use-audio-frame.js';
import {Interactive} from '../Interactive.js';
import {Loop} from '../loop/index.js';
import {Sequence} from '../Sequence.js';
import {Series} from '../series/index.js';
import {useCurrentFrame} from '../use-current-frame.js';
import {useVideoConfig} from '../use-video-config.js';
import {WrapSequenceContext} from './wrap-sequence-context.js';

afterEach(cleanup);

const Clock = ({label}: {readonly label: string}) => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	const loop = Loop.useLoop();
	const format = (value: number) => Number(value.toFixed(10));

	return (
		<div>{`${label}: frame ${format(frame)}, duration ${format(
			durationInFrames,
		)}, iteration ${loop?.iteration ?? 'none'}, period ${
			loop ? format(loop.durationInFrames) : 'none'
		}`}</div>
	);
};

const renderFrame = ({
	frame,
	children,
	compositionDurationInFrames = 100,
}: {
	readonly frame: number;
	readonly children: ReactNode;
	readonly compositionDurationInFrames?: number;
}) => {
	return (
		<WrapSequenceContext
			currentFrame={frame}
			compositionDurationInFrames={compositionDurationInFrames}
		>
			{children}
		</WrapSequenceContext>
	);
};

test('durationInFrames reports the nearest authored length through nested sequences and wrappers', () => {
	const content = (durationInFrames: number) => (
		<Sequence
			layout="none"
			from={5}
			trimBefore={10}
			playbackRate={2}
			durationInFrames={durationInFrames}
		>
			<Sequence layout="none" durationInFrames={Infinity}>
				<AbsoluteFill>
					<Interactive.Div>
						<Clock label="clock" />
					</Interactive.Div>
				</AbsoluteFill>
			</Sequence>
		</Sequence>
	);
	const view = render(renderFrame({frame: 4, children: content(8)}));

	expect(view.container.textContent).toBe('');
	view.rerender(renderFrame({frame: 5, children: content(8)}));
	expect(view.container.textContent).toBe(
		'clock: frame 10, duration 8, iteration none, period none',
	);
	view.rerender(renderFrame({frame: 8, children: content(8)}));
	expect(view.container.textContent).toBe(
		'clock: frame 16, duration 8, iteration none, period none',
	);
	view.rerender(renderFrame({frame: 9, children: content(8)}));
	expect(view.container.textContent).toBe('');

	view.rerender(renderFrame({frame: 5, children: content(2)}));
	expect(view.container.textContent).toBe(
		'clock: frame 10, duration 2, iteration none, period none',
	);
	view.rerender(renderFrame({frame: 6, children: content(2)}));
	expect(view.container.textContent).toBe('');
});

test('loop repeats durationInFrames and exposes a partial final iteration', () => {
	const content = (
		<Sequence layout="none" from={3} durationInFrames={8}>
			<Sequence
				layout="none"
				trimBefore={10}
				playbackRate={2}
				durationInFrames={6}
				loop
			>
				<Clock label="clock" />
			</Sequence>
		</Sequence>
	);
	const view = render(renderFrame({frame: 2, children: content}));

	expect(view.container.textContent).toBe('');
	for (const [frame, expected] of [
		[3, 'clock: frame 10, duration 6, iteration 0, period 6'],
		[5, 'clock: frame 14, duration 6, iteration 0, period 6'],
		[6, 'clock: frame 10, duration 6, iteration 1, period 6'],
		[9, 'clock: frame 10, duration 6, iteration 2, period 6'],
		[10, 'clock: frame 12, duration 6, iteration 2, period 6'],
	] as const) {
		view.rerender(renderFrame({frame, children: content}));
		expect(view.container.textContent).toBe(expected);
	}

	view.rerender(renderFrame({frame: 5, children: content}));
	expect(view.container.textContent).toBe(
		'clock: frame 14, duration 6, iteration 0, period 6',
	);
	view.rerender(renderFrame({frame: 11, children: content}));
	expect(view.container.textContent).toBe('');
});

test('loop respects nested playback rates and a parent cutting an iteration short', () => {
	const fractionalBoundary = (
		<Sequence layout="none" playbackRate={0.3} durationInFrames={20}>
			<Sequence layout="none" durationInFrames={1} loop>
				<Clock label="fractional" />
			</Sequence>
		</Sequence>
	);
	const view = render(renderFrame({frame: 10, children: fractionalBoundary}));
	expect(view.container.textContent).toBe(
		'fractional: frame 0, duration 1, iteration 3, period 1',
	);

	const parentCutoff = (
		<Sequence layout="none" durationInFrames={7}>
			<Sequence layout="none" durationInFrames={4} loop>
				<Clock label="cutoff" />
			</Sequence>
		</Sequence>
	);
	view.unmount();
	const cutoffView = render(renderFrame({frame: 6, children: parentCutoff}));
	expect(cutoffView.container.textContent).toBe(
		'cutoff: frame 2, duration 4, iteration 1, period 4',
	);
	cutoffView.rerender(renderFrame({frame: 7, children: parentCutoff}));
	expect(cutoffView.container.textContent).toBe('');
});

test('a frame read outside a looping Sequence keeps the parent clock', () => {
	const ParentClock = () => {
		const frame = useCurrentFrame();
		return (
			<Sequence layout="none" durationInFrames={20} loop>
				<div>parent frame {frame}</div>
			</Sequence>
		);
	};

	const content = <ParentClock />;
	const view = render(renderFrame({frame: 5, children: content}));

	expect(view.getByText('parent frame 5')).toBeTruthy();
	view.rerender(renderFrame({frame: 25, children: content}));
	expect(view.getByText('parent frame 25')).toBeTruthy();
});

test('Sequence loop matches Loop and timed wrappers forward the props', () => {
	const content = (
		<>
			<Loop durationInFrames={5} times={3} layout="none">
				<Clock label="Loop" />
			</Loop>
			<Sequence layout="none" durationInFrames={15}>
				<Sequence layout="none" durationInFrames={5} loop>
					<Clock label="Sequence" />
				</Sequence>
			</Sequence>
			<Sequence from={2} durationInFrames={5}>
				<AbsoluteFill trimBefore={4} durationInFrames={2} loop>
					<Clock label="AbsoluteFill" />
				</AbsoluteFill>
			</Sequence>
		</>
	);
	const view = render(renderFrame({frame: 5, children: content}));
	expect(
		view.getByText('Loop: frame 0, duration 5, iteration 1, period 5'),
	).toBeTruthy();
	expect(
		view.getByText('Sequence: frame 0, duration 5, iteration 1, period 5'),
	).toBeTruthy();
	expect(
		view.getByText('AbsoluteFill: frame 5, duration 2, iteration 1, period 2'),
	).toBeTruthy();

	const series = (
		<Series>
			<Series.Sequence layout="none" durationInFrames={5}>
				<Sequence layout="none" durationInFrames={2} loop>
					<Clock label="first" />
				</Sequence>
			</Series.Sequence>
			<Series.Sequence layout="none" durationInFrames={3}>
				<Clock label="second" />
			</Series.Sequence>
		</Series>
	);
	view.rerender(renderFrame({frame: 4, children: series}));
	expect(view.container.textContent).toBe(
		'first: frame 0, duration 2, iteration 2, period 2',
	);
	view.rerender(renderFrame({frame: 5, children: series}));
	expect(view.container.textContent).toBe(
		'second: frame 0, duration 3, iteration none, period none',
	);
});

test('finite Loop counts passes in the source clock for repeat and extend ramps', () => {
	const at = (frame: number, behavior: 'repeat' | 'extend') =>
		renderFrame({
			frame,
			children: (
				<Loop
					layout="none"
					durationInFrames={3}
					times={3}
					playbackRate={(f) => (f < 2 ? 1 : 2)}
					loopBehavior={behavior}
				>
					<Clock label="loop" />
				</Loop>
			),
		});
	const view = render(at(5, 'repeat'));
	expect(view.container.textContent).toBe(
		'loop: frame 0, duration 3, iteration 2, period 3',
	);
	view.rerender(at(7, 'repeat'));
	expect(view.container.textContent).toContain('loop: frame 2,');
	view.rerender(at(8, 'repeat'));
	expect(view.container.textContent).toBe('');
	view.rerender(at(8, 'extend'));
	view.rerender(at(5, 'extend'));
	expect(view.container.textContent).toBe(
		'loop: frame 2, duration 3, iteration 2, period 3',
	);
	view.rerender(at(6, 'extend'));
	expect(view.container.textContent).toBe('');
});

test('an extended media clock counts the frames traversed inside a loop exactly once', () => {
	const CallbackFrame = () => {
		const repeat = useFrameForVolumeProp('repeat');
		const extend = useFrameForVolumeProp('extend');
		return (
			<span>
				{repeat},{extend}
			</span>
		);
	};

	const content = (frame: number) =>
		renderFrame({
			frame,
			children: (
				<Sequence playbackRate={2}>
					<Loop durationInFrames={8} playbackRate={2}>
						<Sequence playbackRate={(f) => (f < 4 ? 1 : 0.5)}>
							<CallbackFrame />
						</Sequence>
					</Loop>
				</Sequence>
			),
		});
	const view = render(content(1));
	expect(view.container.textContent).toBe('4,4');
	view.rerender(content(2));
	expect(view.container.textContent).toBe('0,6');
	view.rerender(content(5));
	expect(view.container.textContent).toBe('4,16');
});

test('timed elements extend a ramp across loops without passing timing props to the DOM', () => {
	const props = {
		loop: true,
		durationInFrames: 3,
		playbackRate: (frame: number) => (frame < 2 ? 1 : 2),
		loopBehavior: 'extend' as const,
	};
	const view = render(
		renderFrame({
			frame: 5,
			children: (
				<>
					<Interactive.Div {...props}>
						<Clock label="Interactive" />
					</Interactive.Div>
					<AbsoluteFill {...props}>
						<Clock label="Fill" />
					</AbsoluteFill>
				</>
			),
		}),
	);
	for (const label of ['Interactive', 'Fill']) {
		expect(
			view.getByText(`${label}: frame 2, duration 3, iteration 2, period 3`),
		).toBeTruthy();
	}

	expect(view.container.querySelector('[loopbehavior]')).toBeNull();
});

test('a seek in a finite loop evaluates just the visible prefix, even under a ramp', () => {
	const outer: number[] = [];
	const inner: number[] = [];
	const view = render(
		renderFrame({
			frame: 5,
			children: (
				<Sequence
					playbackRate={(frame) => {
						outer.push(frame);
						return 2;
					}}
				>
					<Loop
						durationInFrames={30}
						times={5}
						playbackRate={(frame) => {
							inner.push(frame);
							return 1;
						}}
						loopBehavior="extend"
					>
						<Clock label="loop" />
					</Loop>
				</Sequence>
			),
		}),
	);
	expect(view.container.textContent).toContain('loop: frame 10,');
	expect(outer).toHaveLength(5);
	expect(inner).toHaveLength(10);
});
