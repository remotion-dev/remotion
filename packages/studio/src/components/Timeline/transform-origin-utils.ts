import {EditorInternals} from '@remotion/sdk';

export const {
	axisValueToUv,
	parsedTransformOriginToPercent,
	parsedTransformOriginToUv,
	parseTransformOrigin,
	parseTransformOriginZ,
	serializeTransformOrigin,
	transformOriginPercentToUv,
}: typeof EditorInternals = EditorInternals;

export type ParsedTransformOrigin = NonNullable<
	ReturnType<typeof parseTransformOrigin>
>;

export type TransformOriginAxisValue = ParsedTransformOrigin['x'];

export type TransformOriginUnit = TransformOriginAxisValue['unit'];
