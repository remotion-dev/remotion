import {EditorInternals} from '@remotion/sdk';

export type {
	ParsedTranslate,
	ParsedTranslateWithUnits,
	TranslateUnit,
} from '@remotion/sdk';

export const {
	parseTranslate,
	parseTranslateWithUnits,
	serializeTranslate,
	serializeTranslateWithUnits,
}: typeof EditorInternals = EditorInternals;
