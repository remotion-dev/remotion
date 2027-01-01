import {getEditorPropEdit} from '@remotion/sdk';
import {getHistoryFieldLabel} from '@remotion/studio-shared';
import React, {useCallback, useContext, useState} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {BLUE} from '../../helpers/colors';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {noop} from '../../helpers/noop';
import type {
	SchemaFieldInfo,
	TimelineFieldOnSave,
	TimelineFieldOnDragEnd,
} from '../../helpers/timeline-layout';
import {ContextMenu} from '../ContextMenu';
import {showNotification} from '../Notifications/NotificationCenter';
import {propUpdateToSaveChange} from '../Timeline/prop-update-to-save-change';
import {saveSequencePropsWithResult} from '../Timeline/save-sequence-prop';
import {
	getStudioSequencePropStatus,
	type LayerKeyframeTiming,
} from '../Timeline/sequence-keyframe-timing';
import {getTimelineFieldDisplayValue} from '../Timeline/timeline-field-display-utils';
import {TimelineExpandArrowSpacer} from '../Timeline/TimelineExpandArrowButton';
import {TimelineFieldRowContent} from '../Timeline/TimelineFieldRowContent';
import {TimelineLayerEyeSpacer} from '../Timeline/TimelineLayerEye';
import {TimelineRowChrome} from '../Timeline/TimelineRowChrome';
import {
	TimelineFieldValue,
	UnsupportedStatus,
} from '../Timeline/TimelineSchemaField';
import {getTransitionEasingLabel} from '../Timeline/TimelineTransitionEasingField';
import {Transform3DModeContext} from '../Timeline/Transform3DModeContext';
import {useClampSequenceTimingValue} from '../Timeline/use-clamp-sequence-timing-value';
import {usePlaybackRatePreview} from '../Timeline/use-playback-rate-preview';
import {useSequencePropPreview} from '../Timeline/use-sequence-prop-preview';
import {useTimelineFieldEdit} from '../Timeline/use-timeline-field-edit';
import {MultiSequenceNumberField} from './MultiSequenceNumberField';

export type MultiSequenceTarget = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly controls: NonNullable<TSequence['controls']>;
	readonly keyframeTiming: LayerKeyframeTiming | null;
};

