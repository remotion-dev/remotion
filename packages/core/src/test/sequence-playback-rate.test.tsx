import {afterEach, expect, spyOn, test} from 'bun:test';
import {cleanup, render} from '@testing-library/react';
import type {ReactNode} from 'react';
import {CommittedMetadataInternals} from '../committed-metadata.js';
import type {TSequence} from '../CompositionManager.js';
import {Freeze} from '../freeze.js';
import {Internals} from '../internals.js';
import * as crop from '../sequence-crop.js';
import {Sequence} from '../Sequence.js';
import {SequenceRegistrationContext} from '../SequenceManager.js';
import {useCurrentFrame} from '../use-current-frame.js';
import {useVideoConfig} from '../use-video-config.js';
import {
	ObserveSequenceRegistrations,
	WrapSequenceContext,
} from './wrap-sequence-context.js';

afterEach(cleanup);

const Clock = () => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	return (
		<div>
			Frame {frame}, duration {durationInFrames}
		</div>
	);
};

test('nested rates scale child clocks, trims and durations within parent-frame windows', () => {
	const content = (frame: number) => (
		<WrapSequenceContext currentFrame={frame} compositionDurationInFrames={120}>
			<Sequence from={30} durationInFrames={40} playbackRate={2}>
				<Sequence
					from={10}
					durationInFrames={20}
					playbackRate={0.5}
					trimBefore={3}
				>
					<Clock />
				</Sequence>
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(34));
	expect(view.container.textContent).toBe('');
	view.rerender(content(35));
	expect(view.getByText('Frame 3, duration 20')).toBeTruthy();
	view.rerender(content(44));
	expect(view.getByText('Frame 12, duration 20')).toBeTruthy();
	view.rerender(content(50));
	expect(view.container.textContent).toBe('');
});

test('slow sequences retain fractional child frames and freeze in the child clock', () => {
	const content = (frame: number, frozen: boolean) => (
		<WrapSequenceContext currentFrame={frame}>
			<Sequence
				from={10}
				durationInFrames={20}
				playbackRate={0.5}
				trimBefore={4}
			>
				{frozen ? (
					<Freeze frame={6}>
						<Clock />
					</Freeze>
				) : (
					<Clock />
				)}
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(11, false));
	expect(view.getByText('Frame 4.5, duration 20')).toBeTruthy();
	view.rerender(content(20, true));
	expect(view.getByText('Frame 6, duration 20')).toBeTruthy();
	view.rerender(content(49, true));
	expect(view.getByText('Frame 6, duration 20')).toBeTruthy();
	view.rerender(content(50, true));
	expect(view.container.textContent).toBe('');
});

test('parent-evaluated animation keeps the parent clock', () => {
	const Parent = () => {
		const frame = useCurrentFrame();
		return (
			<Sequence playbackRate={2} durationInFrames={20}>
				<div>Parent {frame}</div>
				<Clock />
			</Sequence>
		);
	};

	const view = render(
		<WrapSequenceContext currentFrame={5}>
			<Parent />
		</WrapSequenceContext>,
	);
	expect(view.getByText('Parent 5')).toBeTruthy();
	expect(view.getByText('Frame 10, duration 20')).toBeTruthy();
});

test('premount and postmount freeze accelerated descendants at the window boundaries', () => {
	const Preview = ({children}: {readonly children: ReactNode}) => (
		<Internals.RemotionEnvironmentContext
			value={{
				isRendering: false,
				isClientSideRendering: false,
				isPlayer: true,
				isStudio: false,
				isReadOnlyStudio: false,
			}}
		>
			{children}
		</Internals.RemotionEnvironmentContext>
	);
	const content = (frame: number) => (
		<WrapSequenceContext currentFrame={frame}>
			<Preview>
				<Sequence playbackRate={2}>
					<Sequence
						from={20}
						durationInFrames={10}
						playbackRate={3}
						trimBefore={6}
						premountFor={4}
						postmountFor={4}
					>
						<Clock />
					</Sequence>
				</Sequence>
			</Preview>
		</WrapSequenceContext>
	);
	const view = render(content(8));
	expect(view.getByText('Frame 6, duration 10')).toBeTruthy();
	view.rerender(content(12));
	expect(view.getByText('Frame 12.999999999999996, duration 10')).toBeTruthy();
	view.rerender(content(15));
	expect(view.container.textContent).toBe('');
});

