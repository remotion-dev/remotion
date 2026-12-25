import {expect, test} from 'bun:test';
import {addEffect} from '../add-effect';
import {createElement} from '../codemod-element';
import {canWrapNode, wrapNode} from '../wrap-node';
import {lineColumnToNodePath} from './node-path-test-utils';

const filePath = '/test.tsx';

const transitionSeriesInput = `import {TransitionSeries} from '@remotion/transitions';
import {ClosingScene} from './ClosingScene';
import {OpeningScene} from './OpeningScene';

export const MultiSceneVideo: React.FC = () => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={90}>
				<OpeningScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Sequence durationInFrames={90}>
				<ClosingScene />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
`;

test('adding an effect to a <TransitionSeries.Sequence> wraps its child in <HtmlInCanvas>', () => {
	const result = addEffect({
		project: {rootDir: '/', files: {[filePath]: transitionSeriesInput}},
		node: {filePath, nodePath: lineColumnToNodePath(transitionSeriesInput, 11)},
		importName: 'brightness',
		importPath: '@remotion/effects/brightness',
		props: {amount: 0.2},
		wrapInHtmlInCanvas: {
			measuredSize: {
				width: 1920,
				height: 1080,
				display: 'block',
				verticalAlign: null,
			},
			from: 90,
			durationInFrames: 90,
			trimBefore: 90,
		},
	});

	expect(result.changes[0].nextContents)
		.toBe(`import {brightness} from '@remotion/effects/brightness';
import {HtmlInCanvas} from 'remotion';
import {TransitionSeries} from '@remotion/transitions';
import {ClosingScene} from './ClosingScene';
import {OpeningScene} from './OpeningScene';

export const MultiSceneVideo: React.FC = () => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={90}>
				<OpeningScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Sequence durationInFrames={90}>
				<HtmlInCanvas
					width={1920}
					height={1080}
					style={{display: 'block'}}
					effects={[brightness({
						amount: 0.2
					})]}
				>
					<ClosingScene />
				</HtmlInCanvas>
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
`);
});

test('wrapping a <Series.Sequence> wraps its child and keeps the series structure', () => {
	const input = `import {Series, Solid} from 'remotion';

export const Comp = () => (
	<Series>
		<Series.Sequence durationInFrames={30}>
			<Solid width={100} height={100} />
		</Series.Sequence>
	</Series>
);
`;
	const nodePath = lineColumnToNodePath(input, 5);
	expect(canWrapNode({input, nodePath})).toEqual({
		canWrap: true,
		canvasWrapBlocker: null,
	});

	const result = wrapNode({
		project: {rootDir: '/', files: {[filePath]: input}},
		node: {filePath, nodePath},
		wrapper: createElement({component: 'AbsoluteFill', importPath: 'remotion'}),
	});
	expect(result.changes[0].nextContents)
		.toBe(`import {Series, Solid, AbsoluteFill} from 'remotion';

export const Comp = () => (
	<Series>
		<Series.Sequence durationInFrames={30}>
			<AbsoluteFill>
				<Solid width={100} height={100} />
			</AbsoluteFill>
		</Series.Sequence>
	</Series>
);
`);
});

test('direct children of a series that cannot be wrapped safely are rejected', () => {
	const input = `import {TransitionSeries, linearTiming} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';

export const Comp = () => (
	<TransitionSeries>
		<TransitionSeries.Sequence durationInFrames={30}>
			<A />
			<B />
		</TransitionSeries.Sequence>
		<TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: 10})} />
		<TransitionSeries.Sequence durationInFrames={30}>
			<C />
		</TransitionSeries.Sequence>
	</TransitionSeries>
);
`;
	for (const line of [6, 10]) {
		const nodePath = lineColumnToNodePath(input, line);
		expect(canWrapNode({input, nodePath})).toEqual({
			canWrap: false,
			canvasWrapBlocker: null,
		});
		expect(() =>
			wrapNode({
				project: {rootDir: '/', files: {[filePath]: input}},
				node: {filePath, nodePath},
				wrapper: createElement({
					component: 'AbsoluteFill',
					importPath: 'remotion',
				}),
			}),
		).toThrow(
			'can only be wrapped if it is a sequence with exactly one JSX child',
		);
	}
});

test('a sequence rendered from a list is wrapped from the inside', () => {
	const input = `import {Series} from 'remotion';

export const Comp = ({scenes}) => (
	<Series>
		{scenes.map((scene) => (
			<Series.Sequence key={scene.id} durationInFrames={30}>
				<Scene scene={scene} />
			</Series.Sequence>
		))}
	</Series>
);
`;
	const result = wrapNode({
		project: {rootDir: '/', files: {[filePath]: input}},
		node: {filePath, nodePath: lineColumnToNodePath(input, 6)},
		wrapper: createElement({component: 'AbsoluteFill', importPath: 'remotion'}),
	});
	expect(result.changes[0].nextContents)
		.toContain(`<Series.Sequence key={scene.id} durationInFrames={30}>
				<AbsoluteFill>
					<Scene scene={scene} />
				</AbsoluteFill>
			</Series.Sequence>`);
});

test('a child measured through its series sequence keeps its own position', () => {
	const input = `import {TransitionSeries} from '@remotion/transitions';

export const Comp = () => (
	<TransitionSeries>
		<TransitionSeries.Sequence durationInFrames={30}>
			<div style={{position: 'absolute', bottom: 80, right: 40}}>Hi</div>
		</TransitionSeries.Sequence>
	</TransitionSeries>
);
`;
	const result = wrapNode({
		project: {rootDir: '/', files: {[filePath]: input}},
		node: {filePath, nodePath: lineColumnToNodePath(input, 5)},
		measuredSize: {
			width: 1920,
			height: 1080,
			display: 'block',
			verticalAlign: null,
		},
		wrapper: createElement({
			component: 'HtmlInCanvas',
			importPath: 'remotion',
			props: {from: 0, durationInFrames: 30, trimBefore: 0},
		}),
	});
	expect(result.changes[0].nextContents)
		.toContain(`<TransitionSeries.Sequence durationInFrames={30}>
			<HtmlInCanvas width={1920} height={1080} style={{display: 'block'}}>
				<div style={{position: 'absolute', bottom: 80, right: 40}}>Hi</div>
			</HtmlInCanvas>
		</TransitionSeries.Sequence>`);
});
