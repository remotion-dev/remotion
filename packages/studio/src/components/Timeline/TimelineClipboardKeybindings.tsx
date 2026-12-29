import {getTimelineCopy, getTimelineCut, getTimelinePaste} from '@remotion/sdk';
import type React from 'react';
import {memo, useContext, useEffect} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {Internals} from 'remotion';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {hasClipboardFigmaPayload} from '../../helpers/clipboard-figma';
import {hasClipboardImage} from '../../helpers/clipboard-images';
import {hasClipboardSvgMarkup} from '../../helpers/clipboard-svg';
import {copyWithExecCommand} from '../../helpers/copy-text';
import {getClipboardSourceStatus} from '../../helpers/optimistic-effect-projection';
import {getStudioKeyboardShortcuts} from '../../helpers/studio-runtime-config';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../../helpers/use-keybinding';
import {getActiveStudioDialog} from '../../state/studio-dialog';
import {useConfirmationDialog} from '../ConfirmationDialog';
import {pasteEffects} from '../effect-operations-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {useDeleteKeyframes} from './call-delete-keyframe';
import {callPasteKeyframes} from './call-paste-keyframes';
import {callBatchUpdateKeyframeSettings} from './call-update-keyframe-settings';
import {
	getClipboardErrorText,
	getCopyReasonText,
	getCutReasonText,
	getPasteReasonText,
} from './clipboard-texts';
import {deleteSelectedTimelineItems} from './delete-selected-timeline-item';
import {saveMultipleEffectProps} from './save-effect-prop';
import {
	saveSequenceProps,
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './save-sequence-prop';
import {useTimelineRefs} from './timeline-refs';
import {
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelectionCanSelect,
} from './TimelineSelection';
import {useClampSequenceTimingValue} from './use-clamp-sequence-timing-value';
import {usePlaybackRatePreview} from './use-playback-rate-preview';
import {useSequencePropPreview} from './use-sequence-prop-preview';

const copiedTexts = {
	easing: 'Copied easing to clipboard',
	'layer-prop': 'Copied property value',
	'effect-prop': 'Copied effect prop to clipboard',
};

const TimelineClipboardKeybindingsUnmemoized: React.FC = () => {
	const {getCurrentFrame} = useTimelineRefs();

	const calculateTimeline = useTimelineCalculator();
	const keybindings = useKeybinding();
	const copyShortcut = getStudioKeyboardShortcuts()?.copyEffectsAndValues;
	const cutShortcut = getStudioKeyboardShortcuts()?.cutEffects;
	const shortcutsDisabled = areKeyboardShortcutsDisabled();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const canSelect = useTimelineSelectionCanSelect();
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const setters = useContext(Internals.VisualModeSettersContext);
	const {setPropStatuses} = setters;
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const deleteKeyframes = useDeleteKeyframes({notifyOnError: false});
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const confirm = useConfirmationDialog();
	const {
		clampTimingValue,
		clearTimingLimits,
		getLoopDurationChange,
		getLoopToggleError,
	} = useClampSequenceTimingValue();
	const {takePreview} = useSequencePropPreview();
	const {take: takePlaybackRatePreview} = usePlaybackRatePreview();

	useEffect(() => {
		if (
			!canSelect ||
			shortcutsDisabled ||
			previewServerState.type !== 'connected'
		) {
			return;
		}

		const {clientId} = previewServerState;

		const shouldIgnoreClipboardEvent = () => {
			const {activeElement} = document;
			return (
				getActiveStudioDialog() !== null ||
				activeElement instanceof HTMLInputElement ||
				activeElement instanceof HTMLTextAreaElement ||
				(activeElement instanceof HTMLElement &&
					activeElement.isContentEditable)
			);
		};

		const getCopy = () => {
			const propStatuses = propStatusesRef.current;
			return getTimelineCopy({
				selectedItems: currentSelection.current.selectedItems,
				layers: calculateTimeline({
					sequences: sequencesRef.current,
					overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
				}).tracks,
				getSourceStatus: (options) =>
					getClipboardSourceStatus({...options, propStatuses}),
			});
		};

		// Highlighted text is copied instead of the timeline selection.
		// An empty or whitespace-only selection is not visible and does not count.
		const isTextHighlighted = () => {
			const selection = window.getSelection();
			return (
				selection !== null &&
				!selection.isCollapsed &&
				selection.toString().trim() !== ''
			);
		};

		// Safari only fires the copy event without a text selection if
		// `beforecopy` is canceled.
		const handleBeforeCopy = (e: Event) => {
			if (
				!shouldIgnoreClipboardEvent() &&
				!isTextHighlighted() &&
				getCopy().type !== null
			) {
				e.preventDefault();
			}
		};

		const handleCopy = (e: ClipboardEvent | KeyboardEvent) => {
			if (!e.isTrusted || e.defaultPrevented || shouldIgnoreClipboardEvent()) {
				return;
			}

			if (isTextHighlighted()) {
				// A remapped shortcut copies the highlighted text like Cmd/Ctrl+C.
				if (!('clipboardData' in e)) {
					document.execCommand('copy');
				}

				return;
			}

			const copied = getCopy();
			if (copied.type === null) {
				return;
			}

			e.preventDefault();
			if (!copied.canCopy) {
				const reason = getCopyReasonText(copied);
				if (reason !== null) {
					showNotification(reason, 3000);
				}

				return;
			}

			try {
				if ('clipboardData' in e) {
					if (!e.clipboardData) {
						return;
					}

					e.clipboardData.setData('text/plain', copied.text);
				} else {
					// A remapped shortcut does not trigger the browser's copy event.
					copyWithExecCommand({text: copied.text, html: null});
				}
			} catch (err) {
				showNotification(getClipboardErrorText(copied.type, err), 2000);
				return;
			}

			if (copied.type === 'keyframes') {
				return;
			}

			showNotification(
				copied.type === 'effects'
					? copied.effectCount === 1
						? 'Copied effect to clipboard'
						: 'Copied effects to clipboard'
					: copiedTexts[copied.type],
				1000,
			);
		};

		const customCopy = copyShortcut
			? keybindings.registerKeybinding({
					event: 'keydown',
					action: 'copyEffectsAndValues',
					callback: handleCopy,
					preventDefault: false,
					triggerIfInputFieldFocused: false,
					keepRegisteredWhenNotHighestContext: false,
				})
			: null;

		const handleCut = (e: ClipboardEvent | KeyboardEvent) => {
			if (!e.isTrusted || e.defaultPrevented || shouldIgnoreClipboardEvent()) {
				return;
			}

			const propStatuses = propStatusesRef.current;
			const {tracks} = calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
			});
			const cut = getTimelineCut({
				selectedItems: currentSelection.current.selectedItems,
				layers: tracks,
				getSourceStatus: (options) =>
					getClipboardSourceStatus({...options, propStatuses}),
			});
			if (!cut.canCut) {
				const reason = getCutReasonText(cut);
				if (reason !== null) {
					e.preventDefault();
					showNotification(reason, 3000);
				}

				return;
			}

			e.preventDefault();
			const onError = (err: unknown) =>
				showNotification(getClipboardErrorText('cut', err), 2000);
			try {
				if ('clipboardData' in e) {
					if (!e.clipboardData) {
						return;
					}

					e.clipboardData.setData('text/plain', cut.text);
					e.clipboardData.setData('text/html', cut.html);
				} else {
					// A remapped shortcut does not trigger the browser's cut event.
					copyWithExecCommand(cut);
				}

				deleteSelectedTimelineItems({
					currentSelection,
					selections: cut.selectedItems,
					tracks,
					deleteKeyframes,
					clientId,
					confirm,
					propStatuses,
					timelinePosition: getCurrentFrame(),
				})?.catch(onError);
			} catch (err) {
				onError(err);
			}
		};

		const customCut = cutShortcut
			? keybindings.registerKeybinding({
					event: 'keydown',
					action: 'cutEffects',
					callback: handleCut,
					preventDefault: false,
					triggerIfInputFieldFocused: false,
					keepRegisteredWhenNotHighestContext: false,
				})
			: null;

		const handlePaste = (e: ClipboardEvent) => {
			const {selectedItems} = currentSelection.current;
			if (
				shouldIgnoreClipboardEvent() ||
				selectedItems.length === 0 ||
				e.clipboardData === null ||
				hasClipboardFigmaPayload(e.clipboardData) ||
				hasClipboardImage(e.clipboardData) ||
				hasClipboardSvgMarkup(e.clipboardData)
			) {
				return;
			}

			e.preventDefault();
			const text = e.clipboardData.getData('text/plain');
			const html = e.clipboardData.getData('text/html');
			const propStatuses = propStatusesRef.current;
			const sequences = sequencesRef.current;
			const overrideIdToNodePathMappings =
				overrideIdToNodePathMappingsRef.current;
			const {tracks} = calculateTimeline({
				sequences,
				overrideIdsToNodePaths: overrideIdToNodePathMappings,
			});
			const playheadFrame = getCurrentFrame();
			Promise.resolve()
				.then(() => {
					const paste = getTimelinePaste({
						text,
						html,
						selectedItems,
						playheadFrame,
						layers: tracks,
						getSourceStatus: (options) =>
							getClipboardSourceStatus({...options, propStatuses}),
					});
					if (paste.type === 'effects' && !canUseEffectOperations()) {
						return;
					}

					if (!paste.canPaste) {
						const reason = getPasteReasonText(paste);
						if (reason !== null) {
							showNotification(
								reason,
								paste.reason === 'unsupported-version' ? 4000 : 3000,
							);
						}

						return;
					}

					if (paste.type === 'keyframes') {
						return callPasteKeyframes({
							changes: paste.changes,
							tracks,
							setters,
							getSnapshot,
							sequences,
							overrideIdsToNodePaths: overrideIdToNodePathMappings,
							clientId,
						});
					}

					if (paste.type === 'easing') {
						const updates = paste.changes.map(
							({nodePathInfo, effectIndex, key, schema, operation}) => {
								const nodePath = nodePathInfo.sequenceSubscriptionKey;
								return {
									fileName: nodePath.absolutePath,
									nodePath,
									effectIndex,
									fieldKey: key,
									settings: operation,
									schema,
								};
							},
						);
						return callBatchUpdateKeyframeSettings({
							sequenceKeyframes: updates.filter(
								({effectIndex}) => effectIndex === null,
							),
							effectKeyframes: updates.flatMap(({effectIndex, ...update}) =>
								effectIndex === null ? [] : [{...update, effectIndex}],
							),
							setters,
							getSnapshot,
							clientId,
						}).catch((err) => {
							showNotification(
								`Could not paste easing: ${(err as Error).message}`,
								3000,
							);
						});
					}

					if (paste.type === 'layer-prop') {
						for (const {nodePathInfo, update} of paste.changes) {
							const loopToggleError = getLoopToggleError(
								nodePathInfo.sequenceSubscriptionKey,
								update.key,
								update.value,
							);
							if (loopToggleError !== null) {
								showNotification(loopToggleError, 4000);
								return;
							}
						}

						const isRetiming = paste.changes[0].update.retimeKeyframes;
						const changes = paste.changes.flatMap(
							({nodePathInfo, schema, update}): SaveSequencePropChange[] => {
								const nodePath = nodePathInfo.sequenceSubscriptionKey;
								const fieldKey = update.key;
								const pasteTarget = {
									fileName: nodePath.absolutePath,
									nodePath,
									fieldKey,
									defaultValue: JSON.stringify(update.defaultValue),
									schema,
								};
								if (update.clipboardParam !== null) {
									return [
										{
											...pasteTarget,
											value: undefined,
											sourceEdit: {
												type: 'clipboard-param',
												param: update.clipboardParam,
											},
										},
									];
								}

								const loopStatus = Internals.getPropStatusesCtx(
									propStatuses,
									nodePath,
								)?.loop;
								const loopDuration =
									loopStatus?.status === 'static' &&
									loopStatus.codeValue === true
										? null
										: getLoopDurationChange({
												nodePath,
												fieldKey,
												value: update.value,
												schema,
											});
								return [
									{
										...pasteTarget,
										value: clampTimingValue(nodePath, fieldKey, update.value),
										sourceEdit: isRetiming
											? {type: 'playback-rate'}
											: undefined,
									},
									...(loopDuration === null
										? []
										: [
												{
													...pasteTarget,
													fieldKey: 'durationInFrames',
													value: loopDuration,
													defaultValue: null,
												},
											]),
								];
							},
						);
						clearTimingLimits();
						const saveOptions = {
							changes,
							effectChanges: null,
							addedKeyframes: null,
							movedKeyframes: null,
							clientId,
							actionLabel:
								paste.changes.length > 1
									? 'Paste property onto selected sequences'
									: 'Paste property',
						};
						if (!isRetiming) {
							return saveSequenceProps({...saveOptions, setPropStatuses});
						}

						const retiming = takePlaybackRatePreview(
							changes.map((change) => ({
								...change,
								defaultValue: JSON.parse(change.defaultValue ?? 'null'),
							})),
							null,
						);
						if (retiming === null) {
							return;
						}

						const preview = takePreview();
						preview.setDragOverridesBatch(
							changes.map(({nodePath, fieldKey, value}) => ({
								nodePath,
								key: fieldKey,
								value: Internals.makeStaticDragOverride(value),
							})),
							setters.updateDragOverridesBatch,
						);
						return unstable_batchedUpdates(() => {
							retiming.commit();
							return saveSequencePropsWithResult({
								...saveOptions,
								setPropStatuses: preview.setPropStatuses,
							});
						})
							.then((response) => {
								if (response && !response.canUpdate) {
									throw new Error(
										'The layer could not be updated. Try the edit again.',
									);
								}

								preview.acknowledge(response);
								retiming.preview.acknowledge(response);
							})
							.catch((err) => {
								preview.fail();
								retiming.preview.fail();
								throw err;
							});
					}

					if (paste.type === 'effect-prop') {
						return saveMultipleEffectProps({
							changes: paste.changes.map(
								({nodePathInfo, effectIndex, schema, update}) => {
									const nodePath = nodePathInfo.sequenceSubscriptionKey;
									return {
										fileName: nodePath.absolutePath,
										nodePath,
										effectIndex,
										fieldKey: update.key,
										...('effectParam' in update
											? {
													type: 'effect-param' as const,
													effectParam: update.effectParam,
												}
											: {type: 'value' as const, value: update.value}),
										defaultValue: JSON.stringify(update.defaultValue),
										schema,
									};
								},
							),
							setPropStatuses,
							clientId,
							actionLabel:
								paste.changes.length > 1
									? 'Paste effect prop onto selected effects'
									: 'Paste effect prop',
						}).then(() => {
							if (paste.changes.length > 1) {
								showNotification(
									'Pasted effect prop onto selected effects',
									2000,
								);
							}
						});
					}

					const {sequenceSubscriptionKey: targetSequenceNodePath} =
						paste.nodePathInfo;
					return pasteEffects({
						targetFileName: targetSequenceNodePath.absolutePath,
						targetSequenceNodePath,
						type:
							paste.mode === 'replace'
								? 'effects-replacing'
								: 'effects-additive',
						effects: [...paste.effects],
						clientId,
						insertAtIndices: paste.insertAtIndices && [
							...paste.insertAtIndices,
						],
					}).then((pasteResult) => {
						if (!pasteResult.success) {
							showNotification(pasteResult.reason, 4000);
						}
					});
				})
				.catch((err) => {
					showNotification(getClipboardErrorText('paste', err), 3000);
				});
		};

		// Reading ClipboardEvent data avoids the permission prompt caused by
		// navigator.clipboard.read().
		if (keybindings.isHighestContext) {
			if (copyShortcut === undefined) {
				document.addEventListener('beforecopy', handleBeforeCopy);
				document.addEventListener('copy', handleCopy);
			}

			if (cutShortcut === undefined) {
				document.addEventListener('cut', handleCut);
			}

			document.addEventListener('paste', handlePaste);
		}

		return () => {
			customCopy?.unregister();
			customCut?.unregister();
			document.removeEventListener('beforecopy', handleBeforeCopy);
			document.removeEventListener('copy', handleCopy);
			document.removeEventListener('cut', handleCut);
			document.removeEventListener('paste', handlePaste);
		};
	}, [
		deleteKeyframes,
		calculateTimeline,
		canSelect,
		confirm,
		currentSelection,
		keybindings,
		copyShortcut,
		cutShortcut,
		shortcutsDisabled,
		overrideIdToNodePathMappingsRef,
		propStatusesRef,
		previewServerState,
		sequencesRef,
		setPropStatuses,
		setters,
		getSnapshot,
		clampTimingValue,
		clearTimingLimits,
		getLoopDurationChange,
		getLoopToggleError,
		takePreview,
		takePlaybackRatePreview,
		getCurrentFrame,
	]);

	return null;
};

export const TimelineClipboardKeybindings = memo(
	TimelineClipboardKeybindingsUnmemoized,
);