test('playbackRate rejects invalid values and animation while allowing a paused static edit', () => {
	for (const playbackRate of [0, -1, Infinity, NaN, '2']) {
		expect(() =>
			render(
				<WrapSequenceContext>
					<Sequence playbackRate={playbackRate as number} />
				</WrapSequenceContext>,
			),
		).toThrow(/positive finite number/);
	}

	const content = (frame: number, playbackRate: number) => (
		<WrapSequenceContext currentFrame={frame}>
			<Sequence playbackRate={playbackRate} durationInFrames={20}>
				<Clock />
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(5, 1));
	view.rerender(content(5, 2));
	expect(view.getByText('Frame 10, duration 20')).toBeTruthy();
	view.rerender(content(6, 2));
	expect(view.getByText('Frame 12, duration 20')).toBeTruthy();
	expect(() => view.rerender(content(7, 3))).toThrow(/must be constant/);
});

const withStudio = (run: () => void) => {
	const previousHook = Reflect.get(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
	Reflect.set(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
		[CommittedMetadataInternals.installationMarker]: true,
	});
	try {
		run();
	} finally {
		cleanup();
		if (previousHook === undefined) {
			Reflect.deleteProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
		} else {
			Reflect.set(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', previousHook);
		}
	}
};

const Studio = ({
	frame,
	children,
}: {
	readonly frame: number;
	readonly children: ReactNode;
}) => (
	<Internals.RemotionEnvironmentContext
		value={{
			isRendering: false,
			isClientSideRendering: false,
			isPlayer: false,
			isStudio: true,
			isReadOnlyStudio: false,
		}}
	>
		<WrapSequenceContext currentFrame={frame}>{children}</WrapSequenceContext>
	</Internals.RemotionEnvironmentContext>
);

test('a Studio edit can change the playbackRate of a parent and a nested dormant sequence together', () => {
	const content = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence
				name="Parent"
				from={20}
				durationInFrames={100}
				playbackRate={playbackRate}
			>
				<Sequence
					name="Child"
					from={10}
					durationInFrames={60}
					playbackRate={playbackRate}
				>
					<Clock />
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(content(0, 2));
		expect(view.container.textContent).toBe('Frame 0, duration 60');
		view.rerender(content(0, 1));
		view.rerender(content(30, 1));
		expect(view.getByText('Frame 0, duration 60')).toBeTruthy();
		view.rerender(content(40, 1));
		expect(view.getByText('Frame 10, duration 60')).toBeTruthy();
	});
});

test('a Studio edit can change the playbackRate of a parent and a nested premounted sequence together', () => {
	const content = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence
				from={20}
				durationInFrames={100}
				playbackRate={playbackRate}
				premountFor={30}
			>
				<Sequence
					from={10}
					durationInFrames={60}
					playbackRate={playbackRate}
					premountFor={30}
				>
					<Clock />
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(content(0, 2));
		expect(view.getByText('Frame 0, duration 60')).toBeTruthy();
		view.rerender(content(0, 1));
		view.rerender(content(30, 1));
		expect(view.getByText('Frame 0, duration 60')).toBeTruthy();
		view.rerender(content(40, 1));
		expect(view.getByText('Frame 10, duration 60')).toBeTruthy();
	});
});

test('a Studio edit can change nested playbackRates while a sequence inside a visible parent premounts', () => {
	const content = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence durationInFrames={100} playbackRate={playbackRate}>
				<Sequence
					from={10}
					durationInFrames={60}
					playbackRate={playbackRate}
					premountFor={30}
				>
					<Clock />
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(content(0, 2));
		view.rerender(content(0, 1));
		view.rerender(content(1, 1));
		expect(view.container.textContent).toBe('Frame 0, duration 60');
	});

	const parentPremounts = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence durationInFrames={100} playbackRate={playbackRate}>
				<Sequence
					from={20}
					durationInFrames={60}
					playbackRate={playbackRate}
					premountFor={30}
				>
					<Sequence durationInFrames={60} playbackRate={playbackRate}>
						<Clock />
					</Sequence>
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(parentPremounts(0, 2));
		view.rerender(parentPremounts(0, 1));
		view.rerender(parentPremounts(1, 1));
		expect(view.container.textContent).toBe('Frame 0, duration 60');
	});
});

