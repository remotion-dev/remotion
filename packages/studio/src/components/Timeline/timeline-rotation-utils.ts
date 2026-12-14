import {EditorInternals, parseEditorRotation} from '@remotion/sdk';
import {normalizeTimelineNumber} from './timeline-field-utils';

export type ParsedRotationEuler = readonly [number, number, number];

export const parseCssRotationToDegrees = (value: string): number => {
	const parsed = parseEditorRotation(value);
	if (parsed) {
		return parsed.degrees;
	}

	if (typeof DOMMatrix === 'undefined') {
		return 0;
	}

	try {
		const m = new DOMMatrix(`rotate(${value})`);
		return normalizeTimelineNumber(Math.atan2(m.b, m.a) * (180 / Math.PI));
	} catch {
		return 0;
	}
};

export const parseCssRotationToEuler = (value: string): ParsedRotationEuler => {
	return (
		EditorInternals.parseRotationToEuler(value) ?? [
			0,
			0,
			parseCssRotationToDegrees(value),
		]
	);
};
