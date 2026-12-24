import type {
	InsertableCompositionElement,
	InsertableCompositionElementPosition,
} from '@remotion/studio-shared';

type Dimensions = {
	readonly width: number;
	readonly height: number;
};

type ElementOfType<Type extends InsertableCompositionElement['type']> = Extract<
	InsertableCompositionElement,
	{type: Type}
>;

type LayerToAdd =
	| (Omit<
			ElementOfType<'asset'>,
			'dimensions' | 'durationInFrames' | 'position'
	  > & {
			readonly dimensions: Dimensions | null;
			readonly durationInSeconds: number | null;
	  })
	| (Omit<ElementOfType<'svg'>, 'position'> & {
			readonly dimensions: Dimensions | null;
	  })
	| (Omit<ElementOfType<'component'>, 'position'> & {
			readonly dimensions: Dimensions | null;
	  })
	| Omit<ElementOfType<'composition'>, 'position'>;

export type LayerAddition = {
	readonly element: ElementOfType<
		'asset' | 'svg' | 'component' | 'composition'
	>;
	readonly from: number | null;
};

const getDurationInFrames = ({
	durationInSeconds,
	fps,
}: {
	durationInSeconds: number | null;
	fps: number;
}): number | null => {
	if (
		durationInSeconds === null ||
		!Number.isFinite(durationInSeconds) ||
		durationInSeconds <= 0
	) {
		return null;
	}

	const durationInFrames = Math.round(durationInSeconds * fps * 100) / 100;
	return durationInFrames > 0 ? durationInFrames : null;
};

/**
 * The element that adds a layer to a composition, and the frame it starts at.
 * Both can be passed to `addElement()` of `@remotion/codemods`.
 */
export const getLayerAddition = ({
	element,
	compositionDimensions,
	fps,
	dropPosition,
	frame,
	preferCompositionStart,
}: {
	/** An element as `addElement()` expects it, with what is known about it. */
	readonly element: LayerToAdd;
	/** Size of the composition that gets the layer, or `null` if not known. */
	readonly compositionDimensions: Dimensions | null;
	readonly fps: number;
	/** Where the center of the layer should be, in pixels of the composition. */
	readonly dropPosition: {
		readonly centerX: number;
		readonly centerY: number;
	} | null;
	/** The frame at the pointer or the playhead. */
	readonly frame: number | null;
	/** Only start at `frame` if the layer would already be over by then. */
	readonly preferCompositionStart: boolean;
}): LayerAddition => {
	const getPosition = (
		dimensions: Dimensions | null,
	): InsertableCompositionElementPosition | null => {
		if (dropPosition === null) {
			return null;
		}

		return {
			x: dropPosition.centerX - (dimensions?.width ?? 0) / 2,
			y: dropPosition.centerY - (dimensions?.height ?? 0) / 2,
		};
	};

	const getMediaPosition = (dimensions: Dimensions | null) => {
		const fillsComposition =
			dimensions !== null &&
			compositionDimensions !== null &&
			dimensions.width === compositionDimensions.width &&
			dimensions.height === compositionDimensions.height;

		return fillsComposition ? null : getPosition(dimensions);
	};

	const getFrom = (durationInFrames: number | null) => {
		if (!preferCompositionStart) {
			return frame;
		}

		return frame !== null &&
			durationInFrames !== null &&
			frame >= durationInFrames
			? frame
			: null;
	};

	if (element.type === 'asset') {
		const {durationInSeconds, ...asset} = element;
		const durationInFrames =
			asset.assetType === 'image'
				? null
				: getDurationInFrames({durationInSeconds, fps});

		return {
			element: {
				...asset,
				durationInFrames,
				position:
					asset.assetType === 'audio'
						? null
						: getMediaPosition(asset.dimensions),
			},
			from: getFrom(durationInFrames),
		};
	}

	if (element.type === 'svg') {
		const {dimensions, ...svg} = element;
		return {
			element: {...svg, position: getMediaPosition(dimensions)},
			from: getFrom(null),
		};
	}

	if (element.type === 'component') {
		const {dimensions, ...component} = element;
		return {
			element: {...component, position: getPosition(dimensions)},
			from: getFrom(null),
		};
	}

	return {
		element: {...element, position: getPosition(element)},
		from: getFrom(element.durationInFrames),
	};
};
