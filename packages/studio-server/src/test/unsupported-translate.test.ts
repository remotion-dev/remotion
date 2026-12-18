import assert from 'assert';
import {expect, test} from 'bun:test';
import {computeSequencePropsStatusFromContent} from '../preview-server/routes/can-update-sequence-props';
import {lineColumnToNodePath} from './test-utils';

const makeComponent = (
	translateValue: string,
) => `import {Video} from '@remotion/media';

const src = 'https://remotion.media/video.mp4';

export const Component = () => {
	return (
		<Video
			src={src}
			style={{
				translate: '${translateValue}',
				scale: 2.47,
			}}
			playbackRate={2.19}
		/>
	);
};

`;

const getTranslateStatus = (translateValue: string) => {
	const input = makeComponent(translateValue);
	const result = computeSequencePropsStatusFromContent({
		fileContents: input,
		nodePath: lineColumnToNodePath(input, 7),
		componentIdentity: null,
		keys: ['style.translate'],
		effects: [],
	});

	assert(result.canUpdate);
	return result.props['style.translate'];
};

// Supported: two values in pixels
test('Should be able to update translate if it is two pixel values', () => {
	const status = getTranslateStatus('0px 202px');
	expect(status.status).toBe('static');
	assert(status.status === 'static');
	expect(status.codeValue).toBe('0px 202px');
});

// Supported: single value in pixels
test('Should be able to update translate if it is a single pixel value', () => {
	const status = getTranslateStatus('100px');
	expect(status.status).toBe('static');
	assert(status.status === 'static');
	expect(status.codeValue).toBe('100px');
});

test('Should be able to update translate with 0px', () => {
	const status = getTranslateStatus('0px');
	expect(status.status).toBe('static');
	assert(status.status === 'static');
	expect(status.codeValue).toBe('0px');
});

test('Should be able to update translate with negative pixel values', () => {
	const status = getTranslateStatus('-50px 100px');
	expect(status.status).toBe('static');
	assert(status.status === 'static');
	expect(status.codeValue).toBe('-50px 100px');
});

// Supported: three values (x, y, z)
test('Should be able to update translate with three pixel values', () => {
	const status = getTranslateStatus('3px 59.1px -170.6px');
	expect(status.status).toBe('static');
	assert(status.status === 'static');
	expect(status.codeValue).toBe('3px 59.1px -170.6px');
});

// Unsupported: global CSS values
test('Should not support translate with "inherit"', () => {
	const status = getTranslateStatus('inherit');
	expect(status.status).toBe('computed');
});

test('Should not support translate with "initial"', () => {
	const status = getTranslateStatus('initial');
	expect(status.status).toBe('computed');
});

test('Should not support translate with "unset"', () => {
	const status = getTranslateStatus('unset');
	expect(status.status).toBe('computed');
});

test('Should not support translate with "revert"', () => {
	const status = getTranslateStatus('revert');
	expect(status.status).toBe('computed');
});

test('Should not support translate with "revert-layer"', () => {
	const status = getTranslateStatus('revert-layer');
	expect(status.status).toBe('computed');
});

// Unsupported: keyword values
test('Should not support translate with "none"', () => {
	const status = getTranslateStatus('none');
	expect(status.status).toBe('computed');
});

test('Should preserve a single percentage translate without enabling keyframes', () => {
	const status = getTranslateStatus('50%');
	expect(status).toMatchObject({
		status: 'static',
		codeValue: '50%',
		canKeyframe: false,
	});
});

test('Should preserve mixed px and percentage translate without enabling keyframes', () => {
	const status = getTranslateStatus('100px 50%');
	expect(status).toMatchObject({
		status: 'static',
		codeValue: '100px 50%',
		canKeyframe: false,
	});
});

// Unsupported: other units
test('Should not support translate with em values', () => {
	const status = getTranslateStatus('10em');
	expect(status.status).toBe('computed');
});

test('Should not support translate with rem values', () => {
	const status = getTranslateStatus('10rem');
	expect(status.status).toBe('computed');
});
