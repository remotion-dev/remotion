import {expect, test} from 'bun:test';
import * as recast from 'recast';
import {getNodePathForRecastPath} from '../sequence-props';
import {parseAst} from '../sequence-props/parse-ast';
import {splitJsxSequence, splitJsxSequences} from '../split-jsx-sequence';
import {
	lineColumnToNodePath,
	lineContainingToNodePath,
} from './node-path-test-utils';

test('splits fractional timing without persisting arithmetic noise', () => {
	const input =
		'export const Comp = () => <Sequence from={0.1} durationInFrames={1.2} trimBefore={0.2} />;';
	const ast = parseAst(input);
	let nodePath = null;
	recast.types.visit(ast, {
		visitJSXOpeningElement(path) {
			nodePath = getNodePathForRecastPath(path, ast);
			return false;
		},
	});
	if (!nodePath) throw new Error('Could not find Sequence');
	const {output} = splitJsxSequence({
		input,
		nodePath,
		sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
		splitFrame: 1,
		videoConfigValues: null,
	});
	expect(output).toContain('durationInFrames={0.9}');
	expect(output).toContain('durationInFrames={0.3}');
	expect(output).toContain('trimBefore={1.1}');
});

test('splits multiple sibling sequences from the same source snapshot', () => {
	const input = `export const Comp = () => (
	<>
		<Sequence name="video" from={0} durationInFrames={50} />
		<Audio name="audio" from={10} durationInFrames={50} trimBefore={5} />
	</>
);`;
	const ast = parseAst(input);
	const nodePaths: Parameters<
		typeof splitJsxSequences
	>[0]['splits'][number]['nodePath'][] = [];
	recast.types.visit(ast, {
		visitJSXOpeningElement(path) {
			if (
				path.node.name.type === 'JSXIdentifier' &&
				(path.node.name.name === 'Sequence' || path.node.name.name === 'Audio')
			) {
				nodePaths.push(getNodePathForRecastPath(path, ast));
			}

			return this.traverse(path);
		},
	});
	const {output, nodePathRemappings} = splitJsxSequences({
		input,
		splits: nodePaths.map((nodePath) => ({
			nodePath,
			sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
			splitFrame: 30,
			videoConfigValues: null,
		})),
	});

	expect(output).toContain(
		'<Sequence name="video" from={0} durationInFrames={30} />',
	);
	expect(output).toContain(
		'<Sequence name="video" from={30} durationInFrames={20} trimBefore={30} />',
	);
	expect(output).toContain(
		'<Audio name="audio" from={10} durationInFrames={20} trimBefore={5} />',
	);
	expect(output).toContain(
		'<Audio name="audio" from={30} durationInFrames={30} trimBefore={25} />',
	);
	expect(
		nodePathRemappings.filter((remapping) => remapping.oldNodePath === null),
	).toHaveLength(4);
});

test('splitting a sped-up sequence preserves its child clock across a fractional parent frame', () => {
	const input =
		'export const Comp = () => <Sequence from={10} durationInFrames={50} trimBefore={5} playbackRate={2} />;';
	const ast = parseAst(input);
	let nodePath = null;
	recast.types.visit(ast, {
		visitJSXOpeningElement(path) {
			nodePath = getNodePathForRecastPath(path, ast);
			return false;
		},
	});
	if (!nodePath) throw new Error('Could not find Sequence');
	const {output} = splitJsxSequence({
		input,
		nodePath,
		sequenceKeys: ['from', 'durationInFrames', 'trimBefore', 'playbackRate'],
		splitFrame: 22.5,
		videoConfigValues: null,
	});
	expect(output.replace(/\s+/g, ' ')).toContain(
		'from={10} durationInFrames={25} trimBefore={5} playbackRate={2}',
	);
	expect(output.replace(/\s+/g, ' ')).toContain(
		'from={22.5} durationInFrames={25} trimBefore={30} playbackRate={2}',
	);
});

const wrap = (
	sequence: string,
) => `import {AbsoluteFill, Img, Interactive, Sequence, Series, Solid} from 'remotion';
import {Gif} from '@remotion/gif';

export const Comp = () => {
	return (
		<>
			${sequence}
		</>
	);
};
`;

const sequenceLine = 7;
const sequenceTimingKeys = ['from', 'durationInFrames', 'trimBefore'];

const split = (
	sequence: string,
	splitFrame: number,
	sequenceKeys = sequenceTimingKeys,
) => {
	const input = wrap(sequence);
	const {output} = splitJsxSequence({
		input,
		nodePath: lineColumnToNodePath(input, sequenceLine),
		sequenceKeys,
		splitFrame,
		videoConfigValues: null,
	});

	return output;
};

test('splitJsxSequence splits a sequence with no duration', () => {
	const output = split('<Sequence from={0} />', 30);

	expect(output).toContain('<Sequence from={0} durationInFrames={30} />');
	expect(output).toContain('<Sequence from={30} trimBefore={30} />');
});

