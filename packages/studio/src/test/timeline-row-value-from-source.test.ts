import {expect, test} from 'bun:test';
import {getNodeProps, getNodes, type CodemodProject} from '@remotion/codemods';
import {Easing, interpolate} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getPropValueAtFrame} from '../components/Timeline/get-timeline-prop-value';

const filePath = 'src/Video.tsx';

const getRowValue = ({
	style,
	key,
	frame,
}: {
	style: string;
	key: string;
	frame: number;
}) => {
	const project: CodemodProject = {
		rootDir: '/',
		files: {
			[filePath]: `import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
export const MyComp = () => {
	const frame = useCurrentFrame();
	return <AbsoluteFill style={${style}}>Hello</AbsoluteFill>;
};
`,
		},
	};
	const [node] = getNodes({project, filePath});
	const {props} = getNodeProps({project, node, keys: [key]});
	return getPropValueAtFrame({
		propStatus: NoReactInternals.evaluateSourcePropStatuses(props, null)[key],
		dragOverrideValue: undefined,
		defaultValue: undefined,
		runtimeValue: undefined,
		displayFrame: frame,
		keyframeDisplayOffset: 0,
		keyframePlaybackRate: 1,
	});
};

test('shows the rendered font weight for keyframes with keywords', () => {
	expect(
		getRowValue({
			style: `{fontWeight: interpolate(frame, [0, 30], ['bold', 'normal'], {outputType: 'font-weight'})}`,
			key: 'style.fontWeight',
			frame: 5,
		}),
	).toBe(
		interpolate(5, [0, 30], ['bold', 'normal'], {outputType: 'font-weight'}),
	);
	expect(
		getRowValue({
			style: `{fontWeight: interpolate(frame, [0, 30], ['bold', 700], {outputType: 'font-weight'})}`,
			key: 'style.fontWeight',
			frame: 5,
		}),
	).toBe(interpolate(5, [0, 30], ['bold', 700], {outputType: 'font-weight'}));
});

test('shows the rendered value of a spring with allowTail on its last keyframe and in its tail', () => {
	for (const frame of [30, 33]) {
		const rendered = interpolate(frame, [0, 30], [0, 100], {
			easing: Easing.spring({damping: 5, stiffness: 100, allowTail: true}),
			extrapolateRight: 'clamp',
		});
		expect(rendered).not.toBe(100);
		expect(
			getRowValue({
				style: `{fontSize: interpolate(frame, [0, 30], [0, 100], {easing: Easing.spring({damping: 5, stiffness: 100, allowTail: true}), extrapolateRight: 'clamp'})}`,
				key: 'style.fontSize',
				frame,
			}),
		).toBe(rendered);
	}
});
