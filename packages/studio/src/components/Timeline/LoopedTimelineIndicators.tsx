import type {EditorLayer} from '@remotion/sdk';
import React from 'react';
import {Internals} from 'remotion';
import {LOOP_INDICATOR_SIZE, LoopedIndicator} from './LoopedIndicator';

const row: React.CSSProperties = {
	overflow: 'hidden',
};

export const LoopedTimelineIndicator: React.FC<{
	readonly sequence: EditorLayer['sequence'];
	readonly pixelsPerFrame: number;
	readonly visibleOffset: number;
	readonly visibleWidth: number;
}> = ({sequence, pixelsPerFrame, visibleOffset, visibleWidth}) => {
	const {loopDisplay, timelineClock} = sequence;
	if (!loopDisplay || pixelsPerFrame <= 0 || visibleWidth <= 0) {
		return null;
	}

	const left = visibleOffset - LOOP_INDICATOR_SIZE / 2;
	const right = visibleOffset + visibleWidth + LOOP_INDICATOR_SIZE / 2;
	const boundaries: number[] = [];
	if (timelineClock) {
		const start = sequence.from + loopDisplay.startOffset;
		const passes = timelineClock.loopPasses();
		for (let i = 1; i < passes.length; i++) {
			const boundary = (passes[i].from - start) * pixelsPerFrame;
			if (boundary > right) break;
			if (boundary > 0 && boundary >= left) boundaries.push(boundary);
		}
	} else {
		const {durationInFrames, numberOfTimes, phaseOffsetInFrames} = loopDisplay;
		if (durationInFrames <= 0) return null;
		const loopWidth = durationInFrames * pixelsPerFrame;
		const phase = phaseOffsetInFrames * pixelsPerFrame;
		const first = Math.max(1, Math.ceil((left + phase) / loopWidth));
		const last = Math.min(
			Math.ceil(numberOfTimes + phaseOffsetInFrames / durationInFrames) - 1,
			Math.floor((right + phase) / loopWidth),
		);
		for (let i = first; i <= last; i++) {
			boundaries.push(i * loopWidth - phase);
		}
	}

	if (boundaries.length === 0) return null;

	return (
		<Internals.AbsoluteFillElement style={row}>
			{boundaries.map((boundary) => {
				return (
					<div
						key={boundary}
						style={{
							position: 'absolute',
							display: 'flex',
							left: boundary - visibleOffset,
							top: 0,
							bottom: 0,
						}}
					>
						<LoopedIndicator />
					</div>
				);
			})}
		</Internals.AbsoluteFillElement>
	);
};
