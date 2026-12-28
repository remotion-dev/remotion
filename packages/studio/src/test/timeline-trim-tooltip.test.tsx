import {expect, test} from 'bun:test';
import type {TimelineTrimLimitReason} from '@remotion/sdk';
import {cleanup, render} from '@testing-library/react';
import {portals} from '../components/Menu/portals';
import {timelineTrimLimitReasonTexts} from '../components/Timeline/timeline-trim-limit-reason';
import {
	TimelineTrimTooltip,
	type TimelineTrimTooltipState,
} from '../components/Timeline/TimelineTrimTooltip';

test('trim feedback starts centered, grows left, and hides natural boundary reasons', () => {
	const portal = document.createElement('div');
	document.body.appendChild(portal);
	const previousPortal = portals[0];
	portals[0] = portal;
	const state: TimelineTrimTooltipState = {
		x: 300,
		y: 300,
		deltaFrames: -2,
		edgeFrame: 48,
		limitReason: null,
	};
	try {
		const view = render(
			<TimelineTrimTooltip showSourceLimits={false} state={state} fps={30} />,
		);
		const tooltip = () => portal.firstElementChild as HTMLDivElement;
		const right = () =>
			parseFloat(tooltip().style.left) + parseFloat(tooltip().style.width);
		const initialWidth = parseFloat(tooltip().style.width);
		const initialRight = right();
		expect(parseFloat(tooltip().style.left) + initialWidth / 2).toBe(state.x);

		for (const [reason, text] of [
			['keyframe-constraint', 'Keyframe constraint'],
			['computed-keyframes', 'Computed keyframes'],
			['unknown-media-duration', 'Unknown media duration'],
			['transition-limit', 'Transition limit'],
		] as const) {
			view.rerender(
				<TimelineTrimTooltip
					showSourceLimits={false}
					state={{...state, limitReason: reason}}
					fps={30}
				/>,
			);
			expect(tooltip().textContent).toContain(text);
			expect(parseFloat(tooltip().style.width)).toBeGreaterThan(initialWidth);
			expect(right()).toBe(initialRight);
			expect(parseFloat(tooltip().style.top)).toBeLessThan(state.y - 40);
		}

		const hidden: [TimelineTrimLimitReason, string][] = [
			['minimum-duration', 'Minimum duration'],
			['source-start', 'Source start'],
			['source-end', 'Source end'],
			['parent-edge', 'Parent edge'],
			['composition-edge', 'Composition edge'],
			['adjacent-clip', 'Adjacent clip'],
			['content-end', 'Content end'],
			['trim-limit', 'Trim limit'],
		];
		for (const [reason, text] of hidden) {
			view.rerender(
				<TimelineTrimTooltip
					showSourceLimits={false}
					state={{...state, x: 330, limitReason: reason}}
					fps={30}
				/>,
			);
			expect(tooltip().textContent).not.toContain(text);
			expect(parseFloat(tooltip().style.width)).toBe(initialWidth);
			expect(right()).toBe(initialRight + 30);
			expect(parseFloat(tooltip().style.top)).toBe(state.y - 40);
		}

		view.unmount();
		render(
			<TimelineTrimTooltip
				showSourceLimits={false}
				state={{...state, limitReason: 'keyframe-constraint'}}
				fps={30}
			/>,
		);
		expect(
			parseFloat(tooltip().style.left) + parseFloat(tooltip().style.width) / 2,
		).toBe(state.x);
	} finally {
		cleanup();
		portals[0] = previousPortal;
		portal.remove();
	}
});

test('source-only trims show the source limits', () => {
	const portal = document.createElement('div');
	document.body.appendChild(portal);
	const previousPortal = portals[0];
	portals[0] = portal;
	try {
		for (const [reason, text] of [
			['source-start', 'Source start'],
			['source-end', 'Source end'],
		] as const) {
			render(
				<TimelineTrimTooltip
					showSourceLimits
					state={{
						x: 300,
						y: 300,
						deltaFrames: 1,
						edgeFrame: 2,
						limitReason: reason,
					}}
					fps={30}
				/>,
			);
			expect(portal.lastElementChild?.textContent).toContain(text);
			cleanup();
		}
	} finally {
		cleanup();
		portals[0] = previousPortal;
		portal.remove();
	}
});

test('every trim limit reason has a text', () => {
	expect(timelineTrimLimitReasonTexts).toEqual({
		'keyframe-constraint': 'Keyframe constraint',
		'computed-keyframes': 'Computed keyframes',
		'computed-value': 'Computed value',
		'unknown-media-duration': 'Unknown media duration',
		'minimum-duration': 'Minimum duration',
		'transition-limit': 'Transition limit',
		'source-start': 'Source start',
		'source-end': 'Source end',
		'parent-edge': 'Parent edge',
		'composition-edge': 'Composition edge',
		'adjacent-clip': 'Adjacent clip',
		'content-end': 'Content end',
		'trim-limit': 'Trim limit',
	});
});
