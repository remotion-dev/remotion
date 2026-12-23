import {
	EditorInternals,
	getTimelineCopy,
	getTimelineCut,
	getTimelinePaste,
} from '@remotion/sdk';
import {
	parseKeyframeClipboardDataResult,
	parseEasingClipboardDataResult,
	type EasingClipboardData,
	type KeyframeClipboardData,
} from '@remotion/studio-shared';
import type React from 'react';
import {memo, useContext, useEffect} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {Internals, type PropStatuses} from 'remotion';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {hasClipboardFigmaPayload} from '../../helpers/clipboard-figma';
import {hasClipboardImage} from '../../helpers/clipboard-images';
import {hasClipboardSvgMarkup} from '../../helpers/clipboard-svg';
import {copyText, copyWithExecCommand} from '../../helpers/copy-text';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {
	getClipboardSourceStatus,
	projectEffectPropStatuses,
} from '../../helpers/optimistic-effect-projection';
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
import {
	getClipboardErrorText,
	getCopyReasonText,
	getCutReasonText,
	getPasteReasonText,
	statusUnknownMessage,
} from './clipboard-texts';
import {deleteSelectedTimelineItems} from './delete-selected-timeline-item';
import {getCurrentFrame} from './imperative-state';
import {
	getKeyframeClipboardDataFromSelections,
	getPasteKeyframeTarget,
} from './keyframe-clipboard';
import {saveMultipleEffectProps} from './save-effect-prop';
import {
	saveSequenceProps,
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './save-sequence-prop';
import {
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelectionCanSelect,
} from './TimelineSelection';
import {
	getEasingSelections,
	getTimelineEasingValueForSelection,
	getSelectedEasingUpdates,
	isSelectedEasingSegmentGone,
	updateSelectedTimelineEasings,
	type EasingSelection,
} from './update-selected-easing';
import {useClampSequenceTimingValue} from './use-clamp-sequence-timing-value';
import {usePlaybackRatePreview} from './use-playback-rate-preview';
import {useSequencePropPreview} from './use-sequence-prop-preview';

const {isStatusUnknown, withCurrentSourceKeys} = EditorInternals;

const copiedTexts = {
	'layer-prop': 'Copied property value',
	'effect-prop': 'Copied effect prop to clipboard',
};

const makeClipboardText = (
	payload: EasingClipboardData | KeyframeClipboardData,
) => JSON.stringify(payload);

export const getEasingClipboardDataFromSelection = ({
	selection,
	tracks,
	propStatuses,
}: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): EasingClipboardData | null => {
	const easing = getTimelineEasingValueForSelection({
		selection,
		tracks,
		propStatuses,
	});
	if (easing === null) {
		return null;
	}

	return {
		type: 'easing',
		version: 1,
		remotionClipboard: 'easing',
		easing,
	};
};

const TimelineClipboardKeybindingsUnmemoized: React.FC = () => {
	const calculateTimeline = useTimelineCalculator();
	const keybindings = useKeybinding();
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

		const copy = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'copyEffectsAndValues',
			callback: (e) => {
				const propStatuses = propStatusesRef.current;
				const sequences = sequencesRef.current;
				const overrideIdToNodePathMappings =
					overrideIdToNodePathMappingsRef.current;
				const {tracks} = calculateTimeline({
					sequences,
					overrideIdsToNodePaths: overrideIdToNodePathMappings,
				});
				const selectedItems = withCurrentSourceKeys(
					currentSelection.current.selectedItems,
					tracks,
				);
				if (selectedItems.length === 0) {
					return;
				}

				const keyframeSelections = selectedItems.filter(
					(selection) => selection.type === 'keyframe',
				);
				if (keyframeSelections.length > 0) {
					e.preventDefault();
					if (
						selectedItems.some(
							(selection) =>
								selection.type !== 'keyframe' && selection.type !== 'easing',
						)
					) {
						showNotification('Select only keyframes and easings to copy', 3000);
						return;
					}

					const payload = getKeyframeClipboardDataFromSelections({
						selections: selectedItems,
						tracks,
						propStatuses,
					});
					if (payload === null) {
						showNotification(
							selectedItems.some((item) =>
								isStatusUnknown(item, propStatuses, projectEffectPropStatuses),
							)
								? statusUnknownMessage
								: 'Select a continuous keyframe range from one property to copy',
							3000,
						);
						return;
					}

					copyText(makeClipboardText(payload)).catch((err) => {
						showNotification(
							`Could not copy keyframe: ${(err as Error).message}`,
							2000,
						);
					});
					return;
				}

				const easingSelections = getEasingSelections(selectedItems);
				if (easingSelections.length > 0) {
					e.preventDefault();
					if (
						easingSelections.length !== 1 ||
						easingSelections.length !== selectedItems.length
					) {
						showNotification('Select one easing to copy', 3000);
						return;
					}

					const payload = getEasingClipboardDataFromSelection({
						selection: easingSelections[0],
						tracks,
						propStatuses,
					});
					if (payload === null) {
						if (
							isSelectedEasingSegmentGone({
								selection: easingSelections[0],
								tracks,
								propStatuses,
							})
						) {
							return;
						}

						showNotification(
							'Cannot copy easing because it cannot be read',
							3000,
						);
						return;
					}

					copyText(makeClipboardText(payload))
						.then(() => {
							showNotification('Copied easing to clipboard', 1000);
						})
						.catch((err) => {
							showNotification(
								`Could not copy easing: ${(err as Error).message}`,
								2000,
							);
						});
					return;
				}

				const copied = getTimelineCopy({
					selectedItems,
					layers: tracks,
					getSourceStatus: (options) =>
						getClipboardSourceStatus({...options, propStatuses}),
				});
				if (!copied.canCopy) {
					const reason = getCopyReasonText(copied);
					if (reason !== null) {
						e.preventDefault();
						showNotification(reason, 3000);
					}

					return;
				}

				e.preventDefault();
				copyText(copied.text)
					.then(() => {
						showNotification(
							copied.type === 'effects'
								? copied.effectCount === 1
									? 'Copied effect to clipboard'
									: 'Copied effects to clipboard'
								: copiedTexts[copied.type],
							1000,
						);
					})
					.catch((err) => {
						showNotification(getClipboardErrorText(copied.type, err), 2000);
					});
			},
			preventDefault: false,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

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
			if (
				shouldIgnoreClipboardEvent() ||
				currentSelection.current.selectedItems.length === 0 ||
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
			const selectedItems = withCurrentSourceKeys(
				currentSelection.current.selectedItems,
				tracks,
			);
			const timelinePosition = getCurrentFrame();
			Promise.resolve()
				.then(() => {
					const keyframeResult = parseKeyframeClipboardDataResult(text);
					if (keyframeResult.status !== 'invalid') {
						if (keyframeResult.status === 'unsupported-version') {
							showNotification(
								'Cannot paste keyframe copied from a different Remotion Studio version',
								4000,
							);
							return;
						}

						const keyframeTarget = getPasteKeyframeTarget({
							selectedItems,
							payload: keyframeResult.data,
							timelinePosition,
							tracks,
							propStatuses,
						});
						if (keyframeTarget.type !== 'valid') {
							switch (keyframeTarget.type) {
								case 'none':
									showNotification(
										'Select a property or keyframe to paste onto',
										3000,
									);
									return;
								case 'multiple':
									showNotification(
										'Select one property or keyframe to paste onto',
										3000,
									);
									return;
								case 'status-unknown':
									showNotification(statusUnknownMessage, 3000);
									return;
								case 'uncopyable':
									showNotification(
										'Cannot paste onto a property that cannot be updated',
										3000,
									);
									return;
								case 'incompatible':
									showNotification(
										'The copied keyframe is not compatible with this property',
										3000,
									);
									return;
								default:
									throw new Error(
										`Unexpected paste target: ${keyframeTarget satisfies never}`,
									);
							}
						}

						return callPasteKeyframes({
							target: keyframeTarget,
							setters,
							getSnapshot,
							sequences,
							overrideIdsToNodePaths: overrideIdToNodePathMappings,
							clientId,
						});
					}

					const easingResult = parseEasingClipboardDataResult(text);
					if (easingResult.status !== 'invalid') {
						e.preventDefault();
						if (easingResult.status === 'unsupported-version') {
							showNotification(
								'Cannot paste easing copied from a different Remotion Studio version',
								4000,
							);
							return;
						}

						const easingSelections = getEasingSelections(selectedItems);
						if (
							easingSelections.length === 0 ||
							easingSelections.length !== selectedItems.length
						) {
							showNotification('Select an easing to paste onto', 3000);
							return;
						}

						const updatePromise = updateSelectedTimelineEasings({
							updates: getSelectedEasingUpdates({
								selections: easingSelections,
								tracks,
								propStatuses,
							}),
							setters,
							getSnapshot,
							clientId,
							easing: easingResult.data.easing,
						});

						if (updatePromise === null) {
							if (
								easingSelections.every((selection) =>
									isSelectedEasingSegmentGone({
										selection,
										tracks,
										propStatuses,
									}),
								)
							) {
								return;
							}

							showNotification(
								'Cannot paste onto an easing that cannot be updated',
								3000,
							);
							return;
						}

						return updatePromise.catch((err) => {
							showNotification(
								`Could not paste easing: ${(err as Error).message}`,
								3000,
							);
						});
					}

					const paste = getTimelinePaste({
						text,
						html,
						selectedItems,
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
			if (cutShortcut === undefined) {
				document.addEventListener('cut', handleCut);
			}

			document.addEventListener('paste', handlePaste);
		}

		return () => {
			copy.unregister();
			customCut?.unregister();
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
	]);

	return null;
};

export const TimelineClipboardKeybindings = memo(
	TimelineClipboardKeybindingsUnmemoized,
);
