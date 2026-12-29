import {afterEach, expect, test} from 'bun:test';
import {copyWithExecCommand} from '../helpers/copy-text';

const originalExecCommand = document.execCommand;

afterEach(() => {
	document.execCommand = originalExecCommand;
	document.body.innerHTML = '';
});

test('copies a remapped cut in a browser that copies only a selection', () => {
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

	copyWithExecCommand({text: 'cut text', html: '<p>cut</p>'});
	expect(copied).toEqual({'text/plain': 'cut text', 'text/html': '<p>cut</p>'});
	expect(document.querySelector('textarea')).toBeNull();
	expect(document.activeElement).toBe(button);
});
