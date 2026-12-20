import {describe, expect, test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {Html5Audio} from '../audio/html5-audio.js';
import {Sequence} from '../Sequence.js';
import {validateMediaProps} from '../validate-media-props.js';
import {Html5Video} from '../video/html5-video.js';
import {OffthreadVideo} from '../video/OffthreadVideo.js';
import {expectToThrow} from './expect-to-throw.js';
import {WrapSequenceContext} from './wrap-sequence-context.js';

describe('ValidateMediaProps should throw with invalid volume inputs', () => {
	const testComponents: string[] = ['Audio', 'Video'];
	testComponents.forEach((component) => {
		test(`It should not allow an ${component} element to have a negative volume `, () => {
			expectToThrow(
				// @ts-expect-error
				() => validateMediaProps({volume: -1}, component),
				new RegExp(
					`You have passed a volume below 0 to your <${component} /> component. Volume must be between 0 and 1`,
				),
			);
		});
		test(`It should not allow an ${component} element to have a non-finite volume`, () => {
			expectToThrow(
				// @ts-expect-error
				() => validateMediaProps({volume: NaN}, component),
				new RegExp(
					`You have passed a volume of NaN to your <${component} /> component. Volume must be a real number.`,
				),
			);
			expectToThrow(
				// @ts-expect-error
				() => validateMediaProps({volume: Infinity}, component),
				new RegExp(
					`You have passed a volume of Infinity to your <${component} /> component. Volume must be a real number.`,
				),
			);
		});
		test(`It should not allow an ${component} element to have an invalid type`, () => {
			expectToThrow(
				// @ts-expect-error
				() => validateMediaProps({volume: 'invalidType'}, component),
				new RegExp(
					`You have passed a volume of type string to your <${component} /> component.`,
				),
			);
		});
	});
});

describe('ValidateMediaProps should not throw with valid volume inputs', () => {
	const validInputs: (number | Function | undefined)[] = [
		0,
		1,
		undefined,
		() => 1,
		(x: number) => x,
	];
	validInputs.forEach((vol) =>
		test(`valid volume ${vol} shold not throw`, () => {
			// @ts-expect-error
			expect(() => validateMediaProps({volume: vol}, 'Video')).not.toThrow();
		}),
	);
});

describe('ValidateMediaProps should throw with invalid playbackRate', () => {
	test(`It should not allow playbackRate of 0 or below.`, () => {
		expectToThrow(
			() =>
				validateMediaProps({playbackRate: -1, volume: undefined}, 'Html5Audio'),
			/You have passed a playbackRate of -1 to your <Html5Audio \/> component. Playback rate must be a real number above 0./,
		);
	});
	test(`It should not allow non-finite playbackRate.`, () => {
		expectToThrow(
			() =>
				validateMediaProps(
					{playbackRate: Infinity, volume: undefined},
					'Html5Audio',
				),
			/You have passed a playbackRate of Infinity to your <Html5Audio \/> component. Playback rate must be a real number above 0./,
		);
	});
	test(`It should not allow NaN playbackRate.`, () => {
		expectToThrow(
			() =>
				validateMediaProps(
					{playbackRate: NaN, volume: undefined},
					'Html5Audio',
				),
			/You have passed a playbackRate of NaN to your <Html5Audio \/> component. Playback rate must be a real number above 0./,
		);
	});
	test(`It should not allow regular playbackrate.`, () => {
		expect(() =>
			validateMediaProps({playbackRate: 1, volume: undefined}, 'Html5Audio'),
		).not.toThrow();
	});
});

describe('ValidateMediaProps should validate preservePitch', () => {
	const testComponents = [
		'Audio',
		'Video',
		'Html5Audio',
		'Html5Video',
	] as const;

	testComponents.forEach((component) => {
		test(`It should allow ${component} preservePitch to be undefined`, () => {
			expect(() =>
				validateMediaProps(
					{playbackRate: 1, preservePitch: undefined, volume: undefined},
					component,
				),
			).not.toThrow();
		});

		test(`It should allow ${component} preservePitch to be true`, () => {
			expect(() =>
				validateMediaProps(
					{playbackRate: 1, preservePitch: true, volume: undefined},
					component,
				),
			).not.toThrow();
		});

		test(`It should allow ${component} preservePitch to be false`, () => {
			expect(() =>
				validateMediaProps(
					{playbackRate: 1, preservePitch: false, volume: undefined},
					component,
				),
			).not.toThrow();
		});
	});

	test('It should reject non-boolean preservePitch values', () => {
		expectToThrow(
			() =>
				validateMediaProps(
					{
						playbackRate: 1,
						// @ts-expect-error
						preservePitch: 'yes',
						volume: undefined,
					},
					'Html5Video',
				),
			/'preservePitch' must be a boolean or undefined but got 'string' instead/,
		);
	});
});

test('legacy media components reject speed and pitch callbacks, including on trimmed clips', () => {
	for (const Media of [Html5Audio, Html5Video, OffthreadVideo]) {
		expect(() =>
			renderToStaticMarkup(
				<WrapSequenceContext currentFrame={5}>
					<Sequence playbackRate={(frame) => (frame < 3 ? 1 : 2)}>
						<Sequence playbackRate={0.5}>
							<Media src="clip.mp4" trimBefore={10} />
						</Sequence>
					</Sequence>
				</WrapSequenceContext>,
			),
		).toThrow(/speed ramp.*@remotion\/media/);
		for (const key of ['playbackRate', 'toneFrequency'] as const) {
			const props = {[key]: () => 1};
			expect(() =>
				renderToStaticMarkup(
					<WrapSequenceContext currentFrame={0}>
						<Media src="clip.mp4" trimBefore={10} {...props} />
					</WrapSequenceContext>,
				),
			).toThrow(new RegExp(key + '.*@remotion/media'));
		}
	}
});
