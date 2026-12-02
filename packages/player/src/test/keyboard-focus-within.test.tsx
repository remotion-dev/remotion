import {afterEach, expect, test} from 'bun:test';
import {useRef} from 'react';
import {useKeyboardFocusWithin} from '../use-keyboard-focus-within.js';
import {act, cleanup, fireEvent, render} from './test-utils.js';

const Controls = () => {
	const ref = useRef<HTMLDivElement>(null);
	const focused = useKeyboardFocusWithin(ref);

	return (
		<>
			<button type="button">Before</button>
			<div ref={ref}>
				<button type="button">Play</button>
				<button type="button">Fullscreen</button>
			</div>
			<output>{focused ? 'visible' : 'hidden'}</output>
		</>
	);
};

const tabTo = (element: HTMLElement) => {
	fireEvent.keyDown(document, {key: 'Tab'});
	act(() => element.focus());
};

afterEach(() => {
	cleanup();
});

test('Tab into the controls keeps them visible until focus leaves', () => {
	const {getByText} = render(<Controls />);

	tabTo(getByText('Play'));
	expect(getByText('visible')).toBeDefined();

	tabTo(getByText('Fullscreen'));
	expect(getByText('visible')).toBeDefined();

	fireEvent.keyDown(document, {key: 'Tab', shiftKey: true});
	act(() => getByText('Before').focus());
	expect(getByText('hidden')).toBeDefined();
});

test('Focus set from code does not count as keyboard focus', () => {
	const {getByText} = render(<Controls />);

	act(() => getByText('Play').focus());
	expect(getByText('hidden')).toBeDefined();
});

test('Space on a focused control keeps it visible', () => {
	const {getByText} = render(<Controls />);

	tabTo(getByText('Play'));
	fireEvent.keyDown(getByText('Play'), {key: ' '});
	expect(getByText('visible')).toBeDefined();
});

test('Pointer interaction hands control back to the idle timer', () => {
	const {getByText} = render(<Controls />);

	tabTo(getByText('Play'));
	fireEvent.pointerDown(getByText('Fullscreen'));
	expect(getByText('hidden')).toBeDefined();
});
