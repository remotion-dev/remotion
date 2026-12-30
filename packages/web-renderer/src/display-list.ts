import {snapshotTransformStyle} from './drawing/calculate-transforms';
import {parseBackdropFilter, type BackdropFilter} from './drawing/filter-list';
import {isColorTransparent} from './drawing/get-background-fill';
import {
	createsBackdropRoot,
	createsStackingContext,
	getStackLevel,
} from './drawing/isolation';
import {isWebKit} from './drawing/opacity';
import {
	canApplyOverflowClip,
	establishesFixedContainingBlock,
	getBoxContainment,
	needsOverflowClip,
} from './drawing/overflow-clip';
import {snapshotEffectStyle} from './drawing/paint-effects';
import {recordSvgVisibility} from './drawing/svg-visibility';
import {needsTextLayout} from './drawing/text/plan-text';
import {withScaffoldVisible} from './drawing/with-scaffold-visible';
import type {VisibilitySnapshot} from './internal-state';

type Box = HTMLElement | SVGElement;

export type OverflowClip = {
	element: Box;
	parent: OverflowClip | null;
	split: Set<Node>;
	escapes: boolean;
};

// Readers of the same backdrop share an index. Every subtree owns a
// contiguous range, even across intermediate transforms and paint targets.
export type BackdropReaders = {nodes: Box[]; start: number; end: number};

// Only a group with a consumer needs a separate surface. Transform and
// stacking boundaries can still have different backdrop and blend parents.
export type PaintEffects = ReturnType<typeof snapshotEffectStyle> & {
	filteredChildren: boolean;
	clippedOverflow: boolean;
	blendGroup: boolean;
	readers: BackdropReaders | null;
	backdropRoot: boolean;
	backdropFilter: BackdropFilter | null;
};

// Layout order is independent of paint order. Bounds and filter inputs
// include descendants in their original containing boxes.
export type LayoutBox = {
	node: Box;
	layoutChildren: LayoutBox[];
	overflow: OverflowClip | null;
};

// Transform ancestry follows CSS boxes, independent of z-index promotion.
// Matrices and the perspective chain survive a replay on a different grid.
export type TransformNode = ReturnType<typeof snapshotTransformStyle> & {
	node: Box;
	parent: TransformNode | null;
	context3d: Box | null;
};

export type PaintBox = LayoutBox & {
	textLayout: boolean;
	hasBitmap: boolean;
	paintsChildren: boolean;
	clip: OverflowClip | null;
	effects: PaintEffects;
	transform: TransformNode;
	skipContents: boolean;
	children: PaintItem[];
	textStart: number;
	textEnd: number;
};

// A flat panel can isolate its foreground while painting its backdrop.
// With preserve-3d, keep its readers together before sorting child planes.
export const requiresIsolation = ({effects, transform}: PaintBox) =>
	(effects.opacity > 0 && effects.opacity < 1) ||
	effects.blendGroup ||
	(effects.backdropRoot &&
		effects.readers !== null &&
		(!effects.backdropFilter || transform.preserves3d));

// Start a fresh depth sort inside an isolated group. The parent sees
// only the flattened result.
export const sortsChildrenIn3d = (box: PaintBox, target: Element) =>
	box.transform.preserves3d &&
	// Anonymous runs share the containing box's plane. Only a child box
	// can require its own position in the depth sort.
	box.children.some((child) => 'children' in child) &&
	(box.node === target || !requiresIsolation(box));

type PaintText = {node: Text; clip: OverflowClip | null; paints: boolean};
export type PaintItem = PaintBox | PaintText;

type Layer = {
	item: PaintBox;
	level: number;
	order: number;
	run: number;
};

type StackingContext = {
	blendRoot: PaintBox;
	layers: Layer[];
	run: number;
	flex: boolean;
};