test('a Studio edit can change the playbackRate of a parent and a nested postmounted sequence together', () => {
	const childPostmounts = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence durationInFrames={200} playbackRate={playbackRate}>
				<Sequence
					from={10}
					durationInFrames={20}
					playbackRate={playbackRate}
					postmountFor={60}
				>
					<Clock />
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(childPostmounts(35, 2));
		expect(view.container.textContent).toBe('Frame 18, duration 20');
		view.rerender(childPostmounts(35, 1));
		view.rerender(childPostmounts(36, 1));
		expect(view.container.textContent).toBe('Frame 19, duration 20');
		view.rerender(childPostmounts(25, 1));
		expect(view.container.textContent).toBe('Frame 15, duration 20');
	});

	const parentPostmounts = (frame: number, playbackRate: number) => (
		<Studio frame={frame}>
			<Sequence
				durationInFrames={20}
				playbackRate={playbackRate}
				postmountFor={60}
			>
				<Sequence from={2} durationInFrames={60} playbackRate={playbackRate}>
					<Clock />
				</Sequence>
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(parentPostmounts(30, 2));
		expect(view.container.textContent).toBe('Frame 32, duration 60');
		view.rerender(parentPostmounts(30, 1));
		view.rerender(parentPostmounts(31, 1));
		expect(view.container.textContent).toBe('Frame 17, duration 60');
	});
});

test('a visible premountable sequence still requires a constant playbackRate and loopBehavior', () => {
	const content = (
		frame: number,
		playbackRate: number,
		loopBehavior: 'repeat' | 'extend',
	) => (
		<Studio frame={frame}>
			<Sequence
				from={10}
				durationInFrames={20}
				playbackRate={playbackRate}
				premountFor={30}
				postmountFor={30}
				loop
				loopBehavior={loopBehavior}
			>
				<Clock />
			</Sequence>
		</Studio>
	);
	withStudio(() => {
		const view = render(content(15, 2, 'repeat'));
		expect(view.getByText('Frame 10, duration 20')).toBeTruthy();
		expect(() => view.rerender(content(16, 3, 'repeat'))).toThrow(
			/must be constant/,
		);
	});
	withStudio(() => {
		const view = render(content(15, 2, 'repeat'));
		expect(() => view.rerender(content(16, 2, 'extend'))).toThrow(
			/must be constant/,
		);
	});
});

// Sequence boundary stability: frame updates must reach children and registration
// getters without repeating the stable Sequence content work between crossings.
test('keeps sequence content stable while clocks advance and timing windows are crossed in both directions', () => {
	const resolveCrop = spyOn(crop, 'resolveSequenceCrop');
	const registrations = new Map<string, TSequence>();
	const register = (sequence: TSequence) => {
		registrations.set(sequence.displayName, sequence);
	};

	const tree = (
		<SequenceRegistrationContext.Provider value>
			<ObserveSequenceRegistrations onRegisterSequence={register} />
			<Sequence
				name="active"
				from={100}
				durationInFrames={30}
				playbackRate={0.5}
				trimBefore={4}
			>
				<Clock />
			</Sequence>
			<Sequence name="distant" from={10000} durationInFrames={30}>
				<Clock />
			</Sequence>
		</SequenceRegistrationContext.Provider>
	);
	const content = (frame: number) => (
		<WrapSequenceContext currentFrame={frame}>{tree}</WrapSequenceContext>
	);
	const view = render(content(0));
	const initialWork = resolveCrop.mock.calls.length;
	try {
		for (const frame of [1, 10, 60, 99, 60, 10, 0]) {
			view.rerender(content(frame));
			expect(view.container.textContent).toBe('');
			expect(registrations.get('active')!.getCurrentFrame!()).toBe(
				(frame - 92) * 0.5,
			);
			expect(registrations.get('distant')!.getCurrentFrame!()).toBe(
				frame - 10000,
			);
		}

		expect(resolveCrop.mock.calls.length).toBe(initialWork);
		view.rerender(content(100));
		expect(view.getByText('Frame 4, duration 30')).toBeTruthy();
		const enteredWork = resolveCrop.mock.calls.length;
		for (const frame of [101, 110, 129, 159, 129, 110, 101, 100]) {
			view.rerender(content(frame));
			expect(
				view.getByText(`Frame ${(frame - 100) * 0.5 + 4}, duration 30`),
			).toBeTruthy();
			expect(registrations.get('active')!.getCurrentFrame!()).toBe(
				(frame - 92) * 0.5,
			);
		}

		expect(resolveCrop.mock.calls.length).toBe(enteredWork);
		view.rerender(content(160));
		expect(view.container.textContent).toBe('');
		view.rerender(content(159));
		expect(view.getByText('Frame 33.5, duration 30')).toBeTruthy();
		view.rerender(content(99));
		expect(view.container.textContent).toBe('');
	} finally {
		resolveCrop.mockRestore();
	}
});

