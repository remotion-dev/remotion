import {EditorInternals} from '@remotion/sdk';
import {
	parseKeyframeClipboardDataResult,
	parseEasingClipboardDataResult,
	parseEffectClipboardDataResult,
	parseEffectPropClipboardDataResult,
	parseSequencePropClipboardDataResult,
	type EasingClipboardData,
	type EffectClipboardData,
	type EffectPropClipboardData,
	type KeyframeClipboardData,
	type SequencePropClipboardData,
} from '@remotion/studio-shared';
import type React from 'react';
import {memo, useContext, useEffect, useRef} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {Internals, type PropStatuses} from 'remotion';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {hasClipboardFigmaPayload} from '../../helpers/clipboard-figma';
import {hasClipboardImage} from '../../helpers/clipboard-images';
import {hasClipboardSvgMarkup} from '../../helpers/clipboard-svg';
import {copyText} from '../../helpers/copy-text';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {projectEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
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
import {deleteSelectedTimelineItems} from './delete-selected-timeline-item';
import {
	readClipboardTextAndEffectsEnvelope,
	writeEffectsClipboardEnvelope,
} from './effects-clipboard';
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

const {
	getEffectClipboardDataFromSelections,
	getEffectPropClipboardDataFromSelection,
	getEffectsClipboardEnvelopeFromSelections,
	getPasteEffectPropTarget,
	getPasteEffectsInsertIndices,
	getPasteEffectsTarget,
	getPasteSequencePropTarget,
	getSequencePropClipboardDataFromSelection,
	isStatusUnknown,
	withCurrentSourceKeys,
} = EditorInternals;

const statusUnknownMessage =
	'This layer is still being saved. Try again in a moment.';

const makeClipboardText = (
	payload:
		| EffectClipboardData
		| EffectPropClipboardData
		| EasingClipboardData
		| KeyframeClipboardData
		| SequencePropClipboardData,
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
	const isWritingCut = useRef(false);

	useEffect(() => {
		if (!canSelect || previewServerState.type !== 'connected') {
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

				const isUnknown = selectedItems.some((item) =>
					isStatusUnknown(item, propStatuses, projectEffectPropStatuses),
				);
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
							isUnknown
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

				if (
					selectedItems.some((selection) => selection.type === 'sequence-prop')
				) {
					e.preventDefault();
					if (
						selectedItems.length !== 1 ||
						selectedItems[0]?.type !== 'sequence-prop'
					) {
						showNotification('Select one property to copy its value', 3000);
						return;
					}

					const payload = getSequencePropClipboardDataFromSelection({
						selection: selectedItems[0],
						propStatuses,
						tracks,
					});
					if (payload === null) {
						showNotification(
							isUnknown
								? statusUnknownMessage
								: 'Cannot copy property because its value cannot be copied',
							3000,
						);
						return;
					}

					copyText(makeClipboardText(payload))
						.then(() => {
							showNotification('Copied property value', 1000);
						})
						.catch((err) => {
							showNotification(
								`Could not copy property: ${(err as Error).message}`,
								2000,
							);
						});
					return;
				}

				if (
					selectedItems.some(
						(selection) => selection.type === 'sequence-effect-prop',
					)
				) {
					e.preventDefault();
					if (
						selectedItems.length !== 1 ||
						selectedItems[0]?.type !== 'sequence-effect-prop'
					) {
						showNotification('Select one effect prop to copy its value', 3000);
						return;
					}

					const payload = getEffectPropClipboardDataFromSelection({
						selection: selectedItems[0],
						propStatuses,
						projectEffectPropStatuses,
					});
					if (payload === null) {
						showNotification(
							isUnknown
								? statusUnknownMessage
								: 'Cannot copy effect prop because its value cannot be copied',
							3000,
						);
						return;
					}

					copyText(makeClipboardText(payload))
						.then(() => {
							showNotification('Copied effect prop to clipboard', 1000);
						})
						.catch((err) => {
							showNotification(
								`Could not copy effect prop: ${(err as Error).message}`,
								2000,
							);
						});
					return;
				}

				const effectClipboardData = getEffectClipboardDataFromSelections({
					selectedItems,
					propStatuses,
					projectEffectPropStatuses,
				});
				if (effectClipboardData.type === 'none') {
					return;
				}

				if (effectClipboardData.type === 'mixed') {
					e.preventDefault();
					showNotification(
						'Cannot copy individual effects together with all effects',
						3000,
					);
					return;
				}

				if (effectClipboardData.type === 'uncopyable') {
					e.preventDefault();
					showNotification(
						isUnknown
							? statusUnknownMessage
							: 'Cannot copy effects because one of them contains values that cannot be copied',
						3000,
					);
					return;
				}

				if (effectClipboardData.type === 'unsupported-import') {
					e.preventDefault();
					showNotification(
						'Cannot copy effects because the import of one of them is not supported',
						3000,
					);
					return;
				}

				e.preventDefault();
				copyText(makeClipboardText(effectClipboardData.payload))
					.then(() => {
						showNotification(
							effectClipboardData.payload.effects.length === 1
								? 'Copied effect to clipboard'
								: 'Copied effects to clipboard',
							1000,
						);
					})
					.catch((err) => {
						showNotification(
							`Could not copy effects: ${(err as Error).message}`,
							2000,
						);
					});
			},
			preventDefault: false,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		const cut = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'cutEffects',
			callback: (e) => {
				const selectedItems = withCurrentSourceKeys(
					currentSelection.current.selectedItems,
					calculateTimeline({
						sequences: sequencesRef.current,
						overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
					}).tracks,
				);
				if (selectedItems.length === 0) {
					return;
				}

				const effectClipboardData = getEffectClipboardDataFromSelections({
					selectedItems,
					propStatuses: propStatusesRef.current,
					projectEffectPropStatuses,
				});
				if (effectClipboardData.type === 'none') {
					return;
				}

				e.preventDefault();
				// Effects are deleted by index, so a second cut would delete the next effect.
				if (isWritingCut.current) {
					return;
				}

				if (effectClipboardData.type === 'mixed') {
					showNotification(
						'Cannot cut individual effects together with all effects',
						3000,
					);
					return;
				}

				if (effectClipboardData.type === 'uncopyable') {
					showNotification(
						selectedItems.some((item) =>
							isStatusUnknown(
								item,
								propStatusesRef.current,
								projectEffectPropStatuses,
							),
						)
							? statusUnknownMessage
							: 'Cannot cut effects because one of them contains values that cannot be copied',
						3000,
					);
					return;
				}

				if (effectClipboardData.type === 'unsupported-import') {
					showNotification(
						'Cannot cut effects because the import of one of them is not supported',
						3000,
					);
					return;
				}

				const envelope = getEffectsClipboardEnvelopeFromSelections({
					selectedItems,
					payload: effectClipboardData.payload,
				});
				const propStatuses = propStatusesRef.current;
				isWritingCut.current = true;
				writeEffectsClipboardEnvelope(envelope)
					.finally(() => {
						isWritingCut.current = false;
					})
					.then(() => {
						const deletePromise = deleteSelectedTimelineItems({
							currentSelection,
							selections: selectedItems,
							tracks: calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
							}).tracks,
							deleteKeyframes,
							clientId,
							confirm,
							propStatuses,
							timelinePosition: getCurrentFrame(),
						});
						return deletePromise;
					})
					.catch((err) => {
						showNotification(
							`Could not cut effects: ${(err as Error).message}`,
							2000,
						);
					});
			},
			preventDefault: false,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		const handlePaste = (e: ClipboardEvent) => {
			const {activeElement} = document;
			if (
				getActiveStudioDialog() !== null ||
				activeElement instanceof HTMLInputElement ||
				activeElement instanceof HTMLTextAreaElement
			) {
				return;
			}

			if (
				currentSelection.current.selectedItems.length === 0 ||
				e.clipboardData === null ||
				hasClipboardFigmaPayload(e.clipboardData) ||
				hasClipboardImage(e.clipboardData) ||
				hasClipboardSvgMarkup(e.clipboardData)
			) {
				return;
			}

			e.preventDefault();
			const {text, envelope} = readClipboardTextAndEffectsEnvelope(
				e.clipboardData,
			);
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

					const sequencePropResult = parseSequencePropClipboardDataResult(text);
					if (sequencePropResult.status !== 'invalid') {
						e.preventDefault();
						if (sequencePropResult.status === 'unsupported-version') {
							showNotification(
								'Cannot paste property copied from a different Remotion Studio version',
								4000,
							);
							return;
						}

						const sequencePropTarget = getPasteSequencePropTarget({
							selectedItems,
							payload: sequencePropResult.data,
							propStatuses,
							projectEffectPropStatuses,
							tracks,
						});
						if (sequencePropTarget.type !== 'valid') {
							switch (sequencePropTarget.type) {
								case 'none':
									showNotification(
										'Select a property or sequence to paste onto',
										3000,
									);
									return;
								case 'prop-mismatch':
									showNotification(
										'Select the same property to paste this value',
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
										'The copied value is not compatible with this property',
										3000,
									);
									return;
								default:
									throw new Error(
										`Unexpected paste target: ${sequencePropTarget satisfies never}`,
									);
							}
						}

						const {param} = sequencePropResult.data;
						const {targets} = sequencePropTarget;
						for (const {nodePath, fieldKey} of targets) {
							const loopToggleError = getLoopToggleError(
								nodePath,
								fieldKey,
								param.type === 'static' ? param.value : undefined,
							);
							if (loopToggleError !== null) {
								showNotification(loopToggleError, 4000);
								return;
							}
						}

						const isRetiming =
							param.type === 'static' && targets[0].fieldKey === 'playbackRate';
						const changes = targets.flatMap(
							(pasteTarget): SaveSequencePropChange[] => {
								if (param.type === 'keyframed') {
									return [
										{
											...pasteTarget,
											value: undefined,
											sourceEdit: {type: 'clipboard-param', param},
										},
									];
								}

								const {nodePath, fieldKey, schema} = pasteTarget;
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
												value: param.value,
												schema,
											});
								return [
									{
										...pasteTarget,
										value: clampTimingValue(nodePath, fieldKey, param.value),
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
								targets.length > 1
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

					const effectPropResult = parseEffectPropClipboardDataResult(text);
					if (effectPropResult.status !== 'invalid') {
						e.preventDefault();
						if (effectPropResult.status === 'unsupported-version') {
							showNotification(
								'Cannot paste effect prop copied from a different Remotion Studio version',
								4000,
							);
							return;
						}

						const effectPropTarget = getPasteEffectPropTarget({
							selectedItems,
							payload: effectPropResult.data,
							propStatuses,
							projectEffectPropStatuses,
							getEffectItems: Internals.OptimisticEffects.getItems,
							tracks,
						});

						if (effectPropTarget.type !== 'valid') {
							switch (effectPropTarget.type) {
								case 'none':
									showNotification(
										'Select matching effect props or effects to paste onto',
										3000,
									);
									return;
								case 'unsupported':
									showNotification(
										'This sequence does not support effects',
										3000,
									);
									return;
								case 'effect-type-mismatch':
									showNotification(
										'Select an effect of the same type to paste this prop',
										3000,
									);
									return;
								case 'prop-mismatch':
									showNotification(
										'Select the same effect prop, or an effect with that prop',
										3000,
									);
									return;
								case 'status-unknown':
									showNotification(statusUnknownMessage, 3000);
									return;
								case 'uncopyable':
									showNotification(
										'Cannot paste onto an effect prop that cannot be updated',
										3000,
									);
									return;
								case 'incompatible':
									showNotification(
										'The copied value is not compatible with this property',
										3000,
									);
									return;
								default:
									throw new Error(
										`Unexpected paste target: ${effectPropTarget satisfies never}`,
									);
							}
						}

						return saveMultipleEffectProps({
							changes: effectPropTarget.targets.map((pasteTarget) => ({
								fileName: pasteTarget.fileName,
								nodePath: pasteTarget.nodePath,
								effectIndex: pasteTarget.effectIndex,
								fieldKey: pasteTarget.fieldKey,
								...(effectPropResult.data.param.type === 'static'
									? {
											type: 'value' as const,
											value: effectPropResult.data.param.value,
										}
									: {
											type: 'effect-param' as const,
											effectParam: effectPropResult.data.param,
										}),
								defaultValue: pasteTarget.defaultValue,
								schema: pasteTarget.schema,
							})),
							setPropStatuses,
							clientId,
							actionLabel:
								effectPropTarget.targets.length > 1
									? 'Paste effect prop onto selected effects'
									: 'Paste effect prop',
						}).then(() => {
							if (effectPropTarget.targets.length > 1) {
								showNotification(
									'Pasted effect prop onto selected effects',
									2000,
								);
							}
						});
					}

					const result =
						envelope === null
							? parseEffectClipboardDataResult(text)
							: {status: 'valid' as const, data: envelope.payload};
					if (result.status === 'invalid') {
						return;
					}

					if (!canUseEffectOperations()) {
						return;
					}

					e.preventDefault();

					if (result.status === 'unsupported-version') {
						showNotification(
							'Cannot paste effects copied from a different Remotion Studio version',
							4000,
						);
						return;
					}

					const {data: payload} = result;
					const target = getPasteEffectsTarget(selectedItems);
					if (target.type === 'multiple') {
						showNotification(
							'Select one target sequence to paste effects',
							3000,
						);
						return;
					}

					if (target.type === 'none') {
						showNotification('Select a sequence to paste effects onto', 3000);
						return;
					}

					if (target.type === 'unsupported') {
						showNotification('This sequence does not support effects', 3000);
						return;
					}

					const {sequenceSubscriptionKey: targetSequenceNodePath} =
						target.nodePathInfo;
					const insertAtIndices = getPasteEffectsInsertIndices({
						envelope,
						targetSequenceNodePath,
					});
					return pasteEffects({
						targetFileName: targetSequenceNodePath.absolutePath,
						targetSequenceNodePath,
						type: payload.type,
						effects: payload.effects,
						clientId,
						insertAtIndices,
					}).then((pasteResult) => {
						if (!pasteResult.success) {
							showNotification(pasteResult.reason, 4000);
						}
					});
				})
				.catch((err) => {
					showNotification(`Could not paste: ${(err as Error).message}`, 3000);
				});
		};

		// Reading ClipboardEvent data avoids the permission prompt caused by
		// navigator.clipboard.read().
		if (keybindings.isHighestContext && !areKeyboardShortcutsDisabled()) {
			document.addEventListener('paste', handlePaste);
		}

		return () => {
			copy.unregister();
			cut.unregister();
			document.removeEventListener('paste', handlePaste);
		};
	}, [
		deleteKeyframes,
		calculateTimeline,
		canSelect,
		confirm,
		currentSelection,
		keybindings,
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
