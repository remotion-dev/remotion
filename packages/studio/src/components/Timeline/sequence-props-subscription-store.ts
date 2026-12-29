import {
	getAllSchemaKeys,
	getAssetSchemaKeys,
	stringifySequenceSubscriptionKey,
	type UnsubscribeFromSequencePropsRequest,
	type UpdateSequencePropsSubscriptionRequest,
	type SequencePropsSubscriptionUpdate,
} from '@remotion/studio-shared';
import type {
	JsxComponentIdentity,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import {
	getPendingSequenceNodePathMutations,
	SequenceSourceReadCancelledError,
} from '../../helpers/sequence-node-path-mutations';
import {waitForSourceMutationQueue} from '../../helpers/source-mutation-queue';
import {
	subscribeToSequenceProps,
	unsubscribeFromSequenceProps,
	updateSequencePropsSubscription,
} from '../sequence-props-api';
import type {SetPropStatuses} from './save-sequence-prop';

type Key = string;

type SubscribeResult = Awaited<ReturnType<typeof subscribeToSequenceProps>>;

type ApplyResult = (result: SubscribeResult) => void;

// What a mounted instance knows about the source of its node. The server reads
// the node again when any of it changes.
type Metadata = {
	effects: string[][];
	// The Studio edit that changed the node. Its response may carry the new status.
	revision: string | null;
	line: number;
	column: number;
};

type Entry = {
	promise: Promise<SubscribeResult>;
	subscription: Promise<UnsubscribeFromSequencePropsRequest | null>;
	listeners: Set<Subscriber>;
	lastAppliedByProvider: WeakMap<SetPropStatuses, SubscribeResult>;
	componentIdentity: JsxComponentIdentity | null;
	// `pending` until the server has resolved the source location to a node.
	// `lost` once the node could not be read anymore and has to be found again.
	state: 'pending' | 'resolved' | 'failed' | 'lost';
	nodeKey: Key | null;
	locationKeys: Set<Key>;
	// What the node was last read with, or is being read with. Empty after a
	// read that has to be repeated.
	metadataKey: string;
	effectsKey: string;
	revision: string | null;
	resolvedSubscription: UnsubscribeFromSequencePropsRequest | null;
	pending: Metadata | null;
	cancelled: Metadata | null;
	updating: boolean;
	// Effect edits in flight that return this node's new status, each with the
	// mutations that were already known when it was sent.
	awaitedEdits: Map<UpdateSequencePropsSubscriptionRequest[], Set<string>>;
	editResults: Map<string, {effects: string[][]; result: SubscribeResult}>;
};

// A listener follows its node. It moves when its source location turns out to
// be a node that already has a subscription.
type Subscriber = {
	setPropStatuses: SetPropStatuses;
	applyOnce: ApplyResult;
	applyEach: ApplyResult;
	onLost: () => void;
	onCancelled: () => void;
	entry: Entry;
	metadataKey: string;
	revision: string | null;
};

// A subscription belongs to a JSX node, not to the place it was written at.
// An edit above a node moves its line, and another node can take that line.
const entries = new Set<Entry>();
const entriesByNode = new Map<Key, Entry>();
// Where nodes are in the installed build. Only ever used to find a node.
const entriesByLocation = new Map<Key, Entry>();

// The generated stack distinguishes Fast Refresh instances even when source maps
// resolve both the old and new JSX nodes to the same line and column.
const makeLocationKey = ({
	fileName,
	clientId,
	line,
	column,
	componentIdentity,
	sequenceKeys,
	assetKeys,
	effectKeys,
	stack,
}: {
	fileName: string;
	clientId: string;
	line: number;
	column: number;
	componentIdentity: JsxComponentIdentity | null;
	sequenceKeys: string[];
	assetKeys: string[];
	effectKeys: string[][];
	stack: string | null;
}): Key =>
	`${clientId}\0${fileName}\0${line}\0${column}\0${componentIdentity ?? ''}\0${sequenceKeys.join('\0')}\0${assetKeys.join('\0')}\0${effectKeys.map((keys) => keys.join('\0')).join('\0\0')}\0${stack ?? ''}`;

const makeMetadataKey = ({effects, line, column}: Metadata) =>
	JSON.stringify([effects, line, column]);

const applyToSubscriber = (listener: Subscriber, result: SubscribeResult) => {
	const {lastAppliedByProvider} = listener.entry;
	if (lastAppliedByProvider.get(listener.setPropStatuses) !== result) {
		lastAppliedByProvider.set(listener.setPropStatuses, result);
		listener.applyOnce(result);
	}

	listener.applyEach(result);
};

const applyResult = (entry: Entry, result: SubscribeResult) => {
	for (const listener of entry.listeners) applyToSubscriber(listener, result);
};

const removeEntry = (entry: Entry) => {
	entries.delete(entry);
	if (entry.nodeKey !== null && entriesByNode.get(entry.nodeKey) === entry) {
		entriesByNode.delete(entry.nodeKey);
	}

	entry.nodeKey = null;
	for (const key of entry.locationKeys) {
		if (entriesByLocation.get(key) === entry) entriesByLocation.delete(key);
	}

	entry.locationKeys.clear();
};

// Effect keys are part of the subscription key of a node, and they change when
// its subscription is updated in place. Returns the entry that has the node.
const indexNode = (
	entry: Entry,
	result: Extract<SubscribeResult, {success: true}>,
	subscription: UnsubscribeFromSequencePropsRequest,
) => {
	if (entry.nodeKey !== null && entriesByNode.get(entry.nodeKey) === entry) {
		entriesByNode.delete(entry.nodeKey);
	}

	entry.nodeKey = null;
	const nodeKey = `${subscription.clientId}\0${stringifySequenceSubscriptionKey(result.nodePath)}\0${entry.componentIdentity ?? ''}\0${subscription.assetKeys.join('\0')}`;
	const existing = entriesByNode.get(nodeKey);
	if (existing) return existing;
	entriesByNode.set(nodeKey, entry);
	entry.nodeKey = nodeKey;
	return entry;
};

const updateEntry = async (entry: Entry) => {
	entry.updating = true;
	try {
		const subscription = await entry.subscription;
		if (!subscription) return;
		while (entry.pending && entries.has(entry)) {
			await waitForSourceMutationQueue();
			if (!entries.has(entry)) break;
			const {pending} = entry;
			entry.pending = null;
			try {
				const fromEdit =
					pending.revision === null
						? null
						: entry.editResults.get(pending.revision);
				const result =
					fromEdit &&
					JSON.stringify(fromEdit.effects) === JSON.stringify(pending.effects)
						? fromEdit.result
						: await updateSequencePropsSubscription({
								subscription,
								effects: pending.effects,
							});
				if (fromEdit) {
					for (const revision of entry.editResults.keys()) {
						if (revision === pending.revision) break;
						entry.editResults.delete(revision);
					}
				}

				if (entry.pending || !entries.has(entry)) continue;
				if (!result.success) {
					// The node is not at its path anymore. Its instances find it again
					// from where they are rendered.
					removeEntry(entry);
					entry.state = 'lost';
					unsubscribeFromSequenceProps(subscription).catch(() => {});
					for (const listener of entry.listeners) listener.onLost();
					break;
				}

				entry.promise = Promise.resolve(result);
				indexNode(entry, result, subscription);
				applyResult(entry, result);
			} catch (err) {
				if (!entry.pending) entry.metadataKey = '';
				if (err instanceof SequenceSourceReadCancelledError) {
					// A newer edit of the file is not installed yet. Read again once it is.
					if (!entry.pending) entry.cancelled = pending;
					continue;
				}

				if (!entries.has(entry)) continue;
				Internals.Log.error({logLevel: 'error', tag: null}, err);
			}
		}
	} finally {
		entry.updating = false;
	}
};

const startUpdate = (entry: Entry, metadata: Metadata) => {
	entry.metadataKey = makeMetadataKey(metadata);
	entry.effectsKey = JSON.stringify(metadata.effects);
	if (metadata.revision !== null) entry.revision = metadata.revision;
	entry.pending = metadata;
	entry.cancelled = null;
	if (entry.updating) return;
	updateEntry(entry).catch((err) => {
		if (err instanceof SequenceSourceReadCancelledError || !entries.has(entry))
			return;
		Internals.Log.error({logLevel: 'error', tag: null}, err);
	});
};

const isNode = (
	entry: Entry,
	{absolutePath, nodePath}: {absolutePath: string; nodePath: SequenceNodePath},
) => {
	const subscription = entry.resolvedSubscription;
	return (
		subscription !== null &&
		subscription.nodePath.absolutePath === absolutePath &&
		JSON.stringify(subscription.nodePath.nodePath) === JSON.stringify(nodePath)
	);
};

// The returned requests stay awaited until `finishSequencePropsEffectEdit()`.
export const getSequencePropsForEffectEdit = (
	nodes: {nodePath: SequencePropsSubscriptionKey; effects: string[][]}[],
): UpdateSequencePropsSubscriptionRequest[] => {
	const requests: UpdateSequencePropsSubscriptionRequest[] = [];
	if (nodes.length === 0) return requests;
	const knownMutations = new Set(
		getPendingSequenceNodePathMutations().map(({mutationId}) => mutationId),
	);
	for (const entry of entries) {
		const subscription = entry.resolvedSubscription;
		const node = nodes.find(({nodePath}) => isNode(entry, nodePath));
		if (!node || !subscription) continue;
		requests.push({subscription, effects: node.effects});
		entry.awaitedEdits.set(requests, knownMutations);
	}

	return requests;
};

export const receiveSequencePropsFromEffectEdit = (
	mutationId: string,
	updates: SequencePropsSubscriptionUpdate[],
) => {
	for (const entry of entries) {
		const subscription = entry.resolvedSubscription;
		if (!subscription) continue;
		const update = updates.find(
			({request}) =>
				JSON.stringify(request.subscription) === JSON.stringify(subscription),
		);
		if (update)
			entry.editResults.set(mutationId, {
				effects: update.request.effects,
				result: update.result,
			});
	}
};

export const finishSequencePropsEffectEdit = (
	requests: UpdateSequencePropsSubscriptionRequest[],
) => {
	for (const entry of entries) entry.awaitedEdits.delete(requests);
};

// Whether the edit that caused a mutation delivers the new status of the node
// itself, so that its status from before the edit can stay until then.
export const hasSequencePropsFromEffectEdit = (
	node: {absolutePath: string; nodePath: SequenceNodePath},
	mutationId: string,
): boolean => {
	for (const entry of entries) {
		if (!isNode(entry, node)) continue;
		if (entry.editResults.has(mutationId)) return true;
		for (const knownMutations of entry.awaitedEdits.values()) {
			if (!knownMutations.has(mutationId)) return true;
		}
	}

	return false;
};

// A new build or an edited file gives every location a new meaning.
export const invalidateSequencePropsLocations = () => {
	for (const entry of entriesByLocation.values()) entry.locationKeys.clear();
	entriesByLocation.clear();
};

// Reads are cancelled while an edit of their file is not installed yet.
export const retryCancelledSequencePropsUpdates = () => {
	for (const entry of entries) {
		if (entry.cancelled && !entry.pending) startUpdate(entry, entry.cancelled);
	}
};

type SequencePropsRefresh =
	// The node has to be found again in the changed source.
	| {type: 'source'; nodePath: SequenceNodePath | null}
	// The node keeps its path through the source change that is being installed.
	// `updated` announces an `update` once the edit of the node has settled.
	| {type: 'keep'; updated: boolean}
	// A Studio edit changed the node in place.
	| {type: 'update'; mutationId: string; refreshing: boolean}
	| {type: 'refresh-finished'}
	// `sameBuild` if the previous refresh already installed this build.
	| {type: 'refresh-start'; mutationId: string | null; sameBuild: boolean};
type RefreshListener = (refresh: SequencePropsRefresh) => void;
const refreshListeners = new Map<string, Set<RefreshListener>>();

export const subscribeToSequencePropsRefresh = (
	overrideId: string,
	listener: RefreshListener,
): (() => void) => {
	const listeners = refreshListeners.get(overrideId) ?? new Set();
	listeners.add(listener);
	refreshListeners.set(overrideId, listeners);

	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			refreshListeners.delete(overrideId);
		}
	};
};