test('publishes the current registration frame synchronously with a paused timing edit', () => {
	const frames: number[] = [];
	const register = (sequence: TSequence) => {
		frames.push(sequence.getCurrentFrame!());
	};

	const content = (from: number) => (
		<WrapSequenceContext currentFrame={20}>
			<SequenceRegistrationContext.Provider value>
				<ObserveSequenceRegistrations onRegisterSequence={register} />
				<Sequence from={from} durationInFrames={50}>
					<Clock />
				</Sequence>
			</SequenceRegistrationContext.Provider>
		</WrapSequenceContext>
	);
	const view = render(content(10));
	expect(frames.at(-1)).toBe(10);
	view.rerender(content(15));
	expect(frames.at(-1)).toBe(5);
	view.rerender(content(5));
	expect(frames.at(-1)).toBe(15);
});

test('a nested speed ramp lazily caches the distance at each output frame, including random access', () => {
	const calls: number[] = [];
	const makeRate = (speed: number) => (frame: number) => {
		calls.push(frame);
		return frame < 100 ? 0.5 : speed;
	};

	const ramp = makeRate(2);
	const content = (frame: number, rate = ramp) => (
		<WrapSequenceContext currentFrame={frame} compositionDurationInFrames={900}>
			<Sequence playbackRate={rate} durationInFrames={700}>
				<Sequence from={4} trimBefore={1} playbackRate={0.5}>
					<Clock />
				</Sequence>
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(300));
	expect(view.container.textContent).toStartWith('Frame 224,');
	expect(calls).toEqual(Array.from({length: 300}, (_, i) => i));
	calls.length = 0;
	view.rerender(content(100));
	expect(view.container.textContent).toStartWith('Frame 24,');
	expect(calls).toEqual([]);
	view.rerender(content(301));
	expect(view.container.textContent).toStartWith('Frame 225,');
	expect(calls).toEqual([300]);

	// A new closure with identical source can capture a different speed.
	view.rerender(content(301, makeRate(1)));
	expect(view.container.textContent).toStartWith('Frame 124.5,');
	view.rerender(content(301, makeRate(2)));
	expect(view.container.textContent).toStartWith('Frame 225,');
});

test('a looped sequence can restart its ramp or keep advancing it across fractional boundaries', () => {
	const calls: number[] = [];
	const ramp = (frame: number) => {
		calls.push(frame);
		return frame < 2 ? 1 : 2;
	};

	const content = (frame: number, behavior: 'repeat' | 'extend') => (
		<WrapSequenceContext currentFrame={frame} compositionDurationInFrames={100}>
			<Sequence
				from={2}
				trimBefore={10}
				durationInFrames={3}
				playbackRate={ramp}
				loop
				loopBehavior={behavior}
			>
				<Clock />
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(10, 'repeat'));
	expect(view.container.textContent).toBe('Frame 10.5, duration 3');
	expect(calls).toEqual([0, 1, 2]);
	view.rerender(content(10, 'extend'));
	expect(view.container.textContent).toBe('Frame 12, duration 3');
	view.rerender(content(6, 'extend'));
	expect(view.container.textContent).toBe('Frame 10, duration 3');
});

