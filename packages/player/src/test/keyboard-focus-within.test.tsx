import {afterEach, expect, test} from 'bun:test';
import {useRef} from 'react';
import {useKeyboardFocusWithin} from '../use-keyboard-focus-within.js';
import {act, cleanup, fireEvent, render} from './test-utils.js';

let programmaticFocus: React.RefObject<boolean> = {current: false};

const Controls = () => {
	const ref = useRef<HTMLDivElement>(null);
	programmaticFocus = useRef(false);
	const focused = useKeyboardFocusWithin(ref, programmaticFocus);

	return (
		<>
			<button type="button">Before</button>
			<div>
				<button type="button">Composition button</button>
			</div>
			<div ref={ref}>
				<button type="button">Play</button>
				<button type="button">Fullscreen</button>
			</div>
			<output>{focused ? 'visible' : 'hidden'}</output>
		</>
	);
};

const setup = () => {
	const utils = render(<Controls />);
	const state = () => utils.container.querySelector('output')?.textContent;
	return {...utils, state};
};

const tabTo = (element: HTMLElement, init: KeyboardEventInit = {}) => {
	fireEvent.keyDown(document, {key: 'Tab', ...init});
	act(() => element.focus());
};

afterEach(() => {
	cleanup();
});

test('Tab into the controls keeps them visible until focus leaves', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Play'));
	expect(state()).toBe('visible');

	tabTo(getByText('Fullscreen'));
	expect(state()).toBe('visible');

	tabTo(getByText('Before'), {shiftKey: true});
	expect(state()).toBe('hidden');
});

test('Focus outside of the control bar does not count', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Composition button'));
	expect(state()).toBe('hidden');
});

test('Focus set by the Player does not count, even right after a Tab', () => {
	const {getByText, state} = setup();

	fireEvent.keyDown(document, {key: 'Tab'});
	act(() => {
		programmaticFocus.current = true;
		getByText('Play').focus();
		programmaticFocus.current = false;
	});
	expect(state()).toBe('hidden');
});

test('Focus set by the Player keeps an existing keyboard focus', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Fullscreen'));
	fireEvent.keyDown(getByText('Fullscreen'), {key: ' '});
	act(() => {
		programmaticFocus.current = true;
		getByText('Play').focus();
		programmaticFocus.current = false;
	});
	expect(state()).toBe('visible');
});

test('A Tab that was consumed by a focus elsewhere does not count later', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Before'));
	act(() => getByText('Play').focus());
	expect(state()).toBe('hidden');
});

test('Pointer interaction anywhere hands control back to the idle timer', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Play'));
	fireEvent.pointerDown(getByText('Before'));
	expect(state()).toBe('hidden');

	fireEvent.keyDown(document, {key: 'Tab'});
	fireEvent.pointerDown(document.body);
	act(() => getByText('Fullscreen').focus());
	expect(state()).toBe('hidden');
});

test('Ctrl+Tab and a canceled Tab do not count', () => {
	const {getByText, state} = setup();

	tabTo(getByText('Play'), {ctrlKey: true});
	expect(state()).toBe('hidden');

	act(() => getByText('Before').focus());
	const onKeyDown = (e: KeyboardEvent) => e.preventDefault();
	getByText('Before').addEventListener('keydown', onKeyDown);
	fireEvent.keyDown(getByText('Before'), {key: 'Tab'});
	getByText('Before').removeEventListener('keydown', onKeyDown);
	act(() => getByText('Fullscreen').focus());
	expect(state()).toBe('hidden');
});
