import {afterEach, expect, test} from 'bun:test';
import {cutToClipboard} from '../components/Timeline/effects-clipboard';

const originalClipboard = navigator.clipboard;
const originalExecCommand = document.execCommand;

afterEach(() => {
	Object.defineProperty(navigator, 'clipboard', {
		value: originalClipboard,
		configurable: true,
	});
	document.execCommand = originalExecCommand;
	document.body.innerHTML = '';
});

test('cuts over plain HTTP in a browser that copies only a selection', async () => {
	Object.defineProperty(navigator, 'clipboard', {
		value: undefined,
		configurable: true,
	});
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
		cut: {canCut: true, text: 'cut text', html: '<p>cut</p>'} as Parameters<
			typeof cutToClipboard
		>[0]['cut'],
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
