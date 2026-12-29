import type {
	OverrideIdToNodePaths,
	RuntimeValueSnapshot,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import type {EditorController} from './editor-controller';
import {getEditorControllerInternals} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {EditorHover} from './hover';
import {createTimelineRanges} from './keyframe-ranges';
import type {EditorOptimisticValue} from './optimistic-value';
import {
	getEditorSelectionItemKey,
	type EditorSelectionItem,
	type EditorSelectionSnapshot,
} from './selection';
import type {EditorSequenceNodePathRemapping} from './sequence-node-path-remapping';

/**
 * The part of a `MessagePort` that the connection uses. Wrap a port to share
 * it with your own messages.
 */
export type EditorControllerPort = {
	readonly postMessage: (message: unknown) => void;
	readonly addEventListener: (
		type: 'message',
		listener: (event: {readonly data: unknown}) => void,
	) => void;
	readonly removeEventListener: (
		type: 'message',
		listener: (event: {readonly data: unknown}) => void,
	) => void;
	readonly start?: () => void;
};

export type EditorControllerConnection = {
	readonly disconnect: () => void;
};

type SerializedSequence = {
	readonly data: Record<string, unknown>;
	readonly stack: string | null;
	readonly frame: number | null;
	readonly controls: Record<string, unknown> | null;
	readonly runtimeValues: RuntimeValueSnapshot | null;
	readonly effects: readonly unknown[];
	readonly effectRuntimeValues: readonly RuntimeValueSnapshot[] | null;
	readonly singleChildComponent: string | null;
};

type SequenceValues = {
	readonly id: string;
	readonly frame: number | null;
	readonly runtimeValues: RuntimeValueSnapshot | null;
	readonly effectRuntimeValues: readonly RuntimeValueSnapshot[] | null;
};

type ReplicatedState =
	| {readonly name: 'selection'; readonly value: EditorSelectionSnapshot}
	| {readonly name: 'hover'; readonly value: EditorHover | null}
	| {readonly name: 'nodePaths'; readonly value: OverrideIdToNodePaths};

type Command =
	| {
			readonly name: 'set-optimistic-value';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly effectIndex: number | null;
			readonly key: string;
			readonly value: EditorOptimisticValue;
	  }
	| {
			readonly name: 'clear-optimistic-values';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly name: 'queue-remappings' | 'remap';
			readonly remappings: readonly EditorSequenceNodePathRemapping[];
	  };

type Message =
	// The preview owns the state. `seq` counts the changes of the editor,
	// `ack` is the last of them that the preview applied.
	| ({readonly type: 'state'; readonly seq: number} & ReplicatedState)
	| ({readonly type: 'state'; readonly ack: number} & ReplicatedState)
	| {readonly type: 'sequences'; readonly sequences: SerializedSequence[]}
	| {readonly type: 'values'; readonly values: SequenceValues[]}
	| ({readonly type: 'command'} & Command);

const MAX_DEPTH = 32;

/**
 * A copy that `postMessage()` accepts: functions, symbols, DOM nodes and
 * class instances are left out.
 */
const toCloneable = (
	value: unknown,
	depth: number,
	seen: WeakSet<object>,
): unknown => {
	if (value === null || typeof value !== 'object') {
		return typeof value === 'function' || typeof value === 'symbol'
			? undefined
			: value;
	}

	if (depth > MAX_DEPTH || seen.has(value)) {
		return undefined;
	}

	if (Array.isArray(value)) {
		seen.add(value);
		const items = value.map((item) => toCloneable(item, depth + 1, seen));
		seen.delete(value);
		return items;
	}

	const prototype = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null) {
		return undefined;
	}

	seen.add(value);
	const copy: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(value)) {
		const cloned = toCloneable(item, depth + 1, seen);
		if (cloned !== undefined) {
			copy[key] = cloned;
		}
	}

	seen.delete(value);
	return copy;
};

const cloneable = <T>(value: T): T => toCloneable(value, 0, new WeakSet()) as T;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === 'string');

const isNullableNumber = (value: unknown): value is number | null =>
	value === null || (typeof value === 'number' && Number.isFinite(value));

const isSnapshot = (value: unknown): value is RuntimeValueSnapshot =>
	isRecord(value);