test('splitJsxSequence remaps wrapped clips and preserves following JSX siblings', () => {
	const input = wrap(
		'<Sequence name="split" from={0} durationInFrames={50} />\n\t\t\t<Sequence name="following" />',
	);
	const {output, nodePathRemappings} = splitJsxSequence({
		input,
		nodePath: lineContainingToNodePath(input, 'name="split"'),
		sequenceKeys: sequenceTimingKeys,
		splitFrame: 30,
		videoConfigValues: null,
	});

	expect(lineContainingToNodePath(output, 'name="following"')).toEqual(
		lineContainingToNodePath(input, 'name="following"'),
	);
	expect(nodePathRemappings).toEqual([
		{
			oldNodePath: lineContainingToNodePath(input, 'name="split"'),
			newNodePath: lineContainingToNodePath(output, '<Sequence name="split"'),
			oldJsxName: 'Sequence',
			newJsxName: 'Sequence',
		},
		{
			oldNodePath: null,
			newNodePath: lineContainingToNodePath(output, '<Track'),
			oldJsxName: null,
			newJsxName: 'Track',
		},
		{
			oldNodePath: null,
			newNodePath: lineContainingToNodePath(output, 'from={30}'),
			oldJsxName: null,
			newJsxName: 'Sequence',
		},
	]);
});

test('splitJsxSequence omits right Infinity duration', () => {
	const output = split('<Sequence from={0} durationInFrames={Infinity} />', 30);

	expect(output).toContain('<Sequence from={0} durationInFrames={30} />');
	expect(output).toContain('<Sequence from={30} trimBefore={30} />');
	expect(output).not.toContain('durationInFrames={Infinity}');
});

test('splitJsxSequence keeps missing left from omitted', () => {
	const output = split('<Sequence durationInFrames={50} />', 30);

	expect(output).toContain('<Sequence durationInFrames={30} />');
	expect(output).toContain(
		'<Sequence from={30} durationInFrames={20} trimBefore={30} />',
	);
});

test('splitJsxSequence splits finite duration and trimBefore', () => {
	const input = `import {Sequence, Track as TimelineTrack} from 'remotion';
export const Comp = () => <TimelineTrack name="Existing"><Sequence from={10} durationInFrames={50} trimBefore={5} /></TimelineTrack>;`;
	const {output} = splitJsxSequence({
		input,
		nodePath: lineContainingToNodePath(input, '<Sequence'),
		sequenceKeys: sequenceTimingKeys,
		splitFrame: 30,
		videoConfigValues: null,
	});
	expect(output.match(/<TimelineTrack /g)).toHaveLength(1);
	expect(output).not.toContain('<Track');

	expect(output).toContain(
		'<Sequence from={10} durationInFrames={20} trimBefore={5} />',
	);
	expect(output).toContain(
		'<Sequence from={30} durationInFrames={30} trimBefore={25} />',
	);
});

test('splitJsxSequence preserves surrounding formatting without calling Prettier', () => {
	const input = `const deliberatelyUnformatted = {value : true}

export const Comp = () => {
  return (
    <>
      <Sequence
        name="clip"
        from={0}
        durationInFrames={50}
      >
        <div>Child</div>
      </Sequence>
      <Keep prop = {1}/>
    </>
  )
}
`;
	const {output} = splitJsxSequence({
		input,
		nodePath: lineContainingToNodePath(input, '<Sequence'),
		sequenceKeys: sequenceTimingKeys,
		splitFrame: 30,
		videoConfigValues: null,
	});

	expect(output).toContain('const deliberatelyUnformatted = {value : true}\n');
	expect(output).toContain(
		'<Sequence name="clip" from={0} durationInFrames={30}>\n',
	);
	expect(output).toContain(
		'<Sequence name="clip" from={30} durationInFrames={20} trimBefore={30}>\n',
	);
	expect(output).toContain('      <Keep prop = {1}/>');
	expect(output).toEndWith('  )\n}\n');
});

test('splitJsxSequence formats a split component root as a named track', () => {
	const input = `export const Comp = () => <Sequence from={0} durationInFrames={50}><span>Hi</span></Sequence>;

const keep = { value : true }
`;
	const {output} = splitJsxSequence({
		input,
		nodePath: lineContainingToNodePath(input, '<Sequence'),
		sequenceKeys: sequenceTimingKeys,
		splitFrame: 30,
		videoConfigValues: null,
	});

	expect(output).toBe(`import { Track } from "remotion"
export const Comp = () => <Track name="Sequence">
  <Sequence from={0} durationInFrames={30}><span>Hi</span></Sequence>
  <Sequence from={30} durationInFrames={20} trimBefore={30}><span>Hi</span></Sequence>
</Track>;

const keep = { value : true }
`);
});

