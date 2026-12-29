import {expect, test} from 'bun:test';
import {selectedOutlineRotationSnapStepDegrees} from '../components/selected-outline-drag';
import {
	getAngleDegrees,
	getSelectedOutlineRotationDeltaDegrees,
} from '../components/selected-outline-measurement';

test('The UV rotation handle measures its angle across 180 degrees and snaps to 15 degrees', () => {
	const center = {x: 0, y: 0};
	const from = getAngleDegrees(center, {x: -10, y: 1});
	const to = getAngleDegrees(center, {x: -10, y: -1});
	expect(getSelectedOutlineRotationDeltaDegrees({from, to})).toBeCloseTo(
		11.42,
		2,
	);
	expect(selectedOutlineRotationSnapStepDegrees).toBe(15);
});