export const MultiSequenceField: React.FC<{
	readonly field: SchemaFieldInfo;
	readonly targets: MultiSequenceTarget[];
	readonly runtimeValues: readonly Readonly<Record<string, unknown>>[];
	readonly readOnlyStudio: boolean;
}> = ({field, targets, runtimeValues, readOnlyStudio}) => {
	const {
		clampTimingValue,
		clearTimingLimits,
		getLoopDurationChange,
		getLoopToggleError,
	} = useClampSequenceTimingValue();
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const {setPropStatuses, updateDragOverridesBatch} = useContext(
		Internals.VisualModeSettersContext,
	);
	const {getPreview, takePreview, cancelPreview} = useSequencePropPreview();
	const {
		preview: previewPlaybackRate,
		take: takePlaybackRatePreview,
		cancel: cancelPlaybackRatePreview,
	} = usePlaybackRatePreview();
	const {markEdit, finishEdit} = useTimelineFieldEdit();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const transform3DMode = useContext(Transform3DModeContext);
	const [editingMixed, setEditingMixed] = useState(false);
	const statuses = targets.map((target) =>
		getStudioSequencePropStatus(
			propStatuses,
			target.nodePath,
			field.key,
			target.keyframeTiming,
		),
	);
	const values = readOnlyStudio
		? targets.map((_, index) => {
				const runtimeValue = runtimeValues[index]?.[field.key];
				return runtimeValue === undefined
					? field.fieldSchema.default
					: runtimeValue;
			})
		: statuses.map((status) =>
				status?.status === 'static'
					? Internals.getEffectiveVisualModeValue({
							propStatus: status,
							dragOverrideValue: undefined,
							defaultValue: field.fieldSchema.default,
							shouldResortToDefaultValueIfUndefined: true,
						})
					: undefined,
			);
	const mixed = values.some(
		(value) => JSON.stringify(value) !== JSON.stringify(values[0]),
	);
	const staticStatuses = statuses.flatMap((status) =>
		status?.status === 'static' ? [status] : [],
	);
	const staticValues =
		readOnlyStudio || staticStatuses.length === statuses.length;
	const pixelOffsets =
		field.typeName === 'translate' &&
		values.every(
			(value) =>
				typeof value === 'string' &&
				/^-?\d+(?:\.\d+)?px(?:\s+-?\d+(?:\.\d+)?px){0,2}$/.test(value),
		);
	const editable =
		!readOnlyStudio &&
		isStudioInteractivityEnabled() &&
		previewServerState.type === 'connected' &&
		(field.typeName !== 'translate' || !mixed || pixelOffsets) &&
		staticValues;
	const clear = useCallback<TimelineFieldOnDragEnd>(
		(reason) => {
			if (reason === 'commit') return;
			markEdit();
			clearTimingLimits();
			cancelPreview();
			cancelPlaybackRatePreview();
		},
		[cancelPlaybackRatePreview, cancelPreview, clearTimingLimits, markEdit],
	);
	const preview = useCallback(
		(nextValues: unknown[]) => {
			if (!editable || targets.length === 0) {
				return;
			}

			const clamped = targets.map((target, index) =>
				clampTimingValue(target.nodePath, field.key, nextValues[index]),
			);
			const updates = targets.map((target, index) => ({
				nodePath: target.nodePath,
				key: field.key,
				value: Internals.makeStaticDragOverride(clamped[index]),
			}));
			markEdit();
			unstable_batchedUpdates(() => {
				previewPlaybackRate(
					targets.map((target, index) => ({
						nodePath: target.nodePath,
						fieldKey: field.key,
						value: clamped[index],
						defaultValue: field.fieldSchema.default,
					})),
				);
				getPreview().setDragOverridesBatch(updates, updateDragOverridesBatch);
			});
		},
		[
			previewPlaybackRate,
			getPreview,
			markEdit,
			updateDragOverridesBatch,
			clampTimingValue,
			editable,
			field.fieldSchema.default,
			field.key,
			targets,
		],
	);
	const save = useCallback(
		(nextValues: unknown[], options: Parameters<TimelineFieldOnSave>[1]) => {
			if (!editable || previewServerState.type !== 'connected') {
				clear('cancel');
				return Promise.resolve();
			}

			markEdit();
			const owner = takePreview();
			const currentTargets = targets.flatMap((target) => {
				const nodePath = owner.getNodePath(target.nodePath);
				return nodePath === null ? [] : [{...target, nodePath}];
			});
			if (currentTargets.length !== targets.length) {
				owner.cancel();
				cancelPlaybackRatePreview();
				clearTimingLimits();
				return Promise.resolve();
			}

			for (const [index, target] of currentTargets.entries()) {
				const loopToggleError = getLoopToggleError(
					target.nodePath,
					field.key,
					nextValues[index],
				);
				if (loopToggleError !== null) {
					owner.cancel();
					clearTimingLimits();
					showNotification(loopToggleError, 4000);
					return Promise.resolve();
				}
			}

			const clamped = currentTargets.map((target, index) =>
				clampTimingValue(target.nodePath, field.key, nextValues[index]),
			);
			clearTimingLimits();
			const retiming = takePlaybackRatePreview(
				targets.map((target, index) => ({
					nodePath: target.nodePath,
					fieldKey: field.key,
					value: clamped[index],
					defaultValue: field.fieldSchema.default,
				})),
				null,
			);
			if (retiming === null) {
				owner.cancel();
				return Promise.resolve();
			}

			const loopDurationChanges = currentTargets.map((target, index) =>
				values[index] === true
					? null
					: getLoopDurationChange({
							nodePath: target.nodePath,
							fieldKey: field.key,
							value: clamped[index],
							schema: target.controls.schema,
						}),
			);
			const preparesSource =
				options?.sourceEdit?.type === 'google-font' ||
				options?.sourceEdit?.type === 'clipboard-param';
			if (!preparesSource)
				owner.setDragOverridesBatch(
					targets.flatMap((target, index) => {
						const loopDuration = loopDurationChanges[index];
						return [
							{
								nodePath: target.nodePath,
								key: field.key,
								value: Internals.makeStaticDragOverride(clamped[index]),
							},
							...(loopDuration === null
								? []
								: [
										{
											nodePath: target.nodePath,
											key: 'durationInFrames',
											value: Internals.makeStaticDragOverride(loopDuration),
										},
									]),
						];
					}),
					updateDragOverridesBatch,
				);
			return finishEdit(
				unstable_batchedUpdates(() => {
					retiming.commit();
					return saveSequencePropsWithResult({
						changes: currentTargets.flatMap((target, index) => {
							const base = {
								fileName: target.nodePath.absolutePath,
								nodePath: target.nodePath,
								schema: target.controls.schema,
							};
							const loopDuration = loopDurationChanges[index];
							const {update} = getEditorPropEdit({
								field: field.fieldSchema,
								key: field.key,
								propStatus: staticStatuses[index],
								value: clamped[index],
							});
							return [
								{
									...base,
									...propUpdateToSaveChange(
										update,
										options?.sourceEdit ?? null,
									),
								},
								...(loopDuration === null
									? []
									: [
											{
												...base,
												fieldKey: 'durationInFrames',
												value: loopDuration,
												defaultValue: null,
											},
										]),
							];
						}),
						effectChanges: null,
						addedKeyframes: null,
						movedKeyframes: null,
						setPropStatuses: preparesSource
							? setPropStatuses
							: owner.setPropStatuses,
						clientId: previewServerState.clientId,
						actionLabel: `Multi-Item ${getHistoryFieldLabel(field.description ?? field.key)} Change`,
					});
				})
					.then((response) => {
						if (response && !response.canUpdate)
							throw new Error(
								'The layers could not be updated. Try the edit again.',
							);
						owner.acknowledge(response);
						retiming.preview.acknowledge(response);
					})
					.catch((error) => {
						owner.fail();
						retiming.preview.fail();
						showNotification(
							`Could not save shared control: ${error instanceof Error ? error.message : String(error)}`,
							3000,
						);
					}),
				() => setEditingMixed(false),
			);
		},
		[
			editable,
			previewServerState,
			clear,
			markEdit,
			takePreview,
			takePlaybackRatePreview,
			cancelPlaybackRatePreview,
			targets,
			values,
			staticStatuses,
			clampTimingValue,
			clearTimingLimits,
			getLoopDurationChange,
			getLoopToggleError,
			field,
			updateDragOverridesBatch,
			finishEdit,
			setPropStatuses,
		],
	);
	let inlineEditor: React.ReactNode = null;
	let content: React.ReactNode;
	if (!editable) {
		content = (
			<UnsupportedStatus
				formattedValue={staticValues}
				label={
					!staticValues
						? statuses.some((status) => !status)
							? 'Loading…'
							: statuses.some((status) => status?.status === 'computed')
								? 'Computed'
								: 'Keyframed'
						: mixed
							? 'Mixed'
							: field.typeName === 'transition-easing'
								? getTransitionEasingLabel(values[0])
								: getTimelineFieldDisplayValue({
										fieldSchema: field.fieldSchema,
										value: values[0],
										mode: transform3DMode ? '3d' : '2d',
									})
				}
			/>
		);
	} else if (
		(field.typeName === 'number' &&
			values.every(
				(value) => typeof value === 'number' && Number.isFinite(value),
			)) ||
		pixelOffsets
	) {
		content = (
			<MultiSequenceNumberField
				field={field}
				values={values}
				onPreview={preview}
				onSave={(next) => save(next, undefined)}
				onClear={clear}
			/>
		);
	} else if (mixed && !editingMixed) {
		content = (
			<button
				type="button"
				style={{
					appearance: 'none',
					border: 'none',
					background: 'none',
					color: BLUE,
					fontSize: 12,
					padding: 0,
				}}
				aria-label="Set a value for all selected sequences"
				onClick={() => {
					markEdit();
					setEditingMixed(true);
				}}
			>
				Mixed
			</button>
		);
	} else {
		const editor = (
			<TimelineFieldValue
				field={field}
				effectiveValue={
					mixed && field.typeName === 'number' ? undefined : values[0]
				}
				propStatus={{
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: mixed ? undefined : values[0],
				}}
				scaleLockNodePath={
					field.typeName === 'string' || field.typeName === 'text-content'
						? null
						: targets[0].nodePath
				}
				onSave={(value, options) =>
					save(
						targets.map(() => value),
						options,
					)
				}
				onDragValueChange={(value) => preview(targets.map(() => value))}
				onDragEnd={clear}
			/>
		);
		if (field.typeName === 'transition-easing') {
			content = mixed ? 'Mixed' : getTransitionEasingLabel(values[0]);
			inlineEditor = editor;
		} else {
			content = (
				<>
					{mixed ? <span style={{fontSize: 12}}>Mixed · </span> : null}
					{editor}
				</>
			);
		}
	}

	const row = (
		<TimelineRowChrome
			depth={0}
			eye={<TimelineLayerEyeSpacer />}
			arrow={<TimelineExpandArrowSpacer />}
			style={{minHeight: field.rowHeight}}
			selected={false}
			selectable={false}
			onSelect={noop}
			showSelectedBackground={false}
			containsSelection={false}
			outerHeight={null}
			showBottomBorder={false}
		>
			<TimelineFieldRowContent field={field} rowDepth={0} selected={false}>
				{content}
			</TimelineFieldRowContent>
		</TimelineRowChrome>
	);
	if (field.key !== 'premountFor' || field.fieldSchema.default !== undefined) {
		return (
			<>
				{row}
				{inlineEditor}
			</>
		);
	}

	return (
		<ContextMenu
			getItems={() => [
				{
					type: 'item',
					id: 'reset-premount-for',
					keyHint: null,
					label: 'Reset',
					leftItem: null,
					disabled: !editable || values.every((value) => value === undefined),
					onClick: () =>
						save(
							targets.map(() => undefined),
							undefined,
						),
					quickSwitcherLabel: null,
					subMenu: null,
					value: 'reset-premount-for',
				},
			]}
		>
			{row}
		</ContextMenu>
	);
};
