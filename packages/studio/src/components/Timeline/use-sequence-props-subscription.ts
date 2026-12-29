import {
	getAllSchemaKeys,
	stringifySequenceSubscriptionKey,
} from '@remotion/studio-shared';
import {
	type RefObject,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {
	JsxComponentIdentity,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import type {OriginalPosition} from '../../error-overlay/react-overlay/utils/get-source-map';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {copySourcePathProvenance} from '../../helpers/rebase-source-request';
import {
	getPendingSequenceNodePathMutations,
	hasSourceOnlyRemappings,
	subscribeToSettledSequenceNodePathMutations,
} from '../../helpers/sequence-node-path-mutations';
import {acceptSequencePropsSourceVersion} from '../../helpers/sequence-props-source-version';
import {reconcileCanvasDragPreviewStatuses} from '../canvas-drag-preview';
import {ExpandedTracksSetterContext} from '../ExpandedTracksProvider';
import {deepEqual} from '../RenderModal/SchemaEditor/deep-equal';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {
	acquireSequencePropsSubscription,
	subscribeToSequencePropsRefresh,
} from './sequence-props-subscription-store';
import {shouldSubscribeToSourceFile} from './should-subscribe-to-source-file';
import {
	compiledSourceFrame,
	getCompiledSourceOfStack,
} from './TimelineStack/get-stack';

export const useSequencePropsSubscription = ({
	originalLocation,
	overrideId,
	componentIdentity,
	schema,
	effects,
	preferMappedNodePath,
	stack,
	compiledSource,
	getStackRef,
}: {
	overrideId: string;
	componentIdentity: JsxComponentIdentity | null;
	schema: InteractivitySchema;
	effects: InteractivitySchema[];
	originalLocation: OriginalPosition | null;
	preferMappedNodePath: boolean;
	stack: string | null;
	// Identifies the build of the file that `stack` was rendered from.
	compiledSource: string | null;
	getStackRef: RefObject<() => string | null>;
}) => {
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const {setOverrideIdToNodePath} = useContext(
		Internals.OverrideIdsToNodePathsSettersContext,
	);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const {migrateExpandedTracksForSubscriptionKey} = useContext(
		ExpandedTracksSetterContext,
	);

	const {previewServerState: state} = useContext(StudioServerConnectionCtx);
	const pendingDeletions = Internals.usePendingSequenceDeletions();
	const [refreshToken, setRefreshToken] = useState(0);
	const recoverFromLocation = useRef(false);
	const remappedSource = useRef<{
		nodePath: SequenceNodePath;
		stack: string | null;
	} | null>(null);
	const previousNodePathRef = useRef<SequencePropsSubscriptionKey | null>(null);
	const clientId = state.type === 'connected' ? state.clientId : undefined;
	const effectKeys = useMemo(
		() => effects.map((effect) => getAllSchemaKeys(effect)),
		[effects],
	);
	const [refresh, setRefresh] = useState<{
		// The node keeps its path through the source change being installed.
		keep: boolean;
		// The edit of the node has not settled, so its new status cannot be read yet.
		awaitingUpdate: boolean;
		refreshing: boolean;
		sourceRevision: string | null;
	}>({
		keep: false,
		awaitingUpdate: false,
		refreshing: false,
		sourceRevision: null,
	});
	const identity = useMemo(
		() => ({clientId, componentIdentity, overrideId, schema, pendingDeletions}),
		[clientId, componentIdentity, overrideId, schema, pendingDeletions],
	);
	const subscription = useRef<{
		identity: typeof identity;
		sourceKey: string;
		effects: InteractivitySchema[];
		stack: string | null;
		compiledSource: string | null;
		handle: ReturnType<typeof acquireSequencePropsSubscription>;
	} | null>(null);

	const validatedLocation = useMemo(() => {
		if (
			!originalLocation ||
			!originalLocation.source ||
			!originalLocation.line
		) {
			return null;
		}

		return {
			source: originalLocation.source,
			line: originalLocation.line,
			column: originalLocation.column ?? 0,
		};
	}, [originalLocation]);

	const locationSource = validatedLocation?.source ?? null;
	const locationLine = validatedLocation?.line ?? null;
	const locationColumn = validatedLocation?.column ?? null;

	useEffect(() => {
		return subscribeToSequencePropsRefresh(overrideId, (event) => {
			if (event.type === 'refresh-start') {
				if (event.mutationId === null) setRefreshToken((token) => token + 1);
				setRefresh((previous) => {
					const keep =
						previous.keep &&
						(event.sameBuild ||
							(previous.sourceRevision !== null &&
								previous.sourceRevision === event.mutationId));
					return {
						keep,
						awaitingUpdate: false,
						refreshing: true,
						sourceRevision: keep ? previous.sourceRevision : null,
					};
				});
				return;
			}

			if (event.type === 'refresh-finished') {
				// An edit can settle without having changed its node, for example
				// together with its undo. No update follows then.
				const file =
					overrideIdToNodePathMappingsRef.current[overrideId]?.absolutePath;
				const fileHasPendingEdits = getPendingSequenceNodePathMutations().some(
					(mutation) =>
						mutation.files.some(({absolutePath}) => absolutePath === file),
				);
				setRefresh((previous) => ({
					...previous,
					awaitingUpdate: previous.awaitingUpdate && fileHasPendingEdits,
					refreshing: false,
				}));
				return;
			}

			if (event.type === 'update' || event.type === 'keep') {
				const browser = getBrowserStudioOperations();
				if (!browser || browser.updateSequencePropsSubscription) {
					setRefresh({
						keep: true,
						awaitingUpdate: event.type === 'keep' && event.updated,
						refreshing: event.type === 'keep' || event.refreshing,
						sourceRevision: event.type === 'update' ? event.mutationId : null,
					});
					return;
				}

				// Without updates in place, the node is found again once its source
				// changes, or now if a Studio edit changed it.
				if (event.type === 'keep') return;
			}

			setRefresh((previous) => ({
				keep: false,
				awaitingUpdate: false,
				refreshing: previous.refreshing,
				sourceRevision: null,
			}));
			const nodePath = event.type === 'source' ? event.nodePath : null;
			remappedSource.current = nodePath ? {nodePath, stack} : null;
			setRefreshToken((token) => token + 1);
		});
	}, [overrideId, overrideIdToNodePathMappingsRef, stack]);

	useEffect(
		() => () => {
			subscription.current?.handle.release();
			subscription.current = null;
		},
		[],
	);

	// Edits that apply without a Fast Refresh, or whose build is unchanged,
	// emit no refresh event. Retry a cancelled read once every edit has settled.
	const cancelledWhilePending = useRef(false);
	useEffect(
		() =>
			subscribeToSettledSequenceNodePathMutations(() => {
				if (
					!cancelledWhilePending.current ||
					getPendingSequenceNodePathMutations().length > 0
				)
					return;
				cancelledWhilePending.current = false;
				setRefreshToken((token) => token + 1);
			}),
		[],
	);

	useEffect(() => {
		const sourceKey = JSON.stringify([
			locationSource,
			locationLine,
			locationColumn,
			stack,
			preferMappedNodePath,
			refreshToken,
			effectKeys,
		]);
		// The registered stack is ahead of `stack` until React has applied it.
		// A location from the build before it says nothing about the source now.
		const liveCompiledSource = getCompiledSourceOfStack(getStackRef.current());
		const locationIsOutdated =
			compiledSource !== null &&
			liveCompiledSource !== null &&
			compiledSource !== liveCompiledSource;
		const {current} = subscription;
		if (current) {
			const subscriptionState = current.handle.getState();
			// A kept subscription follows its node through new builds of its file:
			// another line, or other effects, are then the same node as before.
			// Within one build they mean that this instance renders another node.
			const sameBuild =
				compiledSource !== null && compiledSource === current.compiledSource;
			const changed =
				refresh.keep && subscriptionState === 'resolved'
					? sameBuild &&
						(current.stack !== stack ||
							(current.effects !== effects && !locationIsOutdated))
					: current.sourceKey !== sourceKey || current.effects !== effects;
			if (
				current.identity !== identity ||
				changed ||
				subscriptionState === 'lost'
			) {
				current.handle.release();
				subscription.current = null;
			}
		}

		if (subscription.current) {
			subscription.current.sourceKey = sourceKey;
			subscription.current.effects = effects;
			subscription.current.stack = stack;
			subscription.current.compiledSource = compiledSource;
			// The effects of a new build are registered before its location is
			// known. Reporting them right away replaces what an instance reported
			// when the refresh finished, which was still its previous render.
			if (
				!refresh.refreshing &&
				!refresh.awaitingUpdate &&
				locationLine !== null &&
				locationColumn !== null
			) {
				subscription.current.handle.updateMetadata({
					effects: effectKeys,
					revision: refresh.sourceRevision,
					line: locationLine,
					column: locationColumn,
				});
			}

			return;
		}

		// Optimistic deletion can remount siblings with stacks from the old source.
		// Wait for HMR before resolving those locations against the updated file.
		if (
			refresh.refreshing ||
			pendingDeletions.size > 0 ||
			locationIsOutdated ||
			!clientId ||
			!locationSource ||
			!shouldSubscribeToSourceFile(locationSource) ||
			!locationLine ||
			locationColumn === null ||
			!schema
		) {
			return;
		}

		const nodePathAtResubscribe =
			overrideIdToNodePathMappingsRef.current[overrideId] ?? null;
		const mappedNodePath = preferMappedNodePath
			? (nodePathAtResubscribe?.nodePath ?? null)
			: null;
		const requestedNodePath =
			remappedSource.current?.stack === stack
				? remappedSource.current.nodePath
				: mappedNodePath;
		remappedSource.current = null;

		const liveStack = hasSourceOnlyRemappings(locationSource)
			? getStackRef.current()
			: null;
		const handle = acquireSequencePropsSubscription({
			fileName: locationSource,
			line: locationLine,
			column: locationColumn,
			schema,
			componentIdentity,
			effects,
			sourceRevision: refresh.sourceRevision,
			nodePath: recoverFromLocation.current ? null : requestedNodePath,
			clientId,
			setPropStatuses,
			stack:
				stack !== null && liveStack?.startsWith(stack + compiledSourceFrame)
					? liveStack
					: stack,

			onLost: () => {
				recoverFromLocation.current = true;
				setRefreshToken((token) => token + 1);
			},
			applyOnce: (result) => {
				if (
					!result.success ||
					!acceptSequencePropsSourceVersion(
						updateDragOverrides,
						result.nodePath,
						result.sourceVersion ?? null,
					)
				) {
					return;
				}

				// Edits that shift source lines read every following node again.
				const status = reconcileCanvasDragPreviewStatuses(
					updateDragOverrides,
					result.nodePath,
					result.status,
				);
				setPropStatuses(result.nodePath, (prev) =>
					deepEqual(prev, status) ? prev : status,
				);
			},
			applyEach: (result) => {
				if (!result.success) {
					return;
				}

				const newNodePath = result.nodePath;
				const newNodePathKey = stringifySequenceSubscriptionKey(newNodePath);
				const previousNodePath =
					previousNodePathRef.current ?? nodePathAtResubscribe;
				const previousNodePathKey = previousNodePath
					? stringifySequenceSubscriptionKey(previousNodePath)
					: null;

				if (previousNodePathKey === newNodePathKey) {
					if (previousNodePath) {
						copySourcePathProvenance(
							newNodePath.nodePath,
							previousNodePath.nodePath,
						);
					}

					if (nodePathAtResubscribe) {
						copySourcePathProvenance(
							newNodePath.nodePath,
							nodePathAtResubscribe.nodePath,
						);
					}

					return;
				}

				if (previousNodePath) {
					migrateExpandedTracksForSubscriptionKey(
						previousNodePath,
						newNodePath,
					);
				}

				previousNodePathRef.current = newNodePath;
				setOverrideIdToNodePath(overrideId, newNodePath);
			},
			onCancelled: () => {
				if (subscription.current?.handle !== handle) return;
				handle.release();
				subscription.current = null;
				if (getPendingSequenceNodePathMutations().length === 0)
					setRefreshToken((token) => token + 1);
				else cancelledWhilePending.current = true;
			},
		});

		recoverFromLocation.current = false;
		cancelledWhilePending.current = false;
		subscription.current = {
			identity,
			sourceKey,
			effects,
			stack,
			compiledSource,
			handle,
		};
	}, [
		clientId,
		compiledSource,
		componentIdentity,
		effects,
		effectKeys,
		identity,
		refresh,
		locationColumn,
		locationLine,
		locationSource,
		migrateExpandedTracksForSubscriptionKey,
		overrideId,
		overrideIdToNodePathMappingsRef,
		preferMappedNodePath,
		pendingDeletions,
		refreshToken,
		schema,
		setPropStatuses,
		updateDragOverrides,
		setOverrideIdToNodePath,
		stack,
		getStackRef,
	]);
};
