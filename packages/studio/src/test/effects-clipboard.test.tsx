import {afterEach, beforeEach, expect, test} from 'bun:test';
import {cleanup, render, screen} from '@testing-library/react';
import {portals} from '../components/Menu/portals';
import {NotificationCenter} from '../components/Notifications/NotificationCenter';
import {
	cutToClipboard,
	waitForPendingCut,
} from '../components/Timeline/effects-clipboard';
import {
	recordExternalSourceChange,
	setExternalSourceSession,
} from '../helpers/external-source-changes';

const originalClipboard = navigator.clipboard;
const originalExecCommand = document.execCommand;

const setClipboard = (value: Partial<Clipboard> | undefined) => {
	Object.defineProperty(navigator, 'clipboard', {
		value,
		configurable: true,
	});
};

const cut = {
	canCut: true,
	text: 'cut text',
	html: '<p>cut</p>',
} as Parameters<typeof cutToClipboard>[0]['cut'];

beforeEach(() => {
	const testPortals = Array.from({length: 6}, (_, index) => {
		const element = document.createElement('div');
		element.id = `menuportal-${index}`;
		document.body.appendChild(element);
		return element;
	});
	portals.splice(0, portals.length, ...testPortals);
	render(<NotificationCenter />);
});

afterEach(() => {
	cleanup();
	setClipboard(originalClipboard);
	document.execCommand = originalExecCommand;
	setExternalSourceSession(null);
	document.body.innerHTML = '';
});

test('cuts over plain HTTP in a browser that copies only a selection', async () => {
	setClipboard(undefined);
	const button = document.createElement('button');
	document.body.appendChild(button);
	button.focus();

	const copied: Record<string, string> = {};
	// Like WebKit: without a selection, no copy event fires and nothing is copied.
	document.execCommand = (command: string) => {
		if (command !== 'copy') {
			throw new Error(`Unexpected command ${command}`);
		}

		const active = document.activeElement;
		if (
			!(active instanceof HTMLTextAreaElement) ||
			active.selectionStart === active.selectionEnd
		) {
			return false;
		}

		const event = new Event('copy', {cancelable: true}) as ClipboardEvent;
		Object.defineProperty(event, 'clipboardData', {
			value: {
				setData: (type: string, data: string) => {
					copied[type] = data;
				},
			},
		});
		document.dispatchEvent(event);
		return event.defaultPrevented;
	};

	const deleted = Promise.withResolvers<void>();
	cutToClipboard({
		cut,
		selectedItems: [],
		deleteItems: () => {
			deleted.resolve();
			return null;
		},
	});

	await deleted.promise;
	expect(copied).toEqual({'text/plain': 'cut text', 'text/html': '<p>cut</p>'});
	expect(document.querySelector('textarea')).toBeNull();
	expect(document.activeElement).toBe(button);
});

test('does not delete if the source is edited outside Studio during the cut', async () => {
	setExternalSourceSession('session');
	const written = Promise.withResolvers<void>();
	setClipboard({write: () => written.promise});

	let deleted = false;
	cutToClipboard({
		cut,
		selectedItems: [],
		deleteItems: () => {
			deleted = true;
			return null;
		},
	});

	recordExternalSourceChange(
		'/project/src/Layers.tsx',
		{sessionId: 'session', revision: 1},
		false,
	);
	written.resolve();
	await waitForPendingCut({
		clipboard: {text: '', html: ''},
		selectedItems: [],
		getSelectedItems: () => [],
	});

	expect(deleted).toBe(false);
	expect(
		await screen.findByText(
			'The project changed during the cut. The effects are in the clipboard.',
		),
	).toBeDefined();
});
