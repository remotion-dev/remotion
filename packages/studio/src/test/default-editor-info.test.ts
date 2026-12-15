import {afterEach, expect, test} from 'bun:test';
import {
	canOpenInEditor,
	getPreferredEditorId,
} from '../components/use-default-editor-info';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
	globalThis,
	'window',
);

afterEach(() => {
	if (originalWindowDescriptor) {
		Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
	} else {
		Reflect.deleteProperty(globalThis, 'window');
	}
});

const installTestWindow = (editorName: string | null) => {
	const testWindow: Pick<Window, 'remotion_editorName'> = {
		remotion_editorName: editorName,
	};

	Object.defineProperty(globalThis, 'window', {
		configurable: true,
		value: testWindow,
	});
};

test('prefers the running editor when one is detected', () => {
	installTestWindow('Grok Build Editor');

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [
				{id: 'zed', name: 'Zed', nameWithType: 'Zed'},
				{id: 'cursor', name: 'Grok Build', nameWithType: 'Grok Build Editor'},
			],
		}),
	).toBe('cursor');
});

test('falls back if the detected editor is not in the installed list', () => {
	installTestWindow('Custom Editor');

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [
				{id: 'zed', name: 'Zed', nameWithType: 'Zed'},
				{id: 'cursor', name: 'Grok Build', nameWithType: 'Grok Build Editor'},
			],
		}),
	).toBe('zed');
});

test('prefers the configured default editor before the detected editor', () => {
	installTestWindow('Zed');

	expect(
		getPreferredEditorId({
			defaultEditor: 'cursor',
			runningEditors: null,
			installedEditors: [
				{id: 'zed', name: 'Zed', nameWithType: 'Zed'},
				{id: 'cursor', name: 'Grok Build', nameWithType: 'Grok Build Editor'},
			],
		}),
	).toBe('cursor');
});

test('returns null when no editor is installed', () => {
	installTestWindow('Custom Editor');

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [],
		}),
	).toBe(null);
});

test('requires a preview server connection', () => {
	installTestWindow(null);

	expect(canOpenInEditor(false)).toBe(false);
	expect(canOpenInEditor(true)).toBe(true);
});

test('falls back to Zed, VS Code, Grok Build, then alphabetical order', () => {
	installTestWindow(null);

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [
				{id: 'cursor', name: 'Grok Build', nameWithType: 'Grok Build Editor'},
				{id: 'vscode', name: 'Code', nameWithType: 'Code'},
				{id: 'zed', name: 'Zed', nameWithType: 'Zed'},
			],
		}),
	).toBe('zed');

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [
				{id: 'cursor', name: 'Grok Build', nameWithType: 'Grok Build Editor'},
				{id: 'vscode', name: 'Code', nameWithType: 'Code'},
			],
		}),
	).toBe('vscode');

	expect(
		getPreferredEditorId({
			defaultEditor: null,
			runningEditors: null,
			installedEditors: [
				{id: 'webstorm', name: 'WebStorm', nameWithType: 'WebStorm'},
				{
					id: 'sublime-text',
					name: 'Sublime Text',
					nameWithType: 'Sublime Text',
				},
			],
		}),
	).toBe('sublime-text');
});
