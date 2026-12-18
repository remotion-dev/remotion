import React, {useCallback, useContext} from 'react';
import type {
	CanUpdateSequencePropStatusFalse,
	CanUpdateSequencePropStatusStatic,
	SequencePropsSubscriptionKey,
} from 'remotion';
import type {CodePosition} from '../../error-overlay/react-overlay/utils/get-source-map';
import {
	COMPUTED_VALUE_COLOR,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_40,
} from '../../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import type {
	SchemaFieldInfo,
	TimelineFieldOnDragEnd,
	TimelineFieldOnDragValueChange,
	TimelineFieldOnSave,
} from '../../helpers/timeline-layout';
import {SetSelectedModalContext} from '../../state/modals';
import {compactInputDraggerContainerStyle} from '../NewComposition/InputDragger';
import {
	axisGapStyle,
	axisRowStyle,
	firstAxisStyle,
	firstScaleAxisStyle,
	nextAxisStyle,
	nextScaleAxisStyle,
	rotationAxisStyle,
} from './timeline-axis-layout';
import {
	getTimelineDisplayText,
	getTimelineFieldDisplayValue,
	type TimelineDisplayValue,
} from './timeline-field-display-utils';
import {TimelineArrayField} from './TimelineArrayField';
import {
	isTimelinePrimitiveFieldInfo,
	TimelinePrimitiveFieldValue,
} from './TimelinePrimitiveFieldValue';
import {Transform3DModeContext} from './Transform3DModeContext';

const unsupportedStatusWrapper: React.CSSProperties = {
	alignItems: 'center',
	display: 'inline-flex',
	gap: 4,
	maxWidth: '100%',
	minWidth: 0,
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

const unsupportedLabel: React.CSSProperties = {
	color: WHITE_ALPHA_40,
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	fontStyle: 'italic',
	lineHeight: '18px',
};

const computedValue: React.CSSProperties = {
	color: COMPUTED_VALUE_COLOR,
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	lineHeight: '18px',
	minWidth: 0,
	overflow: 'hidden',
	pointerEvents: 'none',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap',
};

const computedAxisRow: React.CSSProperties = {
	...axisRowStyle,
	minWidth: 0,
	overflow: 'hidden',
	pointerEvents: 'none',
};

const computedAxis: React.CSSProperties = {
	...computedValue,
	...compactInputDraggerContainerStyle,
	color: COMPUTED_VALUE_COLOR,
};

const coordinateStyles = [
	{...computedAxis, ...firstAxisStyle},
	{...computedAxis, ...nextAxisStyle},
];

const computedRotationAxis = {...computedAxis, ...rotationAxisStyle};

const computedAxisStyles = {
	translate: coordinateStyles,
	'transform-origin': coordinateStyles,
	'uv-coordinate': coordinateStyles,
	scale: [
		{...computedAxis, ...firstScaleAxisStyle, paddingRight: 0},
		{
			...computedAxis,
			...nextScaleAxisStyle,
			width: 'auto',
			minWidth: nextScaleAxisStyle.width,
		},
	],
	'rotation-css': [computedRotationAxis, computedRotationAxis],
};

const axisNames = ['X', 'Y', 'Z'];

const fixLinkBase: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TRANSPARENT,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
	display: 'inline-block',
	flexShrink: 0,
	fontSize: 10,
	fontStyle: 'normal',
	fontWeight: 600,
	lineHeight: 1,
	textDecoration: 'none',
	width: 17,
	appearance: 'none',
	background: 'none',
	border: 'none',
	cursor: 'default',
	padding: 0,
};