type Properties = {
	text: 'foreground' | 'mask' | 'hidden';
	parent: PaintBox;
	context: StackingContext;
	readers: Box[];
	clip: OverflowClip | null;
	absoluteClip: OverflowClip | null;
	fixedClip: OverflowClip | null;
};

// Record paint order while the authored styles are intact. Layer capture
// temporarily removes effects from the DOM and must never reorder the scene.
export const recordDisplayList = (
	root: Box,
	visibility: VisibilitySnapshot,
) => {
	const boxes = new WeakMap<Element, PaintBox>();
	const text: PaintText[] = [];
	const webKit = isWebKit(navigator.userAgent);
	const chromium = /Chrome\/|Chromium\//.test(navigator.userAgent);
	const scaffold = root.hasAttribute('data-remotion-scaffold');

	const record = (
		node: Box,
		style: CSSStyleDeclaration,
		parent: Properties | null,
		order: number,
	): PaintBox => {
		// A child plane owns the depth order of its flattened descendants.
		// Only a CSS stacking context also isolates their blending.
		const isolatesBlending = !parent || createsStackingContext(node, style);
		const stacking = isolatesBlending || parent.parent.transform.preserves3d;
		const positioned = style.position !== 'static';
		const flex =
			style.display.includes('flex') || style.display.includes('grid');
		let clip = parent?.clip ?? null;
		if (
			parent &&
			clip &&
			(style.position === 'fixed' || style.position === 'absolute')
		) {
			// Read the containing block before removing transforms. An animation
			// can establish one even while its resolved transform is none.
			// SVG lacks offsetParent and a change of zoom can also end the lookup.
			const offset = node instanceof HTMLElement ? node.offsetParent : null;
			if (
				node instanceof HTMLElement &&
				(!offset || offset.currentCSSZoom === node.currentCSSZoom)
			) {
				const block = offset && boxes.get(offset);
				clip = block?.overflow ?? block?.clip ?? null;
			} else {
				clip =
					style.position === 'fixed' ? parent.fixedClip : parent.absoluteClip;
			}
		}

		// A containing block can lie outside a clip. In that case clip the
		// intervening boxes individually, leaving the escaping branch free.
		if (parent && clip !== parent.clip) {
			for (
				let skipped = parent.clip;
				skipped && skipped !== clip;
				skipped = skipped.parent
			) {
				skipped.escapes = true;
				for (
					let ancestor = node.parentElement;
					ancestor && ancestor !== skipped.element;
					ancestor = ancestor.parentElement
				) {
					if (skipped.split.has(ancestor)) break;
					skipped.split.add(ancestor);
				}
			}
		}

		const source = snapshotEffectStyle(style);
		const parentTransform = parent?.parent.transform ?? null;
		const transform = snapshotTransformStyle(
			style,
			node,
			style.transitionDuration !== '0s' || style.transitionDelay !== '0s',
		);
		const effects: PaintEffects = {
			...source,
			filteredChildren: false,
			clippedOverflow: needsOverflowClip(node, style),
			blendGroup: false,
			readers: null,
			// A flat child of a 3D context paints its contents onto its own
			// plane. Descendants sample that plane before the depth sort.
			backdropRoot:
				!parent ||
				(parentTransform?.preserves3d && !transform.preserves3d) ||
				createsBackdropRoot(style, source.maskImage !== null),
			backdropFilter: source.hasBackdrop
				? parseBackdropFilter({
						value: style.backdropFilter,
						foreground: source.filter,
						zoom: node.currentCSSZoom ?? 1,
						blurOnly: !chromium,
					})
				: null,
		};
		const box: PaintBox = {
			node,
			layoutChildren: [],
			textLayout: false,
			paintsChildren: false,
			hasBitmap:
				style.visibility === 'visible' &&
				(node instanceof HTMLImageElement ||
					node instanceof HTMLCanvasElement ||
					node instanceof HTMLVideoElement),
			clip,
			overflow: null,
			effects,
			transform: {
				...transform,
				node,
				parent: parentTransform,
				context3d: parentTransform?.preserves3d
					? (parentTransform.context3d ?? parentTransform.node)
					: null,
			},
			skipContents:
				style.contentVisibility === 'hidden' &&
				getBoxContainment(node, style) === 'paint',
			children: [],
			textStart: text.length,
			textEnd: text.length,
		};
		boxes.set(node, box);
		if (parent) {
			// Blend isolation is established even if the source fades to zero.
			// The transparent box itself no longer reads a backdrop.
			if (effects.blendMode !== null)
				parent.context.blendRoot.effects.blendGroup = true;
			if (
				effects.backdropFilter &&
				effects.opacity > 0 &&
				style.visibility === 'visible'
			)
				parent.readers.push(node);

			// A positioned auto box owns its in-flow paint, but its positioned
			// descendants still belong to the enclosing stacking context.
			if (stacking || positioned) {
				parent.context.layers.push({
					item: box,
					order,
					run: parent.context.run,
					level: getStackLevel(node, style),
				});
			} else {
				parent.parent.children.push(box);
			}
		}

		if (node instanceof SVGSVGElement) {
			if (scaffold) recordSvgVisibility(node, style, visibility);
			return box;
		}

		if (
			box.skipContents ||
			node instanceof HTMLCanvasElement ||
			!node.firstChild
		)
			return box;

		box.overflow =
			(style.overflow === 'hidden' || effects.clippedOverflow) &&
			canApplyOverflowClip(
				node,
				style,
				style.overflow === 'hidden' ? 'hidden' : 'clip',
			)
				? {element: node, parent: clip, split: new Set<Node>(), escapes: false}
				: null;
		const childClip = box.overflow ?? clip;
		const readers = effects.backdropRoot || !parent ? [] : parent.readers;
		const start = readers.length;
		const fixed =
			!parent ||
			(isolatesBlending && establishesFixedContainingBlock(node, style));
		const context: StackingContext = stacking
			? {
					blendRoot: isolatesBlending ? box : parent.context.blendRoot,
					layers: [],
					run: 0,
					flex,
				}
			: parent.context;
		// An outer text mask uses its descendants' glyphs even if their
		// foreground is transparent. Keep that decision across nested boxes.
		const properties: Properties = {
			text:
				parent && parent.text !== 'foreground'
					? parent.text
					: effects.opacity === 0
						? 'hidden'
						: box.transform.backgroundClip.includes('text')
							? 'mask'
							: 'foreground',
			parent: box,
			context,
			clip: childClip,
			absoluteClip: fixed || positioned ? childClip : parent.absoluteClip,
			fixedClip: fixed ? childClip : parent.fixedClip,
			readers,
		};

		const children: {
			layout: LayoutBox;
			node: Box | Text;
			style: CSSStyleDeclaration;
			order: number;
		}[] = [];
		const collect = (layout: LayoutBox, inherited: CSSStyleDeclaration) => {
			for (const child of layout.node.childNodes) {
				if (child instanceof Text) {
					children.push({layout, node: child, style: inherited, order: 0});
					continue;
				}

				if (!(child instanceof HTMLElement || child instanceof SVGElement))
					continue;
				const childStyle = getComputedStyle(child);
				if (childStyle.display === 'none') continue;
				if (scaffold) visibility.set(child, childStyle.visibility);
				// Boxless ancestors affect inheritance, but never start a paint group.
				if (childStyle.display === 'contents') {
					const contents = {node: child, layoutChildren: [], overflow: null};
					layout.layoutChildren.push(contents);
					collect(contents, childStyle);
					continue;
				}

				const inFlow =
					childStyle.position !== 'absolute' && childStyle.position !== 'fixed';
				children.push({
					layout,
					node: child,
					style: childStyle,
					order: flex && inFlow ? Number(childStyle.order) : 0,
				});
			}
		};

		collect(box, style);
		// The stable sort for equal stack levels uses order-modified tree
		// order. Chromium restarts item ordering at nested flex/grid containers.
		const separate =
			chromium && flex && context.flex && !positioned && !stacking;
		if (separate) context.run++;
		if (flex && !stacking && !webKit)
			children.sort((a, b) => a.order - b.order);
		// WebKit orders the in-flow boxes but keeps equal positioned layers
		// in DOM order, even when a flex item wraps one of those layers.
		const flowOrder =
			flex && (stacking || webKit) ? new Map<PaintItem, number>() : null;
		for (const child of children) {
			if (child.node instanceof Text) {
				const fill = child.style;
				const paints =
					fill.visibility === 'visible' &&
					properties.text !== 'hidden' &&
					(properties.text === 'mask' ||
						!isColorTransparent(fill.webkitTextFillColor || fill.color) ||
						fill.textShadow !== 'none' ||
						fill.webkitTextStrokeWidth !== '0px' ||
						fill.textDecorationLine !== 'none') &&
					(Boolean(child.node.data.trim()) ||
						fill.textDecorationLine !== 'none');
				const item = {node: child.node, clip: childClip, paints};
				box.paintsChildren ||= paints;
				text.push(item);
				box.children.push(item);
			} else {
				const item = record(
					child.node,
					child.style,
					properties,
					stacking ? child.order : order,
				);
				child.layout.layoutChildren.push(item);
				box.paintsChildren ||=
					item.effects.opacity > 0 &&
					(item.paintsChildren ||
						child.style.visibility === 'visible' ||
						item.effects.filter !== null ||
						child.node instanceof SVGSVGElement);
				box.hasBitmap ||= item.effects.opacity > 0 && item.hasBitmap;
				effects.filteredChildren ||= Boolean(
					item.effects.filter ||
					item.effects.backdropFilter ||
					item.effects.filteredChildren,
				);
				effects.clippedOverflow ||= item.effects.clippedOverflow;
				flowOrder?.set(item, child.order);
			}
		}

		if (separate) context.run++;
		if (readers.length !== start)
			effects.readers = {nodes: readers, start, end: readers.length};
		box.textEnd = text.length;
		if (node instanceof HTMLElement && box.textEnd > box.textStart)
			box.textLayout = needsTextLayout(node, style);
		if (flowOrder)
			box.children.sort(
				(a, b) => (flowOrder.get(a) ?? 0) - (flowOrder.get(b) ?? 0),
			);
		if (stacking && context.layers.length) {
			const layers = context.layers.sort(
				(a, b) =>
					a.level - b.level ||
					a.run - b.run ||
					(webKit && !box.transform.preserves3d ? 0 : a.order - b.order),
			);
			let i = 0;
			const commands: PaintItem[] = [];
			while (i < layers.length && layers[i].level < 0)
				commands.push(layers[i++].item);
			for (const item of box.children) commands.push(item);
			while (i < layers.length) commands.push(layers[i++].item);
			box.children = commands;
		}

		return box;
	};

	const read = () => record(root, getComputedStyle(root), null, 0);
	if (scaffold) {
		visibility.visibleInstances = new WeakSet<Element>();
		// Ignore transitions triggered by revealing the renderer's scaffold.
		// Keep authored transitions, including delayed ones.
		const authored = new Set(root.getAnimations({subtree: true}));
		const cancelVisibilityTransitions = () => {
			for (const animation of root.getAnimations({subtree: true})) {
				if (
					animation instanceof CSSTransition &&
					animation.transitionProperty === 'visibility' &&
					!authored.has(animation)
				)
					animation.cancel();
			}
		};

		try {
			withScaffoldVisible(root, () => {
				cancelVisibilityTransitions();
				read();
			});
		} finally {
			cancelVisibilityTransitions();
		}
	} else {
		read();
	}

	return {boxes, text};
};

export type DisplayList = ReturnType<typeof recordDisplayList>;
