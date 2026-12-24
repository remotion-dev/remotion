import {expect, test} from 'bun:test';
import {
	parsedTransformOriginToUv,
	parseTransformOrigin,
	serializeTransformOrigin,
} from '../transform-origin-value';

test('Transform origin parser supports keywords, percentages, px and z', () => {
	const keyword = parseTransformOrigin('left bottom');
	expect(keyword).not.toBeNull();
	expect(
		parsedTransformOriginToUv({
			parsed: keyword!,
			width: 200,
			height: 100,
		}),
	).toEqual([0, 1]);

	const px = parseTransformOrigin('100px 25% 10px');
	expect(px).not.toBeNull();
	expect(
		parsedTransformOriginToUv({
			parsed: px!,
			width: 200,
			height: 100,
		}),
	).toEqual([0.5, 0.25]);
	expect(serializeTransformOrigin({uv: [0.5, 0.25], z: px!.z})).toBe(
		'50% 25% 10px',
	);
});

test('Transform origin parser rejects unsupported calc values', () => {
	expect(parseTransformOrigin('calc(50% + 10px) 50%')).toBeNull();
});
