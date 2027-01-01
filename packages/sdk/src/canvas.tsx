import {PlayerInternals} from '@remotion/player';
import React, {useCallback, useContext, useEffect, useMemo} from 'react';
import type {TSequence} from 'remotion';
import {Internals} from 'remotion';
import {CanvasOutlineOverlay} from './canvas-outline-overlay';
import type {EditorController} from './editor-controller';
import {getEditorControllerInternals} from './editor-controller';
import {installReactCommitObserver} from './react-commit-adapter';
import type {EditorSequenceNodePathResolver} from './sequence-node-path';
import {getEditorSequenceNodePathInfo} from './sequence-node-path';
import type {
	EditorSequencePropsChangeHandler,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
import {useSyncExternalStore} from './use-sync-external-store';

export type CanvasInteraction = 'select' | 'interact';

export type CanvasProps = {
	readonly controller: EditorController;
	/** The `<Player>` to turn into an editing surface. */
	readonly children: React.ReactNode;
	/**
	 * `'select'` draws hover and selection outlines and lets the pointer
	 * select and move elements. `'interact'` hides the outlines and lets the
	 * pointer reach the composition. Defaults to `'select'`.
	 */
	readonly interaction?: CanvasInteraction;
	/** Use the same resolver for your layer list and canvas selection. */
	readonly resolveSequenceNodePathInfo?: EditorSequenceNodePathResolver;
	/**
	 * Enables moving selected outlines by dragging them or pressing the arrow
	 * keys. Called once with all static and keyframed prop changes when a
	 * gesture ends. Persist the full batch as one undoable edit. The values
	 * stay previewed through `controller.optimisticValues` until you clear them.
	 */
	readonly onChangeCommitted?: EditorSequencePropsChangeHandler;
	/**
	 * How the props of a sequence are written in the source. Computed values
	 * cannot be moved, keyframed values receive a keyframe at the current frame.
	 * A sequence without a status for the prop cannot be moved either.
	 * Without the callback, every value is treated as a static value.
	 */
	readonly getSequencePropStatuses?: EditorSequencePropStatusResolver;
};

const defaultResolveSequenceNodePathInfo: EditorSequenceNodePathResolver = ({
	track,
}) => getEditorSequenceNodePathInfo(track);

// Rendered inside the Player so the controller can reach the Visual Mode
// optimistic value setters of the mounted composition.
const EditorVisualModeBridge: React.FC<{
	readonly controller: EditorController;
}> = ({controller}) => {
	const setters = useContext(Internals.VisualModeSettersContext);
	const internals = getEditorControllerInternals(controller);

	useEffect(() => {
		internals.setVisualModeSetters(setters);
		return () => internals.setVisualModeSetters(null);
	}, [internals, setters]);

	return null;
};

export const Canvas: React.FC<CanvasProps> = ({
	controller,
	children,
	interaction = 'select',
	resolveSequenceNodePathInfo = defaultResolveSequenceNodePathInfo,
	onChangeCommitted,
	getSequencePropStatuses,
}) => {
	const showOutlines = interaction === 'select';
	// Install before rendering the Player's sequence manager so it can use
	// commit registration from its first render. Timeline order also needs the
	// observer when outlines are hidden. Installation is idempotent and reads
	// sequence descriptors only after React commits the tree.
	if (typeof window !== 'undefined') {
		installReactCommitObserver(window);
	}

	const internals = getEditorControllerInternals(controller);
	const onTimelineSequenceChange = useCallback(
		(sequences: TSequence[]) => internals.setSequences(sequences),
		[internals],
	);
	const nodePaths = useSyncExternalStore(
		internals.nodePaths.subscribe,
		internals.nodePaths.getSnapshot,
		internals.nodePaths.getSnapshot,
	);
	const nodePathGetters = useMemo(
		() => ({overrideIdToNodePathMappings: nodePaths}),
		[nodePaths],
	);

	useEffect(() => {
		return () => internals.clear();
	}, [internals]);
	// Studio's bundler, remotion.new and the browser bundler runtime dispatch
	// this event before React Refresh schedules the refreshed tree. Committing
	// the queued remappings here renders the new elements with their new paths.
	useEffect(() => {
		if (typeof window === 'undefined') {
			return;
		}

		const commit = () => internals.commitQueuedSequenceNodePathRemappings();
		window.addEventListener(Internals.REACT_REFRESH_STARTED_EVENT, commit);
		return () =>
			window.removeEventListener(Internals.REACT_REFRESH_STARTED_EVENT, commit);
	}, [internals]);
	const overlay = useMemo(
		() => (
			<>
				<EditorVisualModeBridge controller={controller} />
				{showOutlines ? (
					<CanvasOutlineOverlay
						controller={controller}
						resolveSequenceNodePathInfo={resolveSequenceNodePathInfo}
						onChangeCommitted={onChangeCommitted ?? null}
						getSequencePropStatuses={getSequencePropStatuses ?? null}
					/>
				) : null}
			</>
		),
		[
			controller,
			getSequencePropStatuses,
			onChangeCommitted,
			resolveSequenceNodePathInfo,
			showOutlines,
		],
	);

	return (
		<Internals.EnableInteractivityProvider>
			<Internals.SequenceOutlineContext.Provider value={showOutlines}>
				<Internals.OverrideIdsToNodePathsGettersContext.Provider
					value={nodePathGetters}
				>
					<PlayerInternals.TimelineSequenceObserverContext.Provider
						value={onTimelineSequenceChange}
					>
						<PlayerInternals.CanvasOverlayContext.Provider value={overlay}>
							{children}
						</PlayerInternals.CanvasOverlayContext.Provider>
					</PlayerInternals.TimelineSequenceObserverContext.Provider>
				</Internals.OverrideIdsToNodePathsGettersContext.Provider>
			</Internals.SequenceOutlineContext.Provider>
		</Internals.EnableInteractivityProvider>
	);
};