const isNullableSnapshots = (
	value: unknown,
): value is readonly RuntimeValueSnapshot[] | null =>
	value === null || (Array.isArray(value) && value.every(isSnapshot));

const isSubscriptionKey = (value: unknown): boolean =>
	isRecord(value) &&
	typeof value.absolutePath === 'string' &&
	Array.isArray(value.nodePath) &&
	isStringArray(value.sequenceKeys) &&
	Array.isArray(value.effectKeys) &&
	value.effectKeys.every(isStringArray) &&
	(value.videoConfigValues === null || isRecord(value.videoConfigValues));

const isNodePathInfo = (value: unknown): value is SequenceNodePathInfo =>
	isRecord(value) &&
	isSubscriptionKey(value.sequenceSubscriptionKey) &&
	isStringArray(value.auxiliaryKeys) &&
	typeof value.index === 'number' &&
	typeof value.numberOfSequencesWithThisNodePath === 'number' &&
	typeof value.supportsEffects === 'boolean';

const isSelectionItem = (value: unknown): value is EditorSelectionItem => {
	if (!isRecord(value)) {
		return false;
	}

	if (value.type === 'guide') {
		return typeof value.guideId === 'string';
	}

	if (!isNodePathInfo(value.nodePathInfo)) {
		return false;
	}

	switch (value.type) {
		case 'sequence':
		case 'marker':
		case 'sequence-all-effects':
			return true;
		case 'marker-prop':
			return value.key === 'children';
		case 'sequence-prop':
			return typeof value.key === 'string';
		case 'sequence-effect':
			return typeof value.i === 'number';
		case 'sequence-effect-prop':
			return typeof value.i === 'number' && typeof value.key === 'string';
		case 'keyframe':
			return typeof value.frame === 'number';
		case 'easing':
			return (
				typeof value.fromFrame === 'number' &&
				typeof value.toFrame === 'number' &&
				typeof value.segmentIndex === 'number'
			);
		default:
			return false;
	}
};

const isSelection = (value: unknown): value is EditorSelectionSnapshot =>
	isRecord(value) &&
	Array.isArray(value.selectedItems) &&
	value.selectedItems.every(isSelectionItem) &&
	(value.anchor === null || isSelectionItem(value.anchor));

const isHover = (value: unknown): value is EditorHover | null =>
	value === null ||
	(isRecord(value) &&
		typeof value.key === 'string' &&
		typeof value.nodePathKey === 'string' &&
		(value.source === 'canvas' || value.source === 'timeline'));

const isNodePaths = (value: unknown): value is OverrideIdToNodePaths =>
	isRecord(value) && Object.values(value).every(isSubscriptionKey);

const isRemappings = (
	value: unknown,
): value is readonly EditorSequenceNodePathRemapping[] =>
	Array.isArray(value) &&
	value.every(
		(item) =>
			isRecord(item) &&
			typeof item.filePath === 'string' &&
			(item.oldNodePath === null || Array.isArray(item.oldNodePath)) &&
			(item.newNodePath === null || Array.isArray(item.newNodePath)),
	);

// A function cannot cross a MessagePort. Sample only its input clock at
// registration. An extended media callback can outlive its first appearance.
const serializePlaybackRateCurve = (
	sequence: TSequence,
	timelineRanges: ReturnType<typeof createTimelineRanges>,
) => {
	const curve = sequence.playbackRateCurve;
	if (!curve) return null;
	let end = sequence.duration;
	if (curve.behavior === 'repeat' && sequence.loopDisplay) {
		end = sequence.loopDisplay.durationInFrames;
	} else if (
		curve.behavior === 'extend' &&
		sequence.parent !== null &&
		(sequence.type === 'audio' || sequence.type === 'video')
	) {
		const {keyframeTiming} = timelineRanges.getLayerTiming(sequence, null);
		for (const range of keyframeTiming.callback()) {
			end = Math.max(end, range.source + (range.end - range.from) * range.rate);
		}
	}

	const rates: number[] = [];
	if (Number.isFinite(end)) {
		for (let frame = 0; frame < end; frame++) {
			rates.push(Internals.getPlaybackRateAtFrame(curve.rate, frame));
		}
	}

	return {behavior: curve.behavior, rates};
};

