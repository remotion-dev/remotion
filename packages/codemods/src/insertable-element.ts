import {StudioProtocolInternals} from '@remotion/studio-protocol';
import {
	isUrl,
	type InsertableCompositionElement,
	type InsertableCompositionElementPosition,
} from '@remotion/studio-shared';
import {
	createElement,
	staticFileValue,
	CodemodElement,
} from './codemod-element';
import type {CodemodValue} from './codemod-value';
import {formatTranslateValue} from './insert-jsx-element';

export type InsertableSequenceWrapper = {
	dimensions: {width: number; height: number} | null;
	durationInFrames: number | null;
	from: number | null;
	name: string | null;
	position: InsertableCompositionElementPosition | null;
};

const assetComponents = {
	image: {component: 'CanvasImage', importPath: 'remotion'},
	video: {component: 'Video', importPath: '@remotion/media'},
	audio: {component: 'Audio', importPath: '@remotion/media'},
	gif: {component: 'Gif', importPath: '@remotion/gif'},
	'animated-image': {component: 'AnimatedImage', importPath: 'remotion'},
} as const;

const getPositionStyle = (
	position: InsertableCompositionElementPosition | null,
): Record<string, CodemodValue> => ({
	position: 'absolute',
	...(position === null ? {} : {translate: formatTranslateValue(position)}),
});

// Studio Elements reference their assets with `staticFileRef()` markers.
const toCodemodValue = (value: unknown): CodemodValue => {
	if (StudioProtocolInternals.isStaticFileRef(value)) {
		return staticFileValue(value.__remotion_element_asset);
	}

	if (Array.isArray(value)) {
		return value.map(toCodemodValue);
	}

	if (typeof value === 'object' && value !== null) {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [key, toCodemodValue(item)]),
		);
	}

	return value as CodemodValue;
};

export const createMarkerElement = ({
	from,
	durationInFrames,
	name,
	children,
	color,
}: {
	from: number;
	durationInFrames: number;
	name: string | null;
	children: string | null;
	color: string | null;
}) => {
	if (typeof from !== 'number' || !Number.isFinite(from)) {
		throw new Error('from must be a finite number');
	}

	if (!Number.isInteger(durationInFrames) || durationInFrames < 1) {
		throw new Error('durationInFrames must be a positive integer');
	}

	if (name !== null && typeof name !== 'string') {
		throw new Error('name must be a string or null');
	}

	if (children !== null && typeof children !== 'string') {
		throw new Error('children must be a string or null');
	}

	if (color !== null && (typeof color !== 'string' || color.trim() === '')) {
		throw new Error('color must be a non-empty string or null');
	}

	return createElement({
		component: 'Marker',
		supportsTiming: false,
		importPath: 'remotion',
		children: children ? [children] : [],
		props: {
			from,
			...(durationInFrames === 1 ? {} : {durationInFrames}),
			...(name === null ? {} : {name}),
			...(color === null ? {} : {color}),
		},
	});
};

/**
 * Translates a Studio insertion request for text, a solid, asset, component or
 * marker into an element for `addElement()`. SVG markup and compositions keep using
 * the dedicated insertion pipeline.
 */
