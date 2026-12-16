import {expect, test} from 'bun:test';
import {springCalculation} from '../spring/spring-utils';

test('reverse and fractional seeks reproduce every field of a sequential spring', () => {
	for (const damping of [0.25, 20, 25]) {
		const sample = (frame: number, overshootClamping: boolean) =>
			springCalculation({
				frame,
				fps: 29.97,
				config: {damping, overshootClamping},
			});
		// Clamping is applied by spring() after the simulation. Use independent
		// cache keys so the reverse seeks cannot reuse the sequential results.
		const sequential = Array.from({length: 260}, (_, frame) => {
			const integer = sample(frame, false);
			const fractional = sample(frame + 0.25, false);
			return {integer, fractional};
		});
		for (const frame of [259, 192, 65, 63, 128, 127, 64, 0, 191]) {
			expect(sample(frame + 0.25, true)).toEqual(sequential[frame].fractional);
			expect(sample(frame, true)).toEqual(sequential[frame].integer);
		}
	}
});

test('evicting requested frames and configuration history preserves a late seek', () => {
	const sample = (frame: number, stiffness: number) =>
		springCalculation({frame, fps: 60, config: {damping: 0.125, stiffness}});
	const original = {...sample(8321.25, 90)};
	for (let stiffness = 91; stiffness <= 160; stiffness++) {
		for (let frame = 64; frame < 96; frame++) {
			sample(frame, stiffness);
		}
	}

	expect(sample(8321.25, 90)).toEqual(original);
});