const isSerializedSequence = (value: unknown): value is SerializedSequence => {
	if (!isRecord(value) || !isRecord(value.data)) {
		return false;
	}

	const {data, controls} = value;
	return (
		typeof data.id === 'string' &&
		typeof data.displayName === 'string' &&
		typeof data.type === 'string' &&
		(data.parent === null || typeof data.parent === 'string') &&
		typeof data.showInTimeline === 'boolean' &&
		typeof data.isInsideSeries === 'boolean' &&
		typeof data.from === 'number' &&
		typeof data.duration === 'number' &&
		typeof data.sequencePlaybackRate === 'number' &&
		(data.playbackRateCurve === null ||
			(isRecord(data.playbackRateCurve) &&
				(data.playbackRateCurve.behavior === 'repeat' ||
					data.playbackRateCurve.behavior === 'extend') &&
				Array.isArray(data.playbackRateCurve.rates) &&
				data.playbackRateCurve.rates.every(
					(rate) =>
						typeof rate === 'number' && Number.isFinite(rate) && rate > 0,
				))) &&
		isNullableNumber(data.trimBefore) &&
		isNullableNumber(data.timelineOrder) &&
		isNullableNumber(data.premountDisplay) &&
		isNullableNumber(data.postmountDisplay) &&
		isNullableNumber(data.frozenFrame) &&
		(data.documentationLink === null ||
			typeof data.documentationLink === 'string') &&
		(data.marker === null || isRecord(data.marker)) &&
		(data.loopDisplay === undefined || isRecord(data.loopDisplay)) &&
		(value.stack === null || typeof value.stack === 'string') &&
		isNullableNumber(value.frame) &&
		(controls === null ||
			(isRecord(controls) &&
				typeof controls.overrideId === 'string' &&
				typeof controls.componentName === 'string' &&
				typeof controls.supportsEffects === 'boolean' &&
				(controls.componentIdentity === null ||
					typeof controls.componentIdentity === 'string') &&
				(controls.videoConfigValues === null ||
					isRecord(controls.videoConfigValues)) &&
				isRecord(controls.schema) &&
				isSnapshot(value.runtimeValues))) &&
		Array.isArray(value.effects) &&
		value.effects.every(isRecord) &&
		isNullableSnapshots(value.effectRuntimeValues) &&
		(value.singleChildComponent === null ||
			typeof value.singleChildComponent === 'string')
	);
};

const isSequenceValues = (value: unknown): value is SequenceValues =>
	isRecord(value) &&
	typeof value.id === 'string' &&
	isNullableNumber(value.frame) &&
	(value.runtimeValues === null || isSnapshot(value.runtimeValues)) &&
	isNullableSnapshots(value.effectRuntimeValues);

const isState = (value: Record<string, unknown>): boolean =>
	(value.name === 'selection' && isSelection(value.value)) ||
	(value.name === 'hover' && isHover(value.value)) ||
	(value.name === 'nodePaths' && isNodePaths(value.value));

const isCommand = (value: Record<string, unknown>): boolean => {
	switch (value.name) {
		case 'set-optimistic-value':
			return (
				isNodePathInfo(value.nodePathInfo) &&
				isNullableNumber(value.effectIndex) &&
				typeof value.key === 'string' &&
				isRecord(value.value)
			);
		case 'clear-optimistic-values':
			return isNodePathInfo(value.nodePathInfo);
		case 'queue-remappings':
		case 'remap':
			return isRemappings(value.remappings);
		default:
			return false;
	}
};

const selectionsAreEqual = (
	a: EditorSelectionSnapshot,
	b: EditorSelectionSnapshot,
) => {
	const key = (item: EditorSelectionItem | null) =>
		item === null ? null : getEditorSelectionItemKey(item);
	return (
		a.selectedItems.length === b.selectedItems.length &&
		a.selectedItems.every(
			(item, index) => key(item) === key(b.selectedItems[index]),
		) &&
		key(a.anchor) === key(b.anchor)
	);
};

/**
 * Keeps the controller of the editor and the controller of the preview in
 * sync over a `MessagePort`, for a preview that runs in another document,
 * such as a sandboxed or cross-origin iframe.
 *
 * Call it with `side: 'preview'` in the document that renders `<Canvas>`, and
 * with `side: 'editor'` in the document that renders the interface. The
 * editor treats every message as untrusted and ignores malformed ones.
 */
