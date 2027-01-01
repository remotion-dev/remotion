import {expect, test} from 'bun:test';
import {useRef} from 'react';
import type {Size} from '../utils/use-element-size.js';
import {useElementSize} from '../utils/use-element-size.js';
import {act, cleanup, render} from './test-utils.js';

test('useElementSize uses pre-transform content box on initial read and refresh when shouldApplyCssTransforms is false', () => {
	const el = document.createElement('div');
	el.style.width = '400px';
	el.style.height = '200px';
	el.style.boxSizing = 'border-box';
	el.style.paddingLeft = '10px';
	el.style.paddingRight = '10px';
	el.style.paddingTop = '5px';
	el.style.paddingBottom = '5px';
	el.style.borderLeftWidth = '2px';
	el.style.borderRightWidth = '2px';
	el.style.borderTopWidth = '1px';
	el.style.borderBottomWidth = '1px';
	// Simulate an ancestor CSS scale(2) producing a doubled post-transform client rect
	el.getClientRects = () =>
		[
			{
				x: 20,
				y: 30,
				width: 800,
				height: 400,
				top: 30,
				left: 20,
				right: 820,
				bottom: 430,
				toJSON: () => ({}),
			},
		] as unknown as DOMRectList;
	document.body.appendChild(el);

	let latest: Size | null = null;
	const Harness = ({
		shouldApplyCssTransforms,
	}: {
		readonly shouldApplyCssTransforms: boolean;
	}) => {
		const ref = useRef<HTMLElement | null>(el);
		latest = useElementSize(ref, {
			triggerOnWindowResize: false,
			shouldApplyCssTransforms,
		});
		return null;
	};

	try {
		const view = render(<Harness shouldApplyCssTransforms={false} />);
		expect(latest).not.toBeNull();
		expect(latest!.width).toBe(376);
		expect(latest!.height).toBe(188);

		act(() => {
			latest!.refresh();
		});
		expect(latest!.width).toBe(376);
		expect(latest!.height).toBe(188);

		view.rerender(<Harness shouldApplyCssTransforms />);
		expect(latest!.width).toBe(800);
		expect(latest!.height).toBe(400);
	} finally {
		cleanup();
		el.remove();
	}
});
