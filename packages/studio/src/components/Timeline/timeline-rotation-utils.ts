import {EditorInternals} from '@remotion/sdk';

export const {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
}: typeof EditorInternals = EditorInternals;

export type ParsedRotationEuler = ReturnType<typeof parseCssRotationToEuler>;