test('a nested extended loop can be entered on a later pass without evaluating the rest of its parent', () => {
	const calls: number[] = [];
	const view = render(
		<WrapSequenceContext currentFrame={27} compositionDurationInFrames={900}>
			<Sequence
				from={3}
				playbackRate={(f) => {
					calls.push(f);
					return f < 15 ? 1 : 2;
				}}
			>
				<Sequence
					playbackRate={(f) => (f < 4 ? 0.5 : 2)}
					durationInFrames={10}
					loop
					loopBehavior="extend"
				>
					<Clock />
				</Sequence>
			</Sequence>
		</WrapSequenceContext>,
	);
	// The outer clock has advanced 33 frames and the inner one 60.
	expect(view.container.textContent).toBe('Frame 0, duration 10');
	expect(calls).toEqual(Array.from({length: 24}, (_, i) => i));
});

test('a decimal ramp starts the next pass at its exact boundary without reading another rate', () => {
	const calls: number[] = [];
	const ramp = (frame: number) => {
		calls.push(frame);
		return 0.1;
	};

	const content = (frame: number) => (
		<WrapSequenceContext currentFrame={frame} compositionDurationInFrames={900}>
			<Sequence durationInFrames={10} playbackRate={ramp} loop>
				<Clock />
			</Sequence>
		</WrapSequenceContext>
	);
	const view = render(content(37));
	view.rerender(content(100));
	expect(view.container.textContent).toBe('Frame 0, duration 10');
	view.rerender(content(200));
	expect(view.container.textContent).toBe('Frame 0, duration 10');
	expect(calls).toEqual(Array.from({length: 100}, (_, i) => i));
});

test('an extended ramp lands on frame zero when an enclosing sequence hits a fractional reset', () => {
	const content = (frame: number) => (
		<WrapSequenceContext currentFrame={frame} compositionDurationInFrames={120}>
			<Sequence playbackRate={1 / 6}>
				<Sequence
					durationInFrames={2}
					playbackRate={(f) => (f < 8 ? 0.125 : 6)}
					loop
					loopBehavior="extend"
				>
					<Clock />
				</Sequence>
			</Sequence>
		</WrapSequenceContext>
	);
	// Eight slow frames advance by one, then each sixth advances by one more.
	const view = render(content(49));
	expect(view.container.textContent).toBe('Frame 0, duration 2');
	view.rerender(content(50));
	expect(view.container.textContent).toBe('Frame 1, duration 2');
	view.rerender(content(48));
	expect(view.container.textContent).toBe('Frame 1, duration 2');
	view.rerender(content(51));
	expect(view.container.textContent).toBe('Frame 0, duration 2');
});

test('reciprocal rates agree on the rendered and registered frame after many passes', () => {
	const registrations = new Map<string, TSequence>();
	const view = render(
		<WrapSequenceContext currentFrame={227} compositionDurationInFrames={300}>
			<SequenceRegistrationContext.Provider value>
				<ObserveSequenceRegistrations
					onRegisterSequence={(s) => registrations.set(s.displayName, s)}
				/>
				<Sequence playbackRate={1 / 3}>
					<Sequence name="long" durationInFrames={300} playbackRate={() => 3}>
						<Clock />
					</Sequence>
					<Sequence
						name="short"
						durationInFrames={2}
						playbackRate={() => 3}
						loop
					>
						<Clock />
					</Sequence>
				</Sequence>
			</SequenceRegistrationContext.Provider>
		</WrapSequenceContext>,
	);
	expect(view.getByText('Frame 227, duration 300')).toBeTruthy();
	expect(view.getByText('Frame 1, duration 2')).toBeTruthy();
	expect(registrations.get('long')!.getCurrentFrame!()).toBe(227);
	expect(registrations.get('short')!.getCurrentFrame!()).toBe(1);
});