export const refreshSequencePropsSubscription = (
	overrideId: string | null,
	refresh: SequencePropsRefresh,
): void => {
	const listenerSets =
		overrideId === null
			? refreshListeners.values()
			: [refreshListeners.get(overrideId)];
	for (const listeners of listenerSets) {
		for (const listener of listeners ?? []) listener(refresh);
	}
};

export const acquireSequencePropsSubscription = ({
	fileName,
	line,
	column,
	schema,
	componentIdentity,
	effects,
	sourceRevision,
	nodePath,
	clientId,
	setPropStatuses,
	applyOnce,
	applyEach,
	onLost,
	onCancelled,
	stack,
}: {
	fileName: string;
	line: number;
	column: number;
	schema: InteractivitySchema;
	componentIdentity: JsxComponentIdentity | null;
	effects: InteractivitySchema[];
	sourceRevision: string | null;
	nodePath: SequenceNodePath | null;
	clientId: string;
	setPropStatuses: SetPropStatuses;
	applyOnce: ApplyResult;
	applyEach: ApplyResult;
	onLost: () => void;
	onCancelled: () => void;
	stack: string | null;
}): {
	release: () => void;
	updateMetadata: (metadata: Metadata) => void;
	getState: () => Entry['state'];
} => {
	const sequenceKeys = getAllSchemaKeys(schema);
	const assetKeys = getAssetSchemaKeys(schema);
	const effectKeys = effects.map((effect) => getAllSchemaKeys(effect));
	const locationKey = makeLocationKey({
		fileName,
		clientId,
		line,
		column,
		componentIdentity,
		sequenceKeys,
		assetKeys,
		effectKeys,
		stack,
	});
	const metadataKey = makeMetadataKey({
		effects: effectKeys,
		revision: sourceRevision,
		line,
		column,
	});
	let entry = entriesByLocation.get(locationKey);

	if (!entry) {
		const promise = subscribeToSequenceProps(
			{
				fileName,
				line,
				column,
				nodePath,
				componentIdentity,
				keys: sequenceKeys,
				assetKeys,
				effects: effectKeys,
				clientId,
			},
			stack,
		);
		const answer = promise.then((result) => ({
			result,
			subscription: result.success
				? {
						fileName,
						nodePath: result.nodePath,
						clientId,
						sequenceKeys,
						assetKeys,
						effectKeys,
					}
				: null,
		}));
		const created: Entry = {
			promise,
			// A cancelled read has subscribed to nothing.
			subscription: answer.then(
				({subscription}) => subscription,
				() => null,
			),
			listeners: new Set(),
			lastAppliedByProvider: new WeakMap(),
			componentIdentity,
			state: 'pending',
			nodeKey: null,
			locationKeys: new Set([locationKey]),
			resolvedSubscription: null,
			metadataKey,
			effectsKey: JSON.stringify(effectKeys),
			revision: sourceRevision,
			pending: null,
			cancelled: null,
			updating: false,
			awaitedEdits: new Map(),
			editResults: new Map(),
		};
		entries.add(created);
		entriesByLocation.set(locationKey, created);
		entry = created;
		answer
			.then(({result, subscription}) => {
				// Every instance can have left before the server answered. The last
				// one to leave unsubscribes.
				if (!entries.has(created)) return;
				created.resolvedSubscription = subscription;
				if (!result.success || !subscription) {
					created.state = 'failed';
					if (!created.updating) applyResult(created, result);
					return;
				}

				created.state = 'resolved';
				const live = indexNode(created, result, subscription);
				if (live === created) {
					if (!created.updating) applyResult(created, result);
					return;
				}

				// The node already has a subscription from before its location
				// changed. This one only served to find it.
				const moved = [...created.listeners];
				for (const instance of moved) {
					instance.entry = live;
					live.listeners.add(instance);
				}

				for (const key of created.locationKeys) {
					if (entriesByLocation.get(key) !== created) continue;
					entriesByLocation.set(key, live);
					live.locationKeys.add(key);
				}

				created.listeners.clear();
				created.locationKeys.clear();
				entries.delete(created);
				unsubscribeFromSequenceProps(subscription).catch(() => {});
				if (created.pending) {
					for (const instance of moved) instance.applyEach(result);
					startUpdate(live, created.pending);
					return;
				}

				// An update in flight delivers a newer status to every instance.
				if (live.updating || live.pending) {
					for (const instance of moved) instance.applyEach(result);
					return;
				}

				live.promise = Promise.resolve(result);
				live.metadataKey = created.metadataKey;
				live.effectsKey = created.effectsKey;
				applyResult(live, result);
			})
			.catch((err) => {
				if (!entries.has(created)) return;
				removeEntry(created);
				created.state = 'lost';
				if (err instanceof SequenceSourceReadCancelledError) {
					for (const instance of created.listeners) instance.onCancelled();
					return;
				}

				Internals.Log.error({logLevel: 'error', tag: null}, err);
			});
	}

	const listener: Subscriber = {
		setPropStatuses,
		applyOnce,
		applyEach,
		onLost,
		onCancelled,
		entry,
		metadataKey,
		revision: sourceRevision,
	};
	entry.listeners.add(listener);
	if (entry.state !== 'pending') {
		// The node is already known, so there is no answer to wait for.
		const joined = entry;
		const {promise} = joined;
		promise
			.then((result) => {
				if (
					listener.entry === joined &&
					joined.promise === promise &&
					joined.listeners.has(listener) &&
					!joined.updating
				) {
					applyToSubscriber(listener, result);
				}
			})
			.catch(() => {});
	}

	return {
		getState: () => listener.entry.state,
		updateMetadata: (metadata) => {
			const current = listener.entry;
			if (!current.listeners.has(listener) || current.state === 'lost') return;
			const key = makeMetadataKey(metadata);
			const isNews =
				key !== listener.metadataKey ||
				(metadata.revision !== null && metadata.revision !== listener.revision);
			listener.metadataKey = key;
			if (metadata.revision !== null) listener.revision = metadata.revision;
			if (
				key === current.metadataKey &&
				(metadata.revision === null || metadata.revision === current.revision)
			)
				return;
			// Another instance of the node can already have reported newer source.
			// An instance that is behind must not undo that.
			if (!isNews && current.metadataKey !== '') return;
			// The read of an edit returns where the edit has put the node. Instances
			// learn their new line later than their new effects.
			if (
				current.metadataKey !== '' &&
				metadata.revision !== null &&
				metadata.revision === current.revision &&
				JSON.stringify(metadata.effects) === current.effectsKey
			) {
				current.metadataKey = key;
				return;
			}

			startUpdate(current, metadata);
		},
		release: () => {
			const current = listener.entry;
			if (!current.listeners.delete(listener)) return;
			if (current.listeners.size > 0 || current.state === 'lost') return;
			removeEntry(current);
			current.subscription
				.then((subscription) => {
					if (subscription) return unsubscribeFromSequenceProps(subscription);
				})
				.catch(() => {});
		},
	};
};
