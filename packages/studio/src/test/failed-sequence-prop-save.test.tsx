import {afterEach, beforeEach, expect, test} from 'bun:test';
import type {Caption} from '@remotion/captions';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import type {ContextType} from 'react';
import {useMemo, useState} from 'react';
import type {
	CanUpdateSequencePropsResponse,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
	SequenceRegistrationControls,
} from 'remotion';
import {Internals} from 'remotion';
import {InlineCaptionInspector} from '../components/InlineCaptionInspector';
import {portals} from '../components/Menu/portals';
import {NotificationCenter} from '../components/Notifications/NotificationCenter';
import {saveEffectProp} from '../components/Timeline/save-effect-prop';
import {
	saveInlineCaptionPatches,
	saveSequenceProps,
} from '../components/Timeline/save-sequence-prop';
import {TimelineSelectionProvider} from '../components/Timeline/TimelineSelection';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {KeybindingContextProvider} from '../state/keybindings';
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
				effectChanges: null,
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

test('two failed saves in flight on the same layer restore the value from before both', async () => {
	await act(() =>
		Promise.all([
			saveSequenceProps({
				changes: [
					{
						fileName: 'src/Layers.tsx',
						nodePath,
						fieldKey: 'name',
						value: 'Renamed',
						defaultValue: null,
						schema,
					},
				],
				effectChanges: null,
				addedKeyframes: null,
				movedKeyframes: null,
				setPropStatuses,
				clientId: 'browser-studio',
				actionLabel: 'Rename sequence',
			}),
			saveSequenceProps({
				changes: [
					{key: 'freeze', value: 12},
					{key: 'borderRadius', value: 20},
				].map(({key, value}) => ({
					fileName: 'src/Layers.tsx',
					nodePath,
					fieldKey: key,
					value,
					defaultValue: null,
					schema,
				})),
				effectChanges: null,
				addedKeyframes: null,
				movedKeyframes: null,
				setPropStatuses,
				clientId: 'browser-studio',
				actionLabel: 'Change props',
			}),
		]),
	);

	expect(readProp('name')).toEqual(staticStatus('Moved'));
	expect(readProp('freeze')).toEqual(staticStatus(undefined));
	expect(readProp('borderRadius')).toEqual(staticStatus(10));
});

