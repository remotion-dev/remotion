import {
	getAllSchemaKeys,
	stringifySequenceSubscriptionKey,
} from '@remotion/studio-shared';
import {
	type RefObject,
	useContext,
	useEffect,
	useLayoutEffect,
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
import {hasSourceOnlyRemappings} from '../../helpers/sequence-node-path-mutations';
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
	getSequenceLocationStack,
} from './TimelineStack/get-stack';

export const useSequencePropsSubscription = ({
	originalLocation,
	overrideId,
	componentIdentity,
	schema,
	effects,
	preferMappedNodePath,
	stack,
	getStackRef,
}: {
	overrideId: string;
	componentIdentity: JsxComponentIdentity | null;
	schema: InteractivitySchema;
	effects: InteractivitySchema[];
	originalLocation: OriginalPosition | null;
	preferMappedNodePath: boolean;
	stack: string | null;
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
		preserveSource: boolean;
		refreshing: boolean;
		revision: {type: 'effects' | 'position'; mutationId: string} | null;
	}>({preserveSource: false, refreshing: false, revision: null});
	const sourceRevision =
		refresh.revision?.type === 'effects' ? refresh.revision.mutationId : null;
	const identity = useMemo(
		() => ({clientId, componentIdentity, overrideId, schema, pendingDeletions}),
		[clientId, componentIdentity, overrideId, schema, pendingDeletions],
	);
	const subscription = useRef<{
		identity: typeof identity;
		sourceKey: string;
		effects: InteractivitySchema[];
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
					const revision =
						previous.revision?.mutationId === event.mutationId
							? previous.revision
							: null;
					return {
						preserveSource: revision !== null,
						refreshing: true,
						revision,
					};
				});
				return;
			}

			if (event.type === 'refresh-finished') {
				setRefresh((previous) => ({...previous, refreshing: false}));
				return;
			}

			if (
				event.type === 'effects' ||
				event.type === 'position' ||
				event.type === 'preserve-source'
			) {
				const browser = getBrowserStudioOperations();
				if (!browser || browser.updateSequencePropsSubscription) {
					setRefresh({
						preserveSource: true,
						refreshing: event.type === 'preserve-source' || event.refreshing,
						revision: event.type === 'preserve-source' ? null : event,
					});
					return;
				}
			}

			setRefresh((previous) => ({
				preserveSource: false,
				refreshing: previous.refreshing,
				revision: null,
			}));
			const nodePath = event.type === 'source' ? event.nodePath : null;
			remappedSource.current = nodePath ? {nodePath, stack} : null;
			setRefreshToken((token) => token + 1);
		});
	}, [overrideId, stack]);

	useEffect(
		() => () => {
			subscription.current?.handle.release();
			subscription.current = null;
		},
		[],
	);

	// The watcher follows the AST node. Move its lookup before siblings
	// subscribe at the old location, even if the new stack is still resolving.
	useLayoutEffect(() => {
		const {current} = subscription;
		if (!refresh.preserveSource || !current || current.identity !== identity) {
			return;
		}

		const liveStack = getSequenceLocationStack(getStackRef.current());
		if (
			!validatedLocation ||
			!stack ||
			!liveStack ||
			(liveStack !== stack &&
				!liveStack.startsWith(stack + compiledSourceFrame))
		) {
			current.handle.updateLocation(null);
			return;
		}

		current.handle.updateLocation({
			fileName: validatedLocation.source,
			line: validatedLocation.line,
			column: validatedLocation.column,
			stack: liveStack,
			effectKeys,
		});
	}, [refresh, identity, getStackRef, stack, validatedLocation, effectKeys]);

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
		const {current} = subscription;
		if (
			current &&
			(current.identity !== identity ||
				(!refresh.preserveSource &&
					(current.sourceKey !== sourceKey || current.effects !== effects)))
		) {
			current.handle.release();
			subscription.current = null;
		}

		if (subscription.current) {
			subscription.current.sourceKey = sourceKey;
			subscription.current.effects = effects;
			if (
				!refresh.refreshing &&
				originalLocation &&
				(!refresh.preserveSource || sourceRevision !== null)
			) {
				subscription.current.handle.updateMetadata({
					effects: effectKeys,
					sourceRevision,
				});
			}

			return;
		}

		// Optimistic deletion can remount siblings with stacks from the old source.
		// Wait for HMR before resolving those locations against the updated file.
		if (
			refresh.refreshing ||
			pendingDeletions.size > 0 ||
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
		const requestedNodePath =
			remappedSource.current?.stack === stack
				? remappedSource.current.nodePath
				: null;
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
			sourceRevision,
			nodePath:
				requestedNodePath ??
				(preferMappedNodePath
					? (nodePathAtResubscribe?.nodePath ?? null)
					: null),
			clientId,
			stack:
				stack !== null && liveStack?.startsWith(stack + compiledSourceFrame)
					? liveStack
					: stack,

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

				// Edits that shift source lines resubscribe every following node.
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
		});

		subscription.current = {identity, sourceKey, effects, handle};
	}, [
		clientId,
		componentIdentity,
		effects,
		effectKeys,
		identity,
		refresh,
		sourceRevision,
		originalLocation,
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
