import {afterEach, beforeEach, expect, test} from 'bun:test';
import {act, cleanup, render, screen} from '@testing-library/react';
import type {
	CanUpdateSequencePropsResponse,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {portals} from '../components/Menu/portals';
import {NotificationCenter} from '../components/Notifications/NotificationCenter';
import {
	saveInlineCaptionPatches,
	saveSequenceProps,
} from '../components/Timeline/save-sequence-prop';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

const nodePath: SequencePropsSubscriptionKey = {
	absolutePath: '/project/src/Layers.tsx',
	nodePath: ['program', 'body', 1],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};

const schema: InteractivitySchema = {
	name: {type: 'string', default: null, description: 'Name'},
	freeze: {type: 'number', default: null, description: 'Freeze'},
	borderRadius: {type: 'number', default: 0, description: 'Border radius'},
	borderTopLeftRadius: {
		type: 'number',
		default: 0,
		description: 'Top left radius',
	},
	borderTopRightRadius: {
		type: 'number',
		default: 0,
		description: 'Top right radius',
	},
	captions: {type: 'json', default: null, description: 'Captions'},
} as unknown as InteractivitySchema;

const staticStatus = (codeValue: unknown) => ({
	status: 'static' as const,
	keyframeDisplayOffsetAdjustment: null,
	codeValue,
});

const hello = [
	{text: 'Hello', startMs: 0, endMs: 1000, timestampMs: 500, confidence: null},
];

let statuses: Record<string, CanUpdateSequencePropsResponse> = {};
const setPropStatuses = (
	path: SequencePropsSubscriptionKey,
	update: (
		prev: CanUpdateSequencePropsResponse,
	) => CanUpdateSequencePropsResponse,
) => {
	const key = Internals.makeSequencePropsSubscriptionKey(path);
	statuses = {...statuses, [key]: update(statuses[key])};
};

const readProp = (key: string) => {
	const status = statuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
	if (!status?.canUpdate) {
		throw new Error('Expected an updatable status');
	}

	return status.props[key];
};

const createdPortals: HTMLElement[] = [];

beforeEach(() => {
	statuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			canUpdate: true,
			props: {
				name: staticStatus('Moved'),
				freeze: staticStatus(undefined),
				borderRadius: staticStatus(10),
				captions: staticStatus(hello),
			},
			effects: [],
		} as unknown as CanUpdateSequencePropsResponse,
	};
	window.remotion_browserStudio = makeBrowserStudioOperations({
		saveSequenceProps: () =>
			Promise.reject(new Error('EACCES: permission denied')),
	});

	const testPortals = Array.from({length: 6}, (_, index) => {
		const id = `menuportal-${index}`;
		const existing = document.getElementById(id);
		if (existing) {
			return existing;
		}

		const element = document.createElement('div');
		element.id = id;
		document.body.appendChild(element);
		createdPortals.push(element);
		return element;
	});
	portals.splice(0, portals.length, ...testPortals);
	render(<NotificationCenter />);
});

afterEach(() => {
	cleanup();
	for (const portal of createdPortals.splice(0)) {
		portal.remove();
	}

	delete window.remotion_browserStudio;
});

test('a failed rename or freeze shows the error and restores the previous value', async () => {
	for (const change of [
		{fieldKey: 'name', value: 'Renamed', before: 'Moved'},
		{fieldKey: 'freeze', value: 12, before: undefined},
	]) {
		await act(() =>
			saveSequenceProps({
				changes: [
					{
						fileName: 'src/Layers.tsx',
						nodePath,
						fieldKey: change.fieldKey,
						value: change.value,
						defaultValue: null,
						schema,
					},
				],
				addedKeyframes: null,
				movedKeyframes: null,
				setPropStatuses,
				clientId: 'browser-studio',
				actionLabel: 'Rename sequence',
			}),
		);
		expect(readProp(change.fieldKey)).toEqual(staticStatus(change.before));
	}

	expect(
		screen.getAllByText(
			'Could not save sequence prop: EACCES: permission denied',
		),
	).toHaveLength(2);
});

test('a failed save of several props shows the error and restores all of them', async () => {
	// Converting the border radius to individual corners saves several props at once.
	await act(() =>
		saveSequenceProps({
			changes: [
				{key: 'borderRadius', value: undefined},
				{key: 'borderTopLeftRadius', value: 10},
				{key: 'borderTopRightRadius', value: 10},
			].map(({key, value}) => ({
				fileName: 'src/Layers.tsx',
				nodePath,
				fieldKey: key,
				value,
				defaultValue: null,
				schema,
			})),
			addedKeyframes: null,
			movedKeyframes: null,
			setPropStatuses,
			clientId: 'browser-studio',
			actionLabel: 'Change border radius representation',
		}),
	);

	expect(readProp('borderRadius')).toEqual(staticStatus(10));
	expect(readProp('borderTopLeftRadius')).toBeUndefined();
	expect(readProp('borderTopRightRadius')).toBeUndefined();
	expect(
		screen.getByText(
			'Could not save sequence props: EACCES: permission denied',
		),
	).toBeDefined();
});

test('a failed caption save restores the saved captions', async () => {
	await act(() =>
		saveInlineCaptionPatches({
			fileName: 'src/Layers.tsx',
			nodePath,
			schema,
			patches: [
				{
					index: 0,
					before: {...hello[0], pageBreakAfter: null},
					insertAfter: null,
					changes: {text: 'Hi'},
				},
			],
			nextCaptions: [{...hello[0], text: 'Hi'}],
			setPropStatuses,
			clientId: 'browser-studio',
			actionLabel: 'Update captions',
		}),
	);

	expect(readProp('captions')).toEqual(staticStatus(hello));
	expect(
		screen.getByText('Could not save captions: EACCES: permission denied'),
	).toBeDefined();
});
