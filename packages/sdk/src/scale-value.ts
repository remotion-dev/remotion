import {NoReactInternals} from 'remotion/no-react';

export type ParsedScale = readonly [number, number, number];

export const parseEditorScale = (value: unknown): ParsedScale => {
	return NoReactInternals.parseScaleValue(value);
};

export const serializeEditorScale = (value: ParsedScale): number | string => {
	return NoReactInternals.serializeScaleValue(value);
};