test('a failed save of several props shows the error and restores all of them', async () => {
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
			effectChanges: null,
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

test('a failed reset of a layer prop and an effect param restores both', async () => {
	const effectSchema = {
		amount: {type: 'number', default: 0, description: 'Amount'},
	} as unknown as InteractivitySchema;
	for (const rendered of [false, true]) {
		statuses = {
			[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
				canUpdate: true,
				props: {borderRadius: staticStatus(10)},
				effects: [
					{
						canUpdate: true,
						callee: 'brightness',
						importPath: null,
						effectIndex: 0,
						props: {amount: staticStatus(0.5)},
					},
				],
				durationDependentKeyframes: null,
			} as unknown as CanUpdateSequencePropsResponse,
		};
		const [item] = rendered
			? Internals.OptimisticEffects.getItems(nodePath, [
					{
						type: 'brightness',
						label: 'brightness',
						documentationLink: null,
						backend: '2d',
						calculateKey: () => 'brightness',
						setup: () => null,
						apply: () => undefined,
						cleanup: () => undefined,
						schema: effectSchema,
						validateParams: () => undefined,
					},
				])
			: [];
		const readAmount = () => {
			const status =
				statuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
			if (!status?.canUpdate || !status.effects[0].canUpdate) {
				throw new Error('Expected an updatable effect');
			}

			return (
				(item
					? Internals.OptimisticEffects.getPropStatuses(nodePath, item.id)
							?.amount
					: undefined) ?? status.effects[0].props.amount
			);
		};

		let reject = () => {};
		const requests: unknown[] = [];
		window.remotion_browserStudio = makeBrowserStudioOperations({
			saveSequenceProps: (request) =>
				new Promise((_, rejectRequest) => {
					requests.push(request.effectEdits);
					reject = () => rejectRequest(new Error('EACCES: permission denied'));
				}),
		});

		const save = saveSequenceProps({
			changes: [
				{
					fileName: 'src/Layers.tsx',
					nodePath,
					fieldKey: 'borderRadius',
					value: undefined,
					defaultValue: null,
					schema,
				},
			],
			effectChanges: [
				{
					fileName: 'src/Layers.tsx',
					nodePath,
					effectIndex: 0,
					fieldKey: 'amount',
					value: undefined,
					defaultValue: null,
					schema: effectSchema,
				},
			],
			addedKeyframes: null,
			movedKeyframes: null,
			setPropStatuses,
			clientId: 'browser-studio',
			actionLabel: 'Reset selected props',
		});
		while (requests.length === 0) {
			await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		}

		expect(requests).toEqual([
			[expect.objectContaining({effectIndex: 0, key: 'amount', value: null})],
		]);
		expect(readProp('borderRadius')).toEqual(staticStatus(undefined));
		expect(readAmount()).toEqual(staticStatus(undefined));

		await act(async () => {
			reject();
			await save;
		});

		expect(readProp('borderRadius')).toEqual(staticStatus(10));
		expect(readAmount()).toEqual(staticStatus(0.5));
		Internals.OptimisticEffects.clear();
	}

	expect(
		screen.getAllByText(
			'Could not save sequence props: EACCES: permission denied',
		),
	).toHaveLength(2);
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

test('after a failed caption save, the next caption edit saves against the source captions', async () => {
	const savedPatches: unknown[] = [];
	window.remotion_browserStudio = makeBrowserStudioOperations({
		saveSequenceProps: (request) => {
			if (savedPatches.length === 0) {
				savedPatches.push(null);
				return Promise.reject(new Error('EACCES: permission denied'));
			}

			savedPatches.push(request.captionPatches?.[0]?.patches[0]?.before.text);
			return Promise.resolve({
				canUpdate: true,
				results: [],
				nodePathMutation: null,
			});
		},
	});

	const connection = {
		previewServerState: {type: 'connected', clientId: 'browser-studio'},
	} as never;
	const timeline = {frame: {}} as never;

	const Inspector: React.FC = () => {
		const [propStatuses, setLocalPropStatuses] = useState(statuses);
		const captionStatus = readProp('captions');
		const propStatusesContext = useMemo(
			() => ({propStatuses}) as never,
			[propStatuses],
		);
		const setters = useMemo(
			() =>
				({
					setPropStatuses: (
						path: SequencePropsSubscriptionKey,
						update: (
							prev: CanUpdateSequencePropsResponse,
						) => CanUpdateSequencePropsResponse,
					) => {
						setPropStatuses(path, update);
						setLocalPropStatuses(statuses);
					},
					setDragOverrides: () => undefined,
					clearDragOverrides: () => undefined,
				}) as unknown as ContextType<typeof Internals.VisualModeSettersContext>,
			[],
		);

		return (
			<StudioServerConnectionCtx.Provider value={connection}>
				<Internals.VisualModePropStatusesContext.Provider
					value={propStatusesContext}
				>
					<Internals.VisualModeSettersContext.Provider value={setters}>
						<Internals.TimelineContext.Provider value={timeline}>
							<KeybindingContextProvider>
								<TimelineSelectionProvider>
									<InlineCaptionInspector
										captions={
											captionStatus.status === 'static'
												? (captionStatus.codeValue as Caption[])
												: []
										}
										controls={{schema} as SequenceRegistrationControls}
										expanded
										getSequenceFrame={() => 0}
										nodePath={nodePath}
										onCaptionsRendered={() => undefined}
										onInitialCaptionScrollRef={{current: null}}
										onToggle={() => undefined}
										readOnlyStudio={false}
										validatedLocation={{
											source: 'src/Layers.tsx',
											line: 1,
											column: 1,
										}}
									/>
								</TimelineSelectionProvider>
							</KeybindingContextProvider>
						</Internals.TimelineContext.Provider>
					</Internals.VisualModeSettersContext.Provider>
				</Internals.VisualModePropStatusesContext.Provider>
			</StudioServerConnectionCtx.Provider>
		);
	};

	render(<Inspector />);
	const editCaption = async (text: string) => {
		const input = screen.getByLabelText('Caption 1');
		fireEvent.change(input, {target: {value: text}});
		await act(async () => {
			fireEvent.blur(input);
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	};

	await editCaption('Hi');
	expect((screen.getByLabelText('Caption 1') as HTMLInputElement).value).toBe(
		'Hello',
	);

	await editCaption('Hey');
	expect(savedPatches).toEqual([null, 'Hello']);
});

test('a failed save does not hide a later save on the same layer', async () => {
	let failRename: (() => void) | null = null;
	let saveFreeze: (() => void) | null = null;
	window.remotion_browserStudio = makeBrowserStudioOperations({
		saveSequenceProps: (request) =>
			new Promise((resolve, reject) => {
				if (request.edits[0]?.key === 'name') {
					failRename = () => reject(new Error('EACCES: permission denied'));
				} else {
					saveFreeze = () =>
						resolve({canUpdate: true, results: [], nodePathMutation: null});
				}
			}),
	});
	const save = (fieldKey: string, value: unknown) =>
		saveSequenceProps({
			changes: [
				{
					fileName: 'src/Layers.tsx',
					nodePath,
					fieldKey,
					value,
					defaultValue: null,
					schema,
				},
			],
			effectChanges: null,
			addedKeyframes: null,
			movedKeyframes: null,
			setPropStatuses,
			clientId: 'browser-studio',
			actionLabel: 'Change prop',
		});
	const waitForRequest = async (getSettle: () => (() => void) | null) => {
		while (getSettle() === null) {
			await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		}

		return getSettle() as () => void;
	};

	const rename = save('name', 'Renamed');
	const freeze = save('freeze', 12);
	const rejectRename = await waitForRequest(() => failRename);
	await act(async () => {
		rejectRename();
		await rename;
	});

	expect(readProp('name')).toEqual(staticStatus('Moved'));
	expect(readProp('freeze')).toEqual(staticStatus(12));

	const resolveFreeze = await waitForRequest(() => saveFreeze);
	await act(async () => {
		resolveFreeze();
		await freeze;
	});

	expect(readProp('name')).toEqual(staticStatus('Moved'));
	expect(readProp('freeze')).toEqual(staticStatus(12));
});

test('when two saves of the same prop fail, the prop goes back to the value from before both', async () => {
	const settlers: (() => void)[] = [];
	window.remotion_browserStudio = makeBrowserStudioOperations({
		saveSequenceProps: () =>
			new Promise((_, reject) => {
				settlers.push(() => reject(new Error('EACCES: permission denied')));
			}),
	});
	const saveFreeze = (value: number) =>
		saveSequenceProps({
			changes: [
				{
					fileName: 'src/Layers.tsx',
					nodePath,
					fieldKey: 'freeze',
					value,
					defaultValue: null,
					schema,
				},
			],
			effectChanges: null,
			addedKeyframes: null,
			movedKeyframes: null,
			setPropStatuses,
			clientId: 'browser-studio',
			actionLabel: 'Freeze',
		});

	const waitForRequest = async (count: number) => {
		while (settlers.length < count) {
			await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		}
	};

	const first = saveFreeze(12);
	const second = saveFreeze(20);
	await waitForRequest(1);
	await act(async () => {
		settlers[0]();
		await first;
	});
	expect(readProp('freeze')).toEqual(staticStatus(20));

	await waitForRequest(2);
	await act(async () => {
		settlers[1]();
		await second;
	});
	expect(readProp('freeze')).toEqual(staticStatus(undefined));
});

test('a failed save of one effect does not keep its value when a save of another effect succeeds', async () => {
	const effectSchema = {
		amount: {type: 'number', default: 0, description: 'Amount'},
	} as unknown as InteractivitySchema;
	const effect = (effectIndex: number, amount: number) => ({
		canUpdate: true as const,
		callee: `effect${effectIndex}`,
		importPath: null,
		hasUnlistedParams: false,
		effectIndex,
		props: {amount: staticStatus(amount)},
	});
	statuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			canUpdate: true,
			props: {},
			effects: [effect(0, 1), effect(1, 3)],
			durationDependentKeyframes: null,
		} as unknown as CanUpdateSequencePropsResponse,
	};
	const settlers = new Map<number, () => void>();
	window.remotion_browserStudio = makeBrowserStudioOperations({
		effects: {
			...makeBrowserStudioOperations({}).effects,
			saveEffectProps: (request) =>
				new Promise((resolve, reject) => {
					settlers.set(request.effectIndex, () =>
						request.effectIndex === 0
							? reject(new Error('EACCES: permission denied'))
							: resolve({
									...effect(1, 4),
									sequenceNodePath: request.sequenceNodePath,
									nodePathMutation: null,
								}),
					);
				}),
		},
	});
	const save = (effectIndex: number, value: number) =>
		saveEffectProp({
			type: 'value',
			fileName: 'src/Layers.tsx',
			nodePath,
			effectIndex,
			fieldKey: 'amount',
			value,
			defaultValue: null,
			schema: effectSchema,
			setPropStatuses,
			clientId: 'browser-studio',
		});
	const readAmount = (effectIndex: number) => {
		const status =
			statuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
		if (!status?.canUpdate) {
			throw new Error('Expected an updatable status');
		}

		const found = status.effects[effectIndex];
		return found.canUpdate ? found.props.amount : null;
	};

	const waitForRequest = async (effectIndex: number) => {
		while (!settlers.has(effectIndex)) {
			await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		}

		return settlers.get(effectIndex) as () => void;
	};

	const failed = save(0, 2);
	const saved = save(1, 4);
	const rejectFirst = await waitForRequest(0);
	await act(async () => {
		rejectFirst();
		await failed;
	});
	const resolveSecond = await waitForRequest(1);
	await act(async () => {
		resolveSecond();
		await saved;
	});

	expect(readAmount(0)).toEqual(staticStatus(1));
	expect(readAmount(1)).toEqual(staticStatus(4));
	expect(
		screen.getByText('Could not save effect prop: EACCES: permission denied'),
	).toBeDefined();
});

test('a save that fails after its layer was removed still shows the error', async () => {
	const settlers: (() => void)[] = [];
	window.remotion_browserStudio = makeBrowserStudioOperations({
		saveSequenceProps: () =>
			new Promise((_, reject) => {
				settlers.push(() => reject(new Error('Could not find node')));
			}),
	});

	const save = saveSequenceProps({
		changes: [
			{
				fileName: 'src/Layers.tsx',
				nodePath,
				fieldKey: 'name',
				value: 'Renamed',
				defaultValue: null,
				schema,
			},
		],
		effectChanges: null,
		addedKeyframes: null,
		movedKeyframes: null,
		setPropStatuses,
		clientId: 'browser-studio',
		actionLabel: 'Rename sequence',
	});
	while (settlers.length === 0) {
		await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
	}

	statuses = {};
	await act(async () => {
		settlers[0]();
		await save;
	});

	expect(
		statuses[Internals.makeSequencePropsSubscriptionKey(nodePath)],
	).toBeUndefined();
	expect(
		screen.getByText('Could not save sequence prop: Could not find node'),
	).toBeDefined();
});
