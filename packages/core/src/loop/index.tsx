import React, {useMemo} from 'react';
import type {LayoutAndStyle, SequenceProps} from '../Sequence.js';
import {Sequence} from '../Sequence.js';
import {validateDurationInFrames} from '../validation/validate-duration-in-frames.js';
import {LoopContext} from './loop-context.js';

export type LoopProps = {
	// The duration of the content to be looped
	readonly durationInFrames: number;
	// How many times to loop (optional, default Infinity)
	readonly times?: number;
	readonly name?: string;
	readonly children: React.ReactNode;
} & LayoutAndStyle &
	Pick<SequenceProps, 'showInTimeline' | 'playbackRate' | 'loopBehavior'>;

const useLoop = () => {
	return React.useContext(LoopContext);
};

/*
 * @description This component allows you to quickly lay out an animation so it repeats itself.
 * @see [Documentation](https://remotion.dev/docs/loop)
 */
export const Loop: React.FC<LoopProps> & {
	useLoop: typeof useLoop;
} = ({
	durationInFrames,
	times = Infinity,
	children,
	name,
	showInTimeline,
	playbackRate = 1,
	loopBehavior = 'repeat',
	...props
}) => {
	validateDurationInFrames(durationInFrames, {
		component: 'of the <Loop /> component',
		allowFloats: true,
	});

	if (typeof times !== 'number') {
		throw new TypeError(
			`You passed to "times" an argument of type ${typeof times}, but it must be a number.`,
		);
	}

	if (times !== Infinity && times % 1 !== 0) {
		throw new TypeError(
			`The "times" prop of a loop must be an integer, but got ${times}.`,
		);
	}

	if (times < 0) {
		throw new TypeError(
			`The "times" prop of a loop must be at least 0, but got ${times}`,
		);
	}

	const loopDisplay = useMemo(
		() => (times === Infinity ? undefined : {times}),
		[times],
	);

	if (times === 0) return null;

	return (
		<Sequence
			{...props}
			durationInFrames={durationInFrames}
			name={name ?? '<Loop>'}
			documentationLink="https://www.remotion.dev/docs/loop"
			_remotionInternalLoopDisplay={loopDisplay}
			showInTimeline={showInTimeline}
			playbackRate={playbackRate}
			loop
			loopBehavior={loopBehavior}
		>
			{children}
		</Sequence>
	);
};

Loop.useLoop = useLoop;
