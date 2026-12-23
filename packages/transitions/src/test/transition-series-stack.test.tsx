import {afterEach, expect, test} from 'bun:test';
import {
	makeMockCompositionManagerContext,
	makeTimelineContext,
} from '@remotion/test-utils';
import React, {useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {
	Internals,
	type DragOverrides,
	type OverrideIdToNodePaths,
	type PropStatuses,
	type SequenceRegistrationControls,
} from 'remotion';
import {linearTiming} from '../timings/linear-timing.js';
import {TransitionSeries} from '../TransitionSeries.js';

afterEach(() => {
	document.body.innerHTML = '';
});

type RegisteredSequence = {
	readonly displayName: string;
	readonly getStack: () => string | null;
	readonly controls: SequenceRegistrationControls | null;
	readonly duration: number;
	readonly from: number;
	readonly trimBefore: number | null;
	readonly singleChildComponent?: unknown;
};

const remotionEnvironment = {
	isRendering: false,
	isClientSideRendering: false,
	isPlayer: false,
	isStudio: true,
	isReadOnlyStudio: false,
};

const compositionManagerContext = makeMockCompositionManagerContext();
const visualModeSetters = {
	setDragOverrides: () => undefined,
	updateDragOverrides: () => undefined,
	updateDragOverridesBatch: () => undefined,
	remapDragOverrideFields: () => undefined,
	updateEffectDragOverridesBatch: () => undefined,
	remapEffectDragOverrideFields: () => undefined,
	clearDragOverrides: () => undefined,
	setEffectDragOverrides: () => undefined,
	clearEffectDragOverrides: () => undefined,
	remapPropStatuses: () => undefined,
	setPropStatuses: () => undefined,
	setPropStatusesBatch: () => undefined,
};

const ObserveSequenceRegistrations: React.FC<{
	readonly onRegisterSequence: (sequence: RegisteredSequence) => void;
}> = ({onRegisterSequence}) => {
	const registry = React.useContext(Internals.SequenceRegistryContext);
	const previous = React.useRef(
		new Map<
			string,
			ReturnType<typeof Internals.useSequenceManagerSequences>[number]
		>(),
	);
	React.useEffect(() => {
		if (registry === null) throw new Error('Sequence registry has not mounted');
		const observe = () => {
			const sequences = registry.getSnapshot();
			const changed = sequences.filter(
				(sequence) => previous.current.get(sequence.id) !== sequence,
			);
			previous.current = new Map(
				sequences.map((sequence) => [sequence.id, sequence]),
			);
			changed.forEach(onRegisterSequence);
		};

		const unsubscribe = registry.subscribe(observe);
		observe();
		return unsubscribe;
	}, [onRegisterSequence, registry]);
	return null;
};

const ApplyVisualModeOverrides: React.FC<{
	readonly mappings: OverrideIdToNodePaths;
	readonly overrides: DragOverrides;
}> = ({mappings, overrides}) => {
	const setters = React.useContext(Internals.VisualModeBatchSettersContext);
	React.useLayoutEffect(() => {
		if (setters === null)
			throw new Error('Visual mode setters have not mounted');
		setters.setDragOverridesBatch(
			Object.values(mappings).flatMap((nodePath) =>
				Object.entries(
					overrides[Internals.makeSequencePropsSubscriptionKey(nodePath)] ?? {},
				).map(([key, value]) => ({nodePath, key, value})),
			),
		);
	}, [mappings, overrides, setters]);
	return null;
};

const SequenceTestWrapper: React.FC<{
	readonly children: React.ReactNode;
	readonly frame?: number;
	readonly onRegisterSequence: (sequence: RegisteredSequence) => void;
	readonly overrideIdToNodePathMappings: OverrideIdToNodePaths;
	readonly propStatuses: PropStatuses;
	readonly dragOverrides: DragOverrides;
}> = ({
	children,
	frame = 0,
	onRegisterSequence,
	overrideIdToNodePathMappings,
	propStatuses,
	dragOverrides,
}) => {
	const visualModePropStatuses = useMemo(
		() => ({propStatuses}),
		[propStatuses],
	);
	const visualModePropStatusesSubscription = useMemo(
		() => ({
			subscribe: () => () => undefined,
			getSnapshot: (key: string | null) =>
				key === null ? null : (propStatuses[key] ?? null),
		}),
		[propStatuses],
	);
	const overrideIdToNodePathContext = useMemo(
		() => ({overrideIdToNodePathMappings}),
		[overrideIdToNodePathMappings],
	);

	return (
		<Internals.RemotionEnvironmentContext value={remotionEnvironment}>
			<Internals.CanUseRemotionHooksProvider>
				<Internals.CompositionManager.Provider
					value={compositionManagerContext}
				>
					<Internals.VideoProvider>
						<Internals.TimelineContext.Provider
							value={makeTimelineContext(frame)}
						>
							<Internals.OverrideIdsToNodePathsGettersContext.Provider
								value={overrideIdToNodePathContext}
							>
								<Internals.SequenceManagerProvider>
									<ApplyVisualModeOverrides
										mappings={overrideIdToNodePathMappings}
										overrides={dragOverrides}
									/>
									<ObserveSequenceRegistrations
										onRegisterSequence={onRegisterSequence}
									/>
									<Internals.VisualModePropStatusesSubscriptionContext.Provider
										value={visualModePropStatusesSubscription}
									>
										<Internals.VisualModePropStatusesContext.Provider
											value={visualModePropStatuses}
										>
											<Internals.VisualModeSettersContext.Provider
												value={visualModeSetters}
											>
												{children}
											</Internals.VisualModeSettersContext.Provider>
										</Internals.VisualModePropStatusesContext.Provider>
									</Internals.VisualModePropStatusesSubscriptionContext.Provider>
								</Internals.SequenceManagerProvider>
							</Internals.OverrideIdsToNodePathsGettersContext.Provider>
						</Internals.TimelineContext.Provider>
					</Internals.VideoProvider>
				</Internals.CompositionManager.Provider>
			</Internals.CanUseRemotionHooksProvider>
		</Internals.RemotionEnvironmentContext>
	);
};

test('TransitionSeries registers with its own visual mode identity', async () => {
	const registeredSequences: RegisteredSequence[] = [];
	const div = document.createElement('div');
	const root = createRoot(div);
	const transitionSeriesStack = 'Error\n    at UserAuthoredTransitionSeries';
	const childSequenceStack =
		'Error\n    at UserAuthoredTransitionSeriesSequence';
	const ConnectedComposition: React.FC = () => null;

	root.render(
		<SequenceTestWrapper
			onRegisterSequence={(sequence) => {
				registeredSequences.push(sequence);
			}}
			overrideIdToNodePathMappings={{}}
			propStatuses={{}}
			dragOverrides={{}}
		>
			<TransitionSeries
				{...({
					_remotionInternalStack: transitionSeriesStack,
				} as {readonly _remotionInternalStack: string})}
			>
				<TransitionSeries.Sequence
					durationInFrames={10}
					trimBefore={4}
					{...({
						_remotionInternalStack: childSequenceStack,
					} as {readonly _remotionInternalStack: string})}
				>
					<ConnectedComposition />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</SequenceTestWrapper>,
	);

	await new Promise((resolve) => setTimeout(resolve, 0));

	root.unmount();

	expect(
		registeredSequences.some(
			(sequence) =>
				sequence.displayName === '<TransitionSeries>' &&
				sequence.getStack() === transitionSeriesStack &&
				sequence.controls?.componentIdentity ===
					'dev.remotion.transitions.TransitionSeries',
		),
	).toBe(true);
	expect(
		registeredSequences.some(
			(sequence) =>
				sequence.getStack() === transitionSeriesStack &&
				sequence.controls?.componentIdentity ===
					'dev.remotion.remotion.Sequence',
		),
	).toBe(false);
	expect(
		registeredSequences.some(
			(sequence) =>
				sequence.displayName === '<TS.Sequence>' &&
				sequence.getStack() === childSequenceStack &&
				sequence.controls?.componentIdentity ===
					'dev.remotion.transitions.TransitionSeries.Sequence' &&
				sequence.controls.runtimeValues.getSnapshot().durationInFrames === 10 &&
				sequence.controls.runtimeValues.getSnapshot().trimBefore === 4 &&
				sequence.trimBefore === 4,
		),
	).toBe(true);
	expect(
		registeredSequences.some(
			(sequence) =>
				sequence.displayName === '<TS.Sequence>' &&
				sequence.singleChildComponent === ConnectedComposition,
		),
	).toBe(true);
});

test('TransitionSeries.Transition and Overlay register at their rendered timeline ranges', async () => {
	const registeredSequences = new Map<string, RegisteredSequence>();
	const div = document.createElement('div');
	const root = createRoot(div);
	const transitionStack = 'Error\n    at UserAuthoredTransition';
	const overlayStack = 'Error\n    at UserAuthoredOverlay';
	const pendingRegistrationStacks = new Set([transitionStack, overlayStack]);
	let resolveRegistrations: () => void = () => undefined;
	const registrations = new Promise<void>((resolve) => {
		resolveRegistrations = resolve;
	});

	root.render(
		<SequenceTestWrapper
			onRegisterSequence={(sequence) => {
				const stack = sequence.getStack();
				if (stack === null || !pendingRegistrationStacks.has(stack)) {
					return;
				}

				registeredSequences.set(stack, sequence);
				pendingRegistrationStacks.delete(stack);
				if (pendingRegistrationStacks.size === 0) {
					resolveRegistrations();
				}
			}}
			overrideIdToNodePathMappings={{}}
			propStatuses={{}}
			dragOverrides={{}}
		>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={40}>
					First
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					timing={linearTiming({durationInFrames: 10})}
					{...({
						_remotionInternalStack: transitionStack,
					} as {readonly _remotionInternalStack: string})}
				/>
				<TransitionSeries.Sequence durationInFrames={30}>
					Second
				</TransitionSeries.Sequence>
				<TransitionSeries.Overlay
					durationInFrames={12}
					offset={2}
					{...({
						_remotionInternalStack: overlayStack,
					} as {readonly _remotionInternalStack: string})}
				>
					Overlay
				</TransitionSeries.Overlay>
				<TransitionSeries.Sequence durationInFrames={50}>
					Third
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</SequenceTestWrapper>,
	);

	await registrations;

	const transition = registeredSequences.get(transitionStack);
	const overlay = registeredSequences.get(overlayStack);

	root.unmount();

	expect(transition?.displayName).toBe('<TS.Transition>');
	expect(transition?.controls?.componentIdentity).toBe(
		'dev.remotion.transitions.TransitionSeries.Transition',
	);
	expect(transition?.from).toBe(30);
	expect(transition?.duration).toBe(10);
	expect((transition?.from ?? 0) + (transition?.duration ?? 0)).toBe(40);

	expect(overlay?.displayName).toBe('<TS.Overlay>');
	expect(overlay?.controls?.componentIdentity).toBe(
		'dev.remotion.transitions.TransitionSeries.Overlay',
	);
	// The cut is at frame 60 after subtracting the 10-frame transition.
	// A 12-frame overlay shifted by 2 frames therefore spans frames 56-68.
	expect(overlay?.from).toBe(56);
	expect(overlay?.duration).toBe(12);
	expect((overlay?.from ?? 0) + (overlay?.duration ?? 0)).toBe(68);
});

test('TransitionSeries.Sequence timing overrides cascade to later sequences', async () => {
	const registeredSequences: RegisteredSequence[] = [];
	const div = document.createElement('div');
	const root = createRoot(div);
	const firstStack = 'Error\n    at FirstTransitionSeriesSequence';
	const secondStack = 'Error\n    at SecondTransitionSeriesSequence';
	const transitionStack = 'Error\n    at TransitionBetweenSequences';
	let pendingRegistrationStacks = new Set<string>();
	let resolveRegistrations: () => void = () => undefined;
	const onRegisterSequence = (sequence: RegisteredSequence) => {
		registeredSequences.push(sequence);
		pendingRegistrationStacks.delete(sequence.getStack() ?? '');
		if (pendingRegistrationStacks.size === 0) {
			resolveRegistrations();
		}
	};

	const renderTransitionSeries = ({
		overrideIdToNodePathMappings,
		propStatuses,
		dragOverrides,
	}: {
		overrideIdToNodePathMappings: OverrideIdToNodePaths;
		propStatuses: PropStatuses;
		dragOverrides: DragOverrides;
	}) => {
		pendingRegistrationStacks = new Set([
			firstStack,
			secondStack,
			transitionStack,
		]);
		const registrations = new Promise<void>((resolve) => {
			resolveRegistrations = resolve;
		});
		root.render(
			<SequenceTestWrapper
				frame={7}
				onRegisterSequence={onRegisterSequence}
				overrideIdToNodePathMappings={overrideIdToNodePathMappings}
				propStatuses={propStatuses}
				dragOverrides={dragOverrides}
			>
				<TransitionSeries>
					<TransitionSeries.Sequence
						durationInFrames={10}
						trimBefore={2}
						{...({
							_remotionInternalStack: firstStack,
						} as {readonly _remotionInternalStack: string})}
					>
						First
					</TransitionSeries.Sequence>
					<TransitionSeries.Transition
						timing={linearTiming({durationInFrames: 5})}
						{...({
							_remotionInternalStack: transitionStack,
						} as {readonly _remotionInternalStack: string})}
					/>
					<TransitionSeries.Sequence
						durationInFrames={20}
						{...({
							_remotionInternalStack: secondStack,
						} as {readonly _remotionInternalStack: string})}
					>
						Second
					</TransitionSeries.Sequence>
				</TransitionSeries>
			</SequenceTestWrapper>,
		);
		return registrations;
	};

	await renderTransitionSeries({
		overrideIdToNodePathMappings: {},
		propStatuses: {},
		dragOverrides: {},
	});

	const firstSequence = registeredSequences.find(
		(sequence) => sequence.getStack() === firstStack,
	);
	if (!firstSequence?.controls) {
		throw new Error('Expected the first sequence to be interactive');
	}

	const firstSequenceControls = firstSequence.controls;

	const nodePath = {
		absolutePath: '/src/Composition.tsx',
		nodePath: ['body', 0],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	};
	const subscriptionKey = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const makeTimingOverride = ({
		durationInFrames,
		trimBefore,
	}: {
		durationInFrames: number;
		trimBefore: number;
	}) => ({
		overrideIdToNodePathMappings: {
			[firstSequenceControls.overrideId]: nodePath,
		},
		propStatuses: {
			[subscriptionKey]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable' as const,
				canUpdate: true as const,
				props: {
					durationInFrames: {
						status: 'static' as const,
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 10,
					},
					trimBefore: {
						status: 'static' as const,
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 2,
					},
				},
				effects: [],
			},
		},
		dragOverrides: {
			[subscriptionKey]: {
				durationInFrames: Internals.makeStaticDragOverride(durationInFrames),
				trimBefore: Internals.makeStaticDragOverride(trimBefore),
			},
		},
	});

	await renderTransitionSeries(
		makeTimingOverride({durationInFrames: 7, trimBefore: 5}),
	);

	const updatedFirstSequence = registeredSequences.findLast(
		(sequence) => sequence.getStack() === firstStack,
	);
	const updatedSecondSequence = registeredSequences.findLast(
		(sequence) => sequence.getStack() === secondStack,
	);
	const updatedTransition = registeredSequences.findLast(
		(sequence) => sequence.getStack() === transitionStack,
	);

	expect(updatedFirstSequence?.duration).toBe(7);
	expect(updatedFirstSequence?.trimBefore).toBe(5);
	expect(updatedFirstSequence?.from).toBe(0);
	expect(updatedTransition?.from).toBe(2);
	expect(updatedTransition?.duration).toBe(5);
	expect(updatedSecondSequence?.duration).toBe(20);
	expect(updatedSecondSequence?.from).toBe(2);

	registeredSequences.length = 0;
	await renderTransitionSeries(
		makeTimingOverride({durationInFrames: 18, trimBefore: 7}),
	);

	const repeatedlyUpdatedFirstSequence = registeredSequences.find(
		(sequence) => sequence.getStack() === firstStack,
	);
	const repeatedlyUpdatedSecondSequence = registeredSequences.find(
		(sequence) => sequence.getStack() === secondStack,
	);
	const repeatedlyUpdatedTransition = registeredSequences.find(
		(sequence) => sequence.getStack() === transitionStack,
	);
	expect(repeatedlyUpdatedFirstSequence?.duration).toBe(18);
	expect(repeatedlyUpdatedFirstSequence?.trimBefore).toBe(7);
	expect(repeatedlyUpdatedTransition?.from).toBe(13);
	expect(repeatedlyUpdatedSecondSequence?.from).toBe(13);

	root.unmount();
});

