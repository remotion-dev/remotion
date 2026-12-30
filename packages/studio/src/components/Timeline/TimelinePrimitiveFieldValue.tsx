import React from 'react';
import type {
	ArrayFieldSchema,
	CanUpdateSequencePropStatusStatic,
	SequencePropsSubscriptionKey,
	VisibleFieldSchema,
} from 'remotion';
import type {
	SchemaFieldInfo,
	TimelineFieldOnDragEnd,
	TimelineFieldOnDragValueChange,
	TimelineFieldOnSave,
} from '../../helpers/timeline-layout';
import {TimelineAssetField} from './TimelineAssetField';
import {TimelineBooleanField} from './TimelineBooleanField';
import {TimelineColorField} from './TimelineColorField';
import {TimelineEnumField} from './TimelineEnumField';
import {TimelineFontFamilyField} from './TimelineFontFamilyField';
import {TimelineFontWeightField} from './TimelineFontWeightField';
import {TimelineNumberField} from './TimelineNumberField';
import {TimelineRotationField} from './TimelineRotationField';
import {TimelineScaleField} from './TimelineScaleField';
import {TimelineTextContentField} from './TimelineTextContentField';
import {TimelineTransformOriginField} from './TimelineTransformOriginField';
import {TimelineTransitionEasingField} from './TimelineTransitionEasingField';
import {TimelineTranslateField} from './TimelineTranslateField';
import {TimelineUvCoordinateField} from './TimelineUvCoordinateField';

const inlineWrapper: React.CSSProperties = {
	fontSize: 12,
};

const assetInlineWrapper: React.CSSProperties = {
	...inlineWrapper,
	display: 'flex',
	flex: 1,
	minWidth: 0,
};

type CaptionsFieldSchema = Extract<
	VisibleFieldSchema,
	{type: 'remotion-captions'}
>;

type PrimitiveFieldSchema = Exclude<
	VisibleFieldSchema,
	ArrayFieldSchema | CaptionsFieldSchema
>;

export type TimelinePrimitiveFieldInfo = Omit<
	SchemaFieldInfo,
	'fieldSchema' | 'typeName'
> & {
	readonly fieldSchema: PrimitiveFieldSchema;
	readonly typeName: PrimitiveFieldSchema['type'];
};

export const isTimelinePrimitiveFieldInfo = (
	field: SchemaFieldInfo,
): field is TimelinePrimitiveFieldInfo => {
	return (
		field.typeName !== 'array' &&
		field.fieldSchema.type !== 'array' &&
		field.fieldSchema.type !== 'remotion-captions'
	);
};

export const TimelinePrimitiveFieldValue: React.FC<{
	readonly field: TimelinePrimitiveFieldInfo;
	readonly onSave: TimelineFieldOnSave;
	readonly onDragValueChange: TimelineFieldOnDragValueChange;
	readonly onDragEnd: TimelineFieldOnDragEnd;
	readonly propStatus: CanUpdateSequencePropStatusStatic;
	readonly effectiveValue: unknown;
	readonly scaleLockNodePath: SequencePropsSubscriptionKey | null;
}> = ({
	field,
	onSave,
	onDragValueChange,
	onDragEnd,
	propStatus,
	effectiveValue,
	scaleLockNodePath,
}) => {
	if (field.typeName === 'transition-easing') {
		return (
			<TimelineTransitionEasingField
				propStatus={propStatus}
				onDragValueChange={onDragValueChange}
				onDragEnd={onDragEnd}
				onSave={onSave}
			/>
		);
	}

	if (field.typeName === 'number') {
		return (
			<TimelineNumberField
				effectiveValue={effectiveValue}
				field={field}
				onDragEnd={onDragEnd}
				onDragValueChange={onDragValueChange}
				onSave={onSave}
				propStatus={propStatus}
			/>
		);
	}

	if (
		field.typeName === 'rotation-css' ||
		field.typeName === 'rotation-degrees'
	) {
		return (
			<span>
				<TimelineRotationField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'translate') {
		return (
			<span>
				<TimelineTranslateField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'transform-origin') {
		return (
			<span>
				<TimelineTransformOriginField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'scale') {
		if (scaleLockNodePath === null) {
			throw new Error('Expected scale lock node path for scale field');
		}

		return (
			<span>
				<TimelineScaleField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
					scaleLockNodePath={scaleLockNodePath}
				/>
			</span>
		);
	}

	if (field.typeName === 'uv-coordinate') {
		return (
			<span>
				<TimelineUvCoordinateField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'boolean') {
		return (
			<span>
				<TimelineBooleanField
					effectiveValue={effectiveValue}
					field={field}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'color') {
		return (
			<span>
				<TimelineColorField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'enum') {
		return (
			<span style={inlineWrapper}>
				<TimelineEnumField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (
		field.typeName === 'string' ||
		field.typeName === 'text-content' ||
		field.typeName === 'svg-path'
	) {
		return (
			<TimelineTextContentField
				inlineEditor={null}
				effectiveValue={effectiveValue}
				field={field}
				nodePath={scaleLockNodePath}
				onDragEnd={onDragEnd}
				onDragValueChange={onDragValueChange}
				onSave={onSave}
				propStatus={propStatus}
			/>
		);
	}

	if (field.typeName === 'font-family') {
		return (
			<span style={inlineWrapper}>
				<TimelineFontFamilyField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'font-weight') {
		return (
			<span style={inlineWrapper}>
				<TimelineFontWeightField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	if (field.typeName === 'asset') {
		return (
			<span style={assetInlineWrapper}>
				<TimelineAssetField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
					propStatus={propStatus}
				/>
			</span>
		);
	}

	throw new Error(`Unsupported field type: ${field.typeName satisfies never}`);
};