export const connectEditorController = ({
	controller,
	port,
	side,
}: {
	readonly controller: EditorController;
	readonly port: EditorControllerPort;
	readonly side: 'editor' | 'preview';
}): EditorControllerConnection => {
	const internals = getEditorControllerInternals(controller);
	let disconnected = false;
	let applyingRemote = false;
	const cleanups: (() => void)[] = [];

	const send = (message: Message) => {
		if (!disconnected) {
			port.postMessage(message);
		}
	};

	const readState = (name: ReplicatedState['name']): ReplicatedState => {
		if (name === 'selection') {
			return {name, value: cloneable(controller.selection.getSnapshot())};
		}

		if (name === 'hover') {
			return {name, value: controller.hover.getSnapshot()};
		}

		return {name, value: cloneable(internals.nodePaths.getSnapshot())};
	};

	const applyState = (state: ReplicatedState) => {
		applyingRemote = true;
		try {
			if (state.name === 'selection') {
				if (
					!selectionsAreEqual(controller.selection.getSnapshot(), state.value)
				) {
					controller.selection.setSnapshot(state.value);
				}
			} else if (state.name === 'hover') {
				controller.hover.setHoveredSequence(state.value);
			} else {
				controller.setSequenceNodePaths(state.value);
			}
		} finally {
			applyingRemote = false;
		}
	};

	const subscribeToState = (
		name: ReplicatedState['name'],
		onLocalChange: () => void,
	) => {
		const onChange = () => {
			if (!applyingRemote) {
				onLocalChange();
			}
		};

		const store = name === 'nodePaths' ? internals.nodePaths : controller[name];
		cleanups.push(store.subscribe(onChange));
	};

	const stateNames = ['nodePaths', 'selection', 'hover'] as const;
	let onMessage: (message: Record<string, unknown>) => void;

	if (side === 'preview') {
		const acks = {selection: 0, hover: 0, nodePaths: 0};
		const componentTokens = new WeakMap<object, string>();
		let nextComponentToken = 0;
		// What the editor has, to send only the values that changed.
		let sent = new Map<string, {sequence: TSequence; values: SequenceValues}>();

		const readValues = (sequence: TSequence): SequenceValues => ({
			id: sequence.id,
			frame: sequence.getCurrentFrame?.() ?? null,
			runtimeValues: sequence.controls?.runtimeValues.getSnapshot() ?? null,
			effectRuntimeValues:
				sequence.effectRuntimeValues?.map((store) => store.getSnapshot()) ??
				null,
		});

		const serializeValues = (values: SequenceValues): SequenceValues => ({
			id: values.id,
			frame: values.frame,
			runtimeValues: cloneable(values.runtimeValues),
			effectRuntimeValues: cloneable(values.effectRuntimeValues),
		});

		const sendSequences = () => {
			const sequences = controller.layers.getSequences();
			const timelineRanges = createTimelineRanges(
				new Map(sequences.map((sequence) => [sequence.id, sequence])),
			);
			sent = new Map();
			send({
				type: 'sequences',
				sequences: sequences.map((sequence) => {
					const {
						getStack,
						getCurrentFrame: _getCurrentFrame,
						controls,
						refForOutline: _refForOutline,
						effects,
						effectRuntimeValues: _effectRuntimeValues,
						singleChildComponent,
						getSingleChildProps: _getSingleChildProps,
						playbackRateCurve: _playbackRateCurve,
						...data
					} = sequence;
					let componentToken: string | null = null;
					if (
						(typeof singleChildComponent === 'object' ||
							typeof singleChildComponent === 'function') &&
						singleChildComponent !== null
					) {
						componentToken = componentTokens.get(singleChildComponent) ?? null;
						if (componentToken === null) {
							componentToken = `component-${nextComponentToken++}`;
							componentTokens.set(singleChildComponent, componentToken);
						}
					}

					const values = readValues(sequence);
					sent.set(sequence.id, {sequence, values});
					const serialized = serializeValues(values);
					let serializedControls: Record<string, unknown> | null = null;
					if (controls !== null) {
						const {runtimeValues: _runtimeValues, ...controlsData} = controls;
						serializedControls = cloneable(controlsData);
					}

					return {
						data: {
							...cloneable(data),
							playbackRateCurve: serializePlaybackRateCurve(
								sequence,
								timelineRanges,
							),
						},
						stack: getStack(),
						frame: serialized.frame,
						controls: serializedControls,
						runtimeValues: serialized.runtimeValues,
						effects: cloneable(effects) as readonly unknown[],
						effectRuntimeValues: serialized.effectRuntimeValues,
						singleChildComponent: componentToken,
					};
				}),
			});
		};

		// Runtime values and sequence frames change while the video plays,
		// without the timeline being published again.
		const sendChangedValues = () => {
			const changed: SequenceValues[] = [];
			for (const entry of sent.values()) {
				const next = readValues(entry.sequence);
				const previous = entry.values;
				if (
					next.frame === previous.frame &&
					next.runtimeValues === previous.runtimeValues &&
					(next.effectRuntimeValues?.length ?? -1) ===
						(previous.effectRuntimeValues?.length ?? -1) &&
					(next.effectRuntimeValues ?? []).every(
						(snapshot, index) =>
							snapshot === previous.effectRuntimeValues?.[index],
					)
				) {
					continue;
				}

				entry.values = next;
				changed.push(serializeValues(next));
			}

			if (changed.length > 0) {
				send({type: 'values', values: changed});
			}
		};

		const useAnimationFrame = typeof requestAnimationFrame === 'function';
		let scheduled: number | ReturnType<typeof setTimeout> | null = null;
		const tick = () => {
			sendChangedValues();
			scheduled = useAnimationFrame
				? requestAnimationFrame(tick)
				: setTimeout(tick, 16);
		};

		scheduled = useAnimationFrame
			? requestAnimationFrame(tick)
			: setTimeout(tick, 16);
		cleanups.push(() => {
			if (scheduled === null) {
				return;
			}

			if (useAnimationFrame) {
				cancelAnimationFrame(scheduled as number);
			} else {
				clearTimeout(scheduled);
			}
		});

		const sendState = (name: ReplicatedState['name']) => {
			send({type: 'state', ack: acks[name], ...readState(name)});
		};

		cleanups.push(controller.layers.subscribe(sendSequences));
		for (const name of stateNames) {
			subscribeToState(name, () => sendState(name));
		}

		onMessage = (message) => {
			if (message.type === 'state' && typeof message.seq === 'number') {
				if (!isState(message)) {
					return;
				}

				const state = message as unknown as ReplicatedState;
				acks[state.name] = message.seq;
				applyState(state);
				// Also when nothing changed, to acknowledge the change.
				sendState(state.name);
				return;
			}

			if (message.type !== 'command' || !isCommand(message)) {
				return;
			}

			const command = message as unknown as Command;
			if (command.name === 'set-optimistic-value') {
				controller.optimisticValues.set({
					nodePathInfo: command.nodePathInfo,
					effectIndex: command.effectIndex,
					key: command.key,
					value: command.value,
				});
			} else if (command.name === 'clear-optimistic-values') {
				controller.optimisticValues.clear(command.nodePathInfo);
			} else if (command.name === 'queue-remappings') {
				controller.queueSequenceNodePathRemappings(command.remappings);
			} else {
				controller.remapSequenceNodePaths(command.remappings);
			}
		};

		sendSequences();
		for (const name of stateNames) {
			sendState(name);
		}
	} else {
		const seqs = {selection: 0, hover: 0, nodePaths: 0};
		type Live = {
			sequence: TSequence;
			frame: number | null;
			runtimeValues: ReturnType<
				typeof Internals.createRuntimeValueStore<RuntimeValueSnapshot>
			> | null;
			effectRuntimeValues: ReturnType<
				typeof Internals.createRuntimeValueStore<RuntimeValueSnapshot>
			>[];
		};
		let live = new Map<string, Live>();

		const applyValues = (entry: Live, values: SequenceValues) => {
			entry.frame = values.frame;
			if (values.runtimeValues !== null) {
				entry.runtimeValues?.setSnapshot(values.runtimeValues);
			}

			values.effectRuntimeValues?.forEach((snapshot, index) => {
				entry.effectRuntimeValues[index]?.setSnapshot(snapshot);
			});
		};

		for (const name of stateNames) {
			subscribeToState(name, () => {
				seqs[name]++;
				send({type: 'state', seq: seqs[name], ...readState(name)});
			});
		}

		internals.setRemote({
			setOptimisticValue: ({nodePathInfo, effectIndex, key, value}) =>
				send({
					type: 'command',
					name: 'set-optimistic-value',
					nodePathInfo: cloneable(nodePathInfo),
					effectIndex,
					key,
					value: cloneable(value),
				}),
			clearOptimisticValues: (nodePathInfo) =>
				send({
					type: 'command',
					name: 'clear-optimistic-values',
					nodePathInfo: cloneable(nodePathInfo),
				}),
			queueRemappings: (remappings) =>
				send({
					type: 'command',
					name: 'queue-remappings',
					remappings: cloneable(remappings),
				}),
			remap: (remappings) =>
				send({
					type: 'command',
					name: 'remap',
					remappings: cloneable(remappings),
				}),
		});
		cleanups.push(() => {
			internals.setRemote(null);
			internals.clear();
		});

		onMessage = (message) => {
			if (message.type === 'state') {
				if (!isState(message)) {
					return;
				}

				const state = message as unknown as ReplicatedState;
				// A state from before the latest local change would undo it.
				if (message.ack === seqs[state.name]) {
					applyState(state);
				}

				return;
			}

			if (message.type === 'values') {
				if (
					!Array.isArray(message.values) ||
					!message.values.every(isSequenceValues)
				) {
					return;
				}

				for (const values of message.values) {
					const entry = live.get(values.id);
					if (entry) {
						applyValues(entry, values);
					}
				}

				return;
			}

			if (
				message.type !== 'sequences' ||
				!Array.isArray(message.sequences) ||
				!message.sequences.every(isSerializedSequence)
			) {
				return;
			}

			const nextLive = new Map<string, Live>();
			for (const serialized of message.sequences as SerializedSequence[]) {
				const id = serialized.data.id as string;
				if (nextLive.has(id)) {
					continue;
				}

				// Stores are kept while a sequence stays, so subscribers of the
				// runtime values are not resubscribed on every publish.
				const previous = live.get(id);
				const effectCount = serialized.effectRuntimeValues?.length ?? 0;
				const entry: Live = {
					sequence: null as unknown as TSequence,
					frame: null,
					runtimeValues:
						serialized.runtimeValues === null
							? null
							: (previous?.runtimeValues ??
								Internals.createRuntimeValueStore(serialized.runtimeValues)),
					effectRuntimeValues: (serialized.effectRuntimeValues ?? []).map(
						(snapshot, index) =>
							previous?.effectRuntimeValues.length === effectCount
								? previous.effectRuntimeValues[index]
								: Internals.createRuntimeValueStore(snapshot),
					),
				};
				applyValues(entry, {
					id,
					frame: serialized.frame,
					runtimeValues: serialized.runtimeValues,
					effectRuntimeValues: serialized.effectRuntimeValues,
				});
				const curve = serialized.data.playbackRateCurve as {
					rates: number[];
					behavior: 'repeat' | 'extend';
				} | null;
				entry.sequence = {
					...serialized.data,
					playbackRateCurve: curve
						? {
								behavior: curve.behavior,
								rate: (frame: number) =>
									curve.rates[frame] ?? curve.rates.at(-1) ?? 1,
							}
						: null,
					getStack: () => serialized.stack,
					getCurrentFrame:
						serialized.frame === null ? null : () => entry.frame ?? 0,
					controls:
						serialized.controls === null || entry.runtimeValues === null
							? null
							: {
									...serialized.controls,
									runtimeValues: entry.runtimeValues.store,
								},
					// The element is in the other document.
					refForOutline: null,
					effects: serialized.effects,
					effectRuntimeValues:
						serialized.effectRuntimeValues === null
							? null
							: entry.effectRuntimeValues.map(({store}) => store),
					singleChildComponent: serialized.singleChildComponent ?? undefined,
					getSingleChildProps: null,
				} as unknown as TSequence;
				nextLive.set(id, entry);
			}

			live = nextLive;
			internals.setSequences(
				[...nextLive.values()].map(({sequence}) => sequence),
			);
		};
	}

	const listener = (event: {readonly data: unknown}) => {
		if (!disconnected && isRecord(event.data)) {
			onMessage(event.data);
		}
	};

	port.addEventListener('message', listener);
	port.start?.();

	return {
		disconnect: () => {
			if (disconnected) {
				return;
			}

			disconnected = true;
			port.removeEventListener('message', listener);
			for (const cleanup of cleanups) {
				cleanup();
			}
		},
	};
};