export const UnsupportedStatus: React.FC<{
	readonly label: TimelineDisplayValue;
	readonly onFix?: () => void;
	readonly formattedValue: boolean;
}> = ({label, onFix, formattedValue}) => {
	const [hovered, setHovered] = React.useState(false);
	const [focused, setFocused] = React.useState(false);
	const visible = hovered || focused;

	const fixLink: React.CSSProperties = React.useMemo(() => {
		return {
			...fixLinkBase,
			opacity: visible ? 1 : 0,
			pointerEvents: visible ? 'auto' : 'none',
		};
	}, [visible]);

	const stopMousePropagation: React.MouseEventHandler<HTMLButtonElement> = (
		event,
	) => {
		event.stopPropagation();
	};

	const stopPointerPropagation: React.PointerEventHandler<HTMLButtonElement> = (
		event,
	) => {
		event.stopPropagation();
	};

	return (
		<span
			role="group"
			style={unsupportedStatusWrapper}
			onPointerEnter={() => setHovered(true)}
			onPointerLeave={() => setHovered(false)}
			aria-label={formattedValue ? getTimelineDisplayText(label) : undefined}
		>
			{typeof label === 'string' ? (
				<span
					style={formattedValue ? computedValue : unsupportedLabel}
					inert={formattedValue}
				>
					{label}
				</span>
			) : (
				<span style={computedAxisRow} inert>
					{label.values.map((value, index) => (
						<React.Fragment key={axisNames[index]}>
							{index > 0 && label.type !== 'rotation-css' ? (
								<span style={axisGapStyle} />
							) : null}
							<span style={computedAxisStyles[label.type][index === 0 ? 0 : 1]}>
								{value}
							</span>
						</React.Fragment>
					))}
				</span>
			)}
			{onFix ? (
				<button
					type="button"
					className={`${FOCUS_VISIBLE_ONLY_CLASS_NAME} ${HOVERABLE_CLASS_NAME}`}
					style={fixLink}
					aria-label="Fix computed Studio value"
					onClick={(event) => {
						stopMousePropagation(event);
						event.currentTarget.focus({preventScroll: true});
						onFix();
					}}
					onDoubleClick={stopMousePropagation}
					onPointerDown={stopPointerPropagation}
					onFocus={() => setFocused(true)}
					onBlur={() => setFocused(false)}
					tabIndex={visible ? 0 : -1}
				>
					Fix
				</button>
			) : null}
		</span>
	);
};

export const TimelineNonEditableStatus: React.FC<{
	readonly propStatus: CanUpdateSequencePropStatusFalse;
	readonly field: SchemaFieldInfo;
	readonly runtimeValue: unknown;
	readonly validatedLocation: CodePosition;
}> = ({propStatus, field, runtimeValue, validatedLocation}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const transform3DMode = useContext(Transform3DModeContext);
	const onFix = useCallback(() => {
		setSelectedModal({
			type: 'fix-computed-value',
			prop: field.key,
			location: validatedLocation,
		});
	}, [field.key, setSelectedModal, validatedLocation]);

	if (propStatus.status === 'computed') {
		return (
			<UnsupportedStatus
				label={
					runtimeValue === undefined
						? 'computed'
						: getTimelineFieldDisplayValue({
								fieldSchema: field.fieldSchema,
								value: runtimeValue,
								mode: transform3DMode ? '3d' : '2d',
							})
				}
				onFix={onFix}
				formattedValue={runtimeValue !== undefined}
			/>
		);
	}
};

export const TimelineFieldValue: React.FC<{
	readonly field: SchemaFieldInfo;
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
	if (isTimelinePrimitiveFieldInfo(field)) {
		return (
			<TimelinePrimitiveFieldValue
				effectiveValue={effectiveValue}
				field={field}
				onDragEnd={onDragEnd}
				onDragValueChange={onDragValueChange}
				onSave={onSave}
				propStatus={propStatus}
				scaleLockNodePath={scaleLockNodePath}
			/>
		);
	}

	if (field.typeName === 'array') {
		return (
			<span>
				<TimelineArrayField
					effectiveValue={effectiveValue}
					field={field}
					onDragEnd={onDragEnd}
					onDragValueChange={onDragValueChange}
					onSave={onSave}
				/>
			</span>
		);
	}

	throw new Error(`Unsupported field type: ${field.typeName}`);
};
