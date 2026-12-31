import type {ImportDeclaration} from '@babel/types';
import {Interactive} from 'remotion';
import type {CodemodElement} from './codemod-element';
import {findJsxElementPathForDeletion} from './delete-jsx-nodes-internal';
import {getInteractiveTiming} from './get-interactive-component';
import {
	hasImportedInteractiveTiming,
	type CodemodEnvironment,
} from './insert-jsx-element';
import type {NodeReference} from './node-references';
import {getReadOnlySourceSnapshot} from './sequence-props-snapshot';
import {getImportedName} from './sequence-props/imports';

const timedComponents = new Map<string, string[]>([
	[
		'remotion',
		[
			'AbsoluteFill',
			'AnimatedImage',
			'CanvasImage',
			'HtmlInCanvas',
			'Img',
			'Sequence',
			'Series',
			'Solid',
			'Track',
			...Object.keys(Interactive)
				.filter((key) => /^[A-Z]/.test(key))
				.map((key) => `Interactive.${key}`),
		],
	],
	['@remotion/media', ['Audio', 'Video']],
	['@remotion/gif', ['Gif']],
	['@remotion/light-leaks', ['LightLeak']],
	['@remotion/lottie', ['Lottie']],
	['@remotion/mac-cursors', ['MacOSCursor']],
	[
		'@remotion/maptiler',
		[
			'MapHeatmap',
			'MapLayer',
			'MapMarker',
			'MapOverlay',
			'MapPoint',
			'MapPolygon',
			'MapPolyline',
			'MapRegion',
			'MapRoute',
			'MapSource',
			'MapViewport',
		],
	],
	['@remotion/motion-blur', ['HtmlInCanvasMotionBlur']],
	['@remotion/rive', ['RemotionRiveCanvas']],
	[
		'@remotion/rough-notation',
		[
			'Box',
			'Bracket',
			'Circle',
			'CrossedOff',
			'Highlight',
			'StrikeThrough',
			'Underline',
		],
	],
	[
		'@remotion/shapes',
		[
			'Arrow',
			'Callout',
			'Circle',
			'Ellipse',
			'Heart',
			'Pie',
			'Polygon',
			'Rect',
			'Spark',
			'Star',
			'Triangle',
		],
	],
	['@remotion/starburst', ['Starburst']],
	['@remotion/three', ['ThreeCanvas']],
	['@remotion/three/webgpu', ['ThreeWebGPUCanvas']],
	['@remotion/transitions', ['TransitionSeries']],
]);

export const supportsTrackTiming = ({
	element,
	environment,
	track,
	input,
}: {
	element: CodemodElement;
	environment: CodemodEnvironment;
	track: NodeReference;
	input: string;
}) => {
	if (element.props.loop || (element.props.playbackRate ?? 1) !== 1) {
		return false;
	}

	const [root, ...members] = element.component.split('.');
	let exportName = element.importName ?? root;
	let {importPath} = element;
	if (importPath === null) {
		const {ast} = getReadOnlySourceSnapshot(input);
		const path = findJsxElementPathForDeletion(ast, track.nodePath);
		const scope = path?.scope.lookup(root);
		if (scope?.path.node !== ast.program) return false;

		const binding = scope.getBindings()[root]?.[0]?.parent;
		const declaration = binding?.node;
		if (declaration?.type === 'VariableDeclarator') {
			return (
				members.length === 0 &&
				getInteractiveTiming({ast, declaration}) !== null
			);
		}

		const source = binding?.parent?.node as ImportDeclaration | undefined;
		if (source?.type !== 'ImportDeclaration' || source.importKind === 'type')
			return false;
		importPath = source.source.value;
		if (
			declaration.type === 'ImportSpecifier' &&
			declaration.importKind !== 'type'
		) {
			exportName = getImportedName(declaration);
		} else if (
			declaration.type === 'ImportNamespaceSpecifier' &&
			members.length > 0
		) {
			exportName = members.shift()!;
		} else if (declaration.type === 'ImportDefaultSpecifier') {
			exportName = 'default';
		} else {
			return false;
		}
	}

	if (importPath.startsWith('.')) {
		return (
			members.length === 0 &&
			hasImportedInteractiveTiming({
				environment,
				filePath: track.filePath,
				exportName,
				importPath,
			})
		);
	}

	const name = [exportName, ...members].join('.');
	return timedComponents.get(importPath)?.includes(name) ?? false;
};