test('TransitionSeries drops a dangling overlay while a sequence deletion is pending', async () => {
	const absolutePath = '/comp.tsx';
	const node = (id: string) => ({absolutePath, nodePath: [id]});
	const stack = (id: string) => `Error\n    at ${id}`;
	const withStack = (id: string) =>
		({_remotionInternalStack: stack(id)}) as {
			readonly _remotionInternalStack: string;
		};
	for (const id of ['s1', 'o1', 's2', 'o2', 's3']) {
		Internals.OptimisticSequenceDeletion.register(stack(id), node(id));
	}

	const revision = 1;
	Internals.OptimisticSequenceDeletion.set([node('s2')], revision, true);

	const div = document.createElement('div');
	const root = createRoot(div);
	try {
		const render = (frame: number) => {
			root.render(
				<SequenceTestWrapper
					frame={frame}
					onRegisterSequence={() => undefined}
					overrideIdToNodePathMappings={{}}
					propStatuses={{}}
					dragOverrides={{}}
				>
					<TransitionSeries>
						<TransitionSeries.Sequence
							durationInFrames={60}
							{...withStack('s1')}
						>
							A
						</TransitionSeries.Sequence>
						<TransitionSeries.Overlay
							durationInFrames={20}
							{...withStack('o1')}
						>
							O1
						</TransitionSeries.Overlay>
						<TransitionSeries.Sequence
							durationInFrames={60}
							{...withStack('s2')}
						>
							B
						</TransitionSeries.Sequence>
						<TransitionSeries.Overlay
							durationInFrames={30}
							{...withStack('o2')}
						>
							O2
						</TransitionSeries.Overlay>
						<TransitionSeries.Sequence
							durationInFrames={60}
							{...withStack('s3')}
						>
							C
						</TransitionSeries.Sequence>
					</TransitionSeries>
				</SequenceTestWrapper>,
			);
		};

		// Without the pending deletion rule this throws: "<TransitionSeries.Overlay />
		// must not be followed by another <TransitionSeries.Overlay />".
		render(55);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(div.textContent).toBe('AO1');

		// The second overlay went with the deleted sequence, so the first one now
		// leads into the third sequence.
		render(65);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(div.textContent).toBe('CO1');
	} finally {
		root.unmount();
		Internals.OptimisticSequenceDeletion.rollback([node('s2')], revision);
	}
});