test('splitJsxSequence splits a video with a negative from', () => {
	const output = split(
		'<Video src="video.mov" from={-2644} trimBefore={272} />',
		100,
	);

	expect(output).toContain('<Track name="video.mov">');
	expect(output).toContain('from={-2644}');
	expect(output).toContain('durationInFrames={2744}');
	expect(output).toContain('trimBefore={272}');
	expect(output).toContain(
		'<Video src="video.mov" from={100} trimBefore={3016} />',
	);
});

test('splitJsxSequence splits from-only sequence', () => {
	const output = split('<Sequence from={10} />', 30);

	expect(output).toContain('<Sequence from={10} durationInFrames={20} />');
	expect(output).toContain('<Sequence from={30} trimBefore={20} />');
});

test('splitJsxSequence splits sequence-backed components', () => {
	expect(
		split('<AbsoluteFill from={0} durationInFrames={50} />', 30),
	).toContain(
		'<AbsoluteFill from={30} durationInFrames={20} trimBefore={30} />',
	);
	expect(
		split('<Img src="image.png" from={0} durationInFrames={50} />', 30),
	).toContain(
		'<Img src="image.png" from={30} durationInFrames={20} trimBefore={30} />',
	);
	expect(
		split('<Gif src="anim.gif" from={0} durationInFrames={50} />', 30),
	).toContain(
		'<Gif src="anim.gif" from={30} durationInFrames={20} trimBefore={30} />',
	);
	const solidOutput = split(
		'<Solid width={100} height={100} from={0} durationInFrames={50} />',
		30,
	);
	expect(solidOutput).toContain(
		'<Solid width={100} height={100} from={0} durationInFrames={30} />',
	);
	expect(solidOutput).toContain('from={30}');
	expect(solidOutput).toContain('durationInFrames={20}');
	expect(solidOutput).toContain('trimBefore={30}');
	expect(
		split('<Interactive.Div from={0} durationInFrames={50} />', 30),
	).toContain(
		'<Interactive.Div from={30} durationInFrames={20} trimBefore={30} />',
	);
});

test('splitJsxSequence allows fractional splits and rejects invalid positions', () => {
	const output = split('<Sequence from={10} durationInFrames={20} />', 10.5);
	expect(output).toContain('<Sequence from={10} durationInFrames={0.5} />');
	expect(output).toContain(
		'<Sequence from={10.5} durationInFrames={19.5} trimBefore={0.5} />',
	);

	expect(() =>
		split('<Sequence from={10} durationInFrames={20} />', 10),
	).toThrow(/sequence start/);
	expect(() =>
		split('<Sequence from={10} durationInFrames={20} />', 30),
	).toThrow(/sequence end/);
	expect(() =>
		split('<Sequence from={10} durationInFrames={20} />', 8),
	).toThrow(/sequence start/);
	expect(() =>
		split('<Sequence from={start} durationInFrames={20} />', 15),
	).toThrow(/dynamic from/);
});

test('splitJsxSequence rejects Series.Sequence', () => {
	expect(() =>
		split('<Series.Sequence durationInFrames={50} />', 30, [
			'durationInFrames',
			'trimBefore',
		]),
	).toThrow('<Series.Sequence> cannot be split');
});

test('splitJsxSequence rejects regular DOM elements', () => {
	expect(() => split('<div from={0} durationInFrames={50} />', 30, [])).toThrow(
		'<div> cannot be split',
	);
});

test('splitJsxSequence rejects floating-point noise at sequence boundaries and normalizes right from', () => {
	expect(() =>
		split('<Sequence from={10} durationInFrames={2} />', 11.999999999999998, [
			'from',
			'durationInFrames',
			'trimBefore',
			'playbackRate',
		]),
	).toThrow(/sequence end/);
	expect(() =>
		split(
			'<Sequence from={0} durationInFrames={7} playbackRate={1.5} />',
			4.666666666666666,
			['from', 'durationInFrames', 'trimBefore', 'playbackRate'],
		),
	).toThrow(/sequence end/);
	expect(() =>
		split(
			'<Sequence from={0} durationInFrames={5} playbackRate={1.5} />',
			3.333333333333333,
			['from', 'durationInFrames', 'trimBefore', 'playbackRate'],
		),
	).toThrow(/sequence end/);
	expect(() =>
		split('<Sequence from={13} durationInFrames={5} />', 13.000000000000002, [
			'from',
			'durationInFrames',
			'trimBefore',
			'playbackRate',
		]),
	).toThrow(/sequence start/);

	const output = split(
		'<Sequence from={1} durationInFrames={10} />',
		10.875000000000002,
		['from', 'durationInFrames', 'trimBefore', 'playbackRate'],
	);
	expect(output).toContain('<Sequence from={1} durationInFrames={9.875} />');
	expect(output).toContain(
		'<Sequence from={10.875} durationInFrames={0.125} trimBefore={9.875} />',
	);
});