export const createElementFromInsertable = ({
	element,
	from,
	wrapInSequence,
	trackTiming,
}: {
	element: InsertableCompositionElement | CodemodElement;
	from: number | null;
	wrapInSequence: InsertableSequenceWrapper | null;
	trackTiming: {from: number; durationInFrames: number} | null;
}): CodemodElement => {
	if (
		!(element instanceof CodemodElement) &&
		(element.type === 'svg' || element.type === 'composition')
	) {
		throw new Error(`Cannot describe a ${element.type} as an element`);
	}

	if (from !== null && (!Number.isInteger(from) || from < 0)) {
		throw new Error('from must be a non-negative integer');
	}

	const position = element instanceof CodemodElement ? null : element.position;
	if (
		position !== null &&
		(!Number.isFinite(position.x) || !Number.isFinite(position.y))
	) {
		throw new Error('Position must be finite');
	}

	const needsTimingWrapper =
		'supportsTiming' in element &&
		!element.supportsTiming &&
		(from !== null || trackTiming !== null);
	const positioned = wrapInSequence === null && !needsTimingWrapper;
	const timing: Record<string, number> = from === null ? {} : {from};

	let inner: CodemodElement;
	if (element instanceof CodemodElement) {
		inner =
			from !== null && element.supportsTiming
				? element.withProp('from', from)
				: element;
	} else if (element.type === 'track') {
		inner = createElement({
			component: 'Track',
			supportsTiming: true,
			importPath: 'remotion',
			props: timing,
		});
	} else if (element.type === 'marker') {
		inner = createMarkerElement({
			from: from ?? 0,
			durationInFrames: element.durationInFrames ?? 1,
			name: element.name,
			children: element.children,
			color: element.color,
		});
	} else if (element.type === 'solid') {
		inner = createElement({
			component: 'Solid',
			supportsTiming: true,
			importPath: 'remotion',
			props: {
				width: element.width,
				height: element.height,
				color: 'gray',
				...(trackTiming === null ? {} : {name: 'Solid'}),
				...timing,
				...(positioned ? {style: getPositionStyle(element.position)} : {}),
			},
		});
	} else if (element.type === 'text') {
		if (typeof element.text !== 'string' || element.text.trim() === '') {
			throw new Error('Text must be a non-empty string');
		}

		if (!Number.isFinite(element.fontSize) || element.fontSize < 1) {
			throw new Error('fontSize must be a positive number');
		}

		if (typeof element.color !== 'string' || element.color.trim() === '') {
			throw new Error('Text color must be a non-empty string');
		}

		inner = createElement({
			component: 'Interactive.Div',
			supportsTiming: true,
			importPath: 'remotion',
			importName: 'Interactive',
			props: {
				name: 'Text',
				...timing,
				style: {
					...(positioned ? getPositionStyle(element.position) : {}),
					fontFamily: 'sans-serif',
					fontSize: element.fontSize,
					color: element.color,
				},
			},
			children: [element.text],
		});
	} else if (element.type === 'asset') {
		if (element.srcType === 'remote' && !isUrl(element.src)) {
			throw new Error('Remote asset source must be a URL');
		}

		const dimensions =
			element.assetType === 'image' && from !== null
				? null
				: element.dimensions;
		inner = createElement({
			...assetComponents[element.assetType],
			supportsTiming: true,
			props: {
				src:
					element.srcType === 'remote'
						? element.src
						: staticFileValue(element.src),
				...(trackTiming === null
					? {}
					: {name: element.src.split('/').pop() ?? element.src}),
				...(element.assetType !== 'image' && element.durationInFrames !== null
					? {durationInFrames: element.durationInFrames}
					: {}),
				...timing,
				...(positioned && element.assetType !== 'audio'
					? {
							style: {
								...getPositionStyle(element.position),
								...(dimensions === null
									? {}
									: {width: dimensions.width, height: dimensions.height}),
							},
						}
					: {}),
			},
		});
	} else {
		const props: Record<string, CodemodValue> = Object.fromEntries(
			element.props.map((prop) => [prop.name, toCodemodValue(prop.value)]),
		);
		if (from !== null && element.supportsTiming) {
			props.from = from;
		}

		const {style, ...propsWithoutStyle} = props;
		if (positioned && style !== undefined) {
			if (typeof style !== 'object' || style === null || Array.isArray(style)) {
				throw new Error('Component style must be an object to add a position');
			}
		}

		inner = createElement({
			component: element.componentName,
			supportsTiming: element.supportsTiming,
			importName: element.importName,
			importPath: element.importPath,
			props: positioned
				? {
						...propsWithoutStyle,
						style: {
							...Object.fromEntries(
								Object.entries(
									(style as Record<string, CodemodValue> | undefined) ?? {},
								).filter(
									([key]) =>
										key !== 'position' &&
										(element.position === null || key !== 'translate'),
								),
							),
							...getPositionStyle(element.position),
						},
					}
				: props,
		});
	}

	if (
		trackTiming &&
		inner.supportsTiming &&
		!inner.props.loop &&
		(inner.props.playbackRate ?? 1) === 1
	) {
		return inner.withProps(trackTiming);
	}

	let sequence = wrapInSequence;
	if (sequence === null && (trackTiming || needsTimingWrapper)) {
		sequence = {
			dimensions: null,
			durationInFrames: trackTiming?.durationInFrames ?? null,
			from: trackTiming?.from ?? from,
			name:
				trackTiming && element instanceof CodemodElement
					? element.component
					: null,
			position: needsTimingWrapper ? position : null,
		};
	}

	if (sequence === null) {
		return inner;
	}

	return createElement({
		component: 'Sequence',
		supportsTiming: true,
		importPath: 'remotion',
		props: {
			...(sequence.from === null ? {} : {from: sequence.from}),
			...(sequence.name === null ? {} : {name: sequence.name}),
			...(sequence.dimensions === null
				? {}
				: {
						width: sequence.dimensions.width,
						height: sequence.dimensions.height,
					}),
			...(sequence.durationInFrames === null
				? {}
				: {durationInFrames: sequence.durationInFrames}),
			style: getPositionStyle(sequence.position),
		},
		children: [inner],
	});
};
