import {expect, test} from 'bun:test';
import {
	Internals,
	type CanUpdateSequencePropSource,
	type InteractivitySchema,
	type TSequence,
} from 'remotion';
import {
	getTimelineCopy,
	getTimelineCut,
	getTimelinePaste,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelinePaste,
	type TimelinePasteReason,
} from '../index';
import {makeLayer, makeNodePathInfo} from './layer-fixtures';

type SourceStatus = ReturnType<
	Parameters<typeof getTimelinePaste>[0]['getSourceStatus']
>;
type EffectStatus = NonNullable<
	Extract<SourceStatus, {canUpdate: true}>['effects'][number]
>;

const staticProp = (codeValue: unknown): CanUpdateSequencePropSource => ({
	status: 'static',
	codeValue,
	keyframeDisplayOffsetAdjustment: null,
});

const keyframedProp = (
	values: [unknown, unknown],
): CanUpdateSequencePropSource => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment: null,
	interpolationFunction: 'interpolate',
	keyframes: [
		{frame: 0, value: values[0]},
		{frame: 100, value: values[1]},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'clamp', right: 'clamp'},
	posterize: undefined,
	output: undefined,
	outputType: null,
});

const keyframedParam = (values: [unknown, unknown]) => ({
	type: 'keyframed',
	interpolationFunction: 'interpolate',
	keyframes: [
		{frame: 0, value: values[0]},
		{frame: 100, value: values[1]},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'clamp', right: 'clamp'},
});

const makeEffect = (
	effectIndex: number,
	callee: string,
	props: Record<string, CanUpdateSequencePropSource>,
	overrides: Partial<Extract<EffectStatus, {canUpdate: true}>> = {},
): EffectStatus => ({
	canUpdate: true,
	callee,
	importPath: `@remotion/effects/${callee}`,
	hasUnlistedParams: false,
	effectIndex,
	props,
	...overrides,
});

const effectSchema = {
	intensity: {type: 'number', default: 0, hiddenFromList: false},
	opacity: {type: 'number', default: 1, hiddenFromList: false},
} satisfies InteractivitySchema;
const layerSchema = {
	'style.rotate': {type: 'rotation-css', default: '0deg'},
	'style.opacity': {type: 'number', default: 1, hiddenFromList: false},
	playbackRate: {type: 'number', default: 1, hiddenFromList: false},
	name: {type: 'string', default: ''},
} satisfies InteractivitySchema;

const makeSource = (
	entries: {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly status: SourceStatus;
		readonly mountedEffects: number;
	}[],
) => {
	const layers = entries.map(({nodePathInfo, mountedEffects}, index) => {
		const layer = makeLayer({id: String(index), nodePathInfo});
		return {
			...layer,
			sequence: {
				...layer.sequence,
				controls: {...layer.sequence.controls!, schema: layerSchema},
				effects: new Array(mountedEffects).fill(null).map(() => ({
					schema: effectSchema,
				})) as unknown as TSequence['effects'],
			},
		} satisfies EditorLayer;
	});
	return {
		layers,
		getSourceStatus: ({
			nodePathInfo,
		}: {
			nodePathInfo: SequenceNodePathInfo;
		}): SourceStatus =>
			entries.find(
				(entry) =>
					Internals.makeSequencePropsSubscriptionKey(
						entry.nodePathInfo.sequenceSubscriptionKey,
					) ===
					Internals.makeSequencePropsSubscriptionKey(
						nodePathInfo.sequenceSubscriptionKey,
					),
			)?.status ?? null,
	};
};

const first = makeNodePathInfo({nodePath: ['body', 0]});
const second = makeNodePathInfo({nodePath: ['body', 1]});
const makeStatus = (
	props: Record<string, CanUpdateSequencePropSource> | null,
	effects: Extract<SourceStatus, {canUpdate: true}>['effects'],
): SourceStatus => ({canUpdate: true, props, effects, effectSchemas: null});

const effectItem = (
	nodePathInfo: SequenceNodePathInfo,
	i: number,
): EditorSelectionItem => ({type: 'sequence-effect', nodePathInfo, i});
const effectPropItem = (
	nodePathInfo: SequenceNodePathInfo,
	i: number,
	key: string,
): EditorSelectionItem => ({
	type: 'sequence-effect-prop',
	nodePathInfo,
	i,
	key,
});
const effectsItem = (
	nodePathInfo: SequenceNodePathInfo,
): EditorSelectionItem => ({type: 'sequence-all-effects', nodePathInfo});
const propItem = (
	nodePathInfo: SequenceNodePathInfo,
	key: string,
): EditorSelectionItem => ({type: 'sequence-prop', nodePathInfo, key});
const layerItem = (
	nodePathInfo: SequenceNodePathInfo,
): EditorSelectionItem => ({type: 'sequence', nodePathInfo});

const halftone = makeEffect(0, 'halftone', {
	intensity: keyframedProp([10, 20]),
});
const blur = makeEffect(1, 'blur', {
	intensity: staticProp(5),
	opacity: staticProp(undefined),
});
const secondStatus = makeStatus(
	{
		'style.rotate': staticProp(undefined),
		'style.opacity': staticProp(undefined),
		playbackRate: staticProp(undefined),
		name: staticProp(undefined),
	},
	[makeEffect(0, 'halftone', {})],
);
const source = makeSource([
	{
		nodePathInfo: first,
		status: makeStatus(
			{
				'style.rotate': keyframedProp(['0deg', '90deg']),
				'style.opacity': staticProp(0.5),
				playbackRate: staticProp(2),
				name: staticProp('Title'),
			},
			[halftone, blur],
		),
		mountedEffects: 2,
	},
	{nodePathInfo: second, status: secondStatus, mountedEffects: 1},
	{
		nodePathInfo: {...second, index: 1},
		status: secondStatus,
		mountedEffects: 1,
	},
]);

const copy = (selectedItems: EditorSelectionItem[], from = source) => {
	const result = getTimelineCopy({...from, selectedItems});
	if (!result.canCopy) {
		throw new Error(`Expected to copy: ${result.reason}`);
	}

	return result;
};

const paste = (
	text: string,
	selectedItems: EditorSelectionItem[],
	onto = source,
) => getTimelinePaste({...onto, text, html: '', selectedItems});

const getReason = (result: TimelinePaste) =>
	result.canPaste ? null : result.reason;

test('copies and pastes effects', () => {
	const copied = copy([effectItem(first, 0)]);
	expect(copied).toEqual({
		canCopy: true,
		type: 'effects',
		text: JSON.stringify({
			type: 'effects-additive',
			version: 3,
			remotionClipboard: 'effects',
			effects: [
				{
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
					params: {intensity: keyframedParam([10, 20])},
				},
			],
		}),
		effectCount: 1,
	});
	// Rows of other effects, and other instances, are the same target.
	expect(
		paste(copied.text, [
			effectItem(second, 0),
			effectItem(second, 1),
			layerItem({...second, index: 1}),
		]),
	).toEqual({
		canPaste: true,
		type: 'effects',
		nodePathInfo: second,
		effects: JSON.parse(copied.text).effects,
		mode: 'append',
		insertAtIndices: null,
	});

	const all = copy([effectsItem(first)]);
	expect(JSON.parse(all.text)).toMatchObject({
		type: 'effects-replacing',
		effects: [
			{callee: 'halftone'},
			{callee: 'blur', params: {intensity: {type: 'static', value: 5}}},
		],
	});
	expect(paste(all.text, [layerItem(second)])).toMatchObject({
		mode: 'replace',
		insertAtIndices: null,
	});

	expect(getReason(paste(copied.text, [propItem(second, 'name')]))).toBe(
		'nothing-selected',
	);
	expect(
		getReason(paste(copied.text, [layerItem(first), layerItem(second)])),
	).toBe('multiple-layers');
	const withoutEffects = {...second, supportsEffects: false};
	expect(getReason(paste(copied.text, [layerItem(withoutEffects)]))).toBe(
		'effects-not-supported',
	);
});

test('cut effects keep the order of the source and return to their place', () => {
	const cut = getTimelineCut({
		...source,
		selectedItems: [
			effectItem(first, 1),
			effectItem(first, 0),
			// Another row of the same line of code
			effectItem({...first, index: 1}, 1),
		],
	});
	if (!cut.canCut) {
		throw new Error(`Expected to cut: ${cut.reason}`);
	}

	expect(cut.text).toBe('2 Remotion effects');
	expect(cut.html).toEndWith('">2 Remotion effects</span>');
	expect(cut.selectedItems).toHaveLength(3);
	const pasteCut = (target: SequenceNodePathInfo, text: string) =>
		getTimelinePaste({
			...source,
			text,
			html: cut.html,
			selectedItems: [layerItem(target)],
		});
	expect(pasteCut(first, cut.text)).toMatchObject({
		effects: [{callee: 'halftone'}, {callee: 'blur'}],
		mode: 'append',
		insertAtIndices: [0, 1],
	});
	expect(pasteCut(second, cut.text)).toMatchObject({insertAtIndices: null});

	// A single prop in the text comes before the HTML, effects come after it.
	expect(
		pasteCut(second, copy([propItem(first, 'style.opacity')]).text).type,
	).toBe('layer-prop');
	expect(
		pasteCut(second, copy([effectPropItem(first, 0, 'intensity')]).text).type,
	).toBe('effect-prop');
	expect(pasteCut(first, copy([effectItem(first, 1)]).text)).toMatchObject({
		insertAtIndices: [0, 1],
	});

	const cutAll = getTimelineCut({
		...source,
		selectedItems: [effectsItem(first)],
	});
	expect(
		getTimelinePaste({
			...source,
			text: '',
			html: cutAll.canCut ? cutAll.html : '',
			selectedItems: [layerItem(first)],
		}),
	).toMatchObject({mode: 'replace', insertAtIndices: null});
});

test('copies and pastes a parameter of an effect', () => {
	const copied = copy([effectPropItem(first, 0, 'intensity')]);
	expect(copied).toEqual({
		canCopy: true,
		type: 'effect-prop',
		text: JSON.stringify({
			type: 'effect-prop',
			version: 1,
			remotionClipboard: 'effect-prop',
			effect: {callee: 'halftone', importPath: '@remotion/effects/halftone'},
			key: 'intensity',
			param: keyframedParam([10, 20]),
		}),
	});
	const keyframes = {
		key: 'intensity',
		effectParam: keyframedParam([10, 20]),
		defaultValue: 0,
	};
	// The parameter is not written in the second layer.
	expect(
		paste(copied.text, [
			effectItem(second, 0),
			effectPropItem(first, 0, 'intensity'),
			effectItem({...second, index: 1}, 0),
		]),
	).toEqual({
		canPaste: true,
		type: 'effect-prop',
		changes: [
			{
				nodePathInfo: {...second, index: 1},
				effectIndex: 0,
				schema: effectSchema,
				update: keyframes,
			},
			{
				nodePathInfo: first,
				effectIndex: 0,
				schema: effectSchema,
				update: keyframes,
			},
		],
	} as TimelinePaste);

	const staticText = copy([effectPropItem(first, 1, 'intensity')]).text;
	expect(paste(staticText, [effectItem(first, 1)])).toMatchObject({
		changes: [{update: {key: 'intensity', value: 5, defaultValue: 0}}],
	});
	for (const [item, reason] of [
		[effectPropItem(first, 0, 'opacity'), 'different-prop'],
		[effectItem(first, 1), 'different-effect'],
		[layerItem(second), 'nothing-selected'],
		[
			effectItem({...first, supportsEffects: false}, 0),
			'effects-not-supported',
		],
		// This effect does not exist.
		[effectItem(second, 1), 'different-prop'],
	] as const) {
		expect(getReason(paste(copied.text, [item]))).toBe(reason);
	}

	// The effect was added, but it is not mounted yet.
	const added = makeSource([
		{nodePathInfo: second, status: secondStatus, mountedEffects: 0},
	]);
	expect(getReason(paste(copied.text, [effectItem(second, 0)], added))).toBe(
		'source-unknown',
	);

	// The same import path or the same name is not enough.
	for (const [from, to] of [
		['"halftone"', '"motionBlur"'],
		['effects/halftone', 'effects/dither'],
	]) {
		expect(
			getReason(paste(copied.text.replace(from, to), [effectItem(first, 0)])),
		).toBe('different-effect');
	}

	expect(
		getReason(
			paste(staticText.replace('"value":5', '"value":"high"'), [
				effectItem(first, 1),
			]),
		),
	).toBe('incompatible');
	expect(getReason(paste(copied.text, []))).toBe('nothing-selected');
});

test('copies and pastes a prop of a layer', () => {
	const copied = copy([propItem(first, 'style.rotate')]);
	expect(copied).toEqual({
		canCopy: true,
		type: 'layer-prop',
		text: JSON.stringify({
			type: 'sequence-prop',
			version: 1,
			remotionClipboard: 'sequence-prop',
			key: 'style.rotate',
			fieldType: 'rotation-css',
			param: keyframedParam(['0deg', '90deg']),
		}),
	});
	expect(paste(copied.text, [layerItem(second)])).toEqual({
		canPaste: true,
		type: 'layer-prop',
		changes: [
			{
				nodePathInfo: second,
				schema: layerSchema,
				update: {
					key: 'style.rotate',
					value: undefined,
					defaultValue: '0deg',
					retimeKeyframes: false,
					clipboardParam: keyframedParam(['0deg', '90deg']),
				},
			},
		],
	} as TimelinePaste);

	const speed = copy([propItem(first, 'playbackRate')]).text;
	expect(
		paste(speed, [
			layerItem(second),
			propItem({...second, index: 1}, 'playbackRate'),
		]),
	).toMatchObject({
		changes: [
			{
				update: {
					key: 'playbackRate',
					value: 2,
					defaultValue: 1,
					retimeKeyframes: true,
					clipboardParam: null,
				},
			},
		],
	});
	expect(getReason(paste(speed, [propItem(second, 'style.rotate')]))).toBe(
		'different-prop',
	);
	expect(getReason(paste(speed, [effectItem(first, 0)]))).toBe(
		'nothing-selected',
	);
	expect(
		getReason(
			paste(speed.replace('"value":2', '"value":"fast"'), [layerItem(second)]),
		),
	).toBe('incompatible');
	expect(
		getReason(paste(speed, [layerItem(makeNodePathInfo({nodePath: ['x']}))])),
	).toBe('not-editable');
});

test('uses the current source key of a selection from before an edit', () => {
	const outdated = {
		...first,
		sequenceSubscriptionKey: {
			...first.sequenceSubscriptionKey,
			effectKeys: [['removed']],
		},
	};
	const cut = getTimelineCut({
		...source,
		selectedItems: [effectItem(outdated, 0)],
	});
	expect(cut.canCut && cut.selectedItems).toEqual([effectItem(first, 0)]);
	const {text} = copy([effectItem(outdated, 0)]);
	expect(paste(text, [layerItem(outdated)])).toMatchObject({
		nodePathInfo: first,
	});
});

test('says why a selection cannot be copied or cut', () => {
	const status = makeStatus({}, [
		makeEffect(0, 'halftone', {intensity: {status: 'computed'}}),
		makeEffect(1, 'blur', {}, {hasUnlistedParams: true}),
		makeEffect(2, 'custom', {}, {importPath: './custom'}),
		{canUpdate: false, effectIndex: 3, reason: 'computed'},
		null,
	]);
	const from = makeSource([
		{nodePathInfo: first, status, mountedEffects: 5},
		{nodePathInfo: second, status: null, mountedEffects: 1},
	]);
	for (const [selectedItems, copyReason, cutReason] of [
		[[], 'nothing-selected', 'nothing-selected'],
		[[layerItem(first)], 'nothing-selected', 'nothing-selected'],
		[
			[effectItem(first, 0), effectsItem(first)],
			'mixed-selection',
			'mixed-selection',
		],
		[[effectItem(first, 0)], 'not-copyable', 'not-copyable'],
		[[effectItem(first, 1)], 'not-copyable', 'not-copyable'],
		[[effectItem(first, 2)], 'unsupported-import', 'unsupported-import'],
		[[effectItem(first, 3)], 'not-copyable', 'not-copyable'],
		[[effectItem(first, 4)], 'source-unknown', 'source-unknown'],
		[[effectsItem(first)], 'source-unknown', 'source-unknown'],
		[
			[effectItem(first, 0), effectItem(second, 0)],
			'source-unknown',
			'source-unknown',
		],
		[
			[effectPropItem(first, 0, 'intensity')],
			'not-copyable',
			'nothing-selected',
		],
		[
			[effectPropItem(second, 0, 'intensity')],
			'source-unknown',
			'nothing-selected',
		],
		[
			[effectPropItem(first, 0, 'intensity'), effectItem(first, 1)],
			'multiple-selected',
			'nothing-selected',
		],
		[[propItem(second, 'playbackRate')], 'source-unknown', 'nothing-selected'],
		[[propItem(first, 'playbackRate')], 'not-copyable', 'nothing-selected'],
		[
			[propItem(first, 'playbackRate'), propItem(first, 'name')],
			'multiple-selected',
			'nothing-selected',
		],
	] as const) {
		const copied = getTimelineCopy({...from, selectedItems});
		const cut = getTimelineCut({...from, selectedItems});
		expect([
			copied.canCopy ? null : copied.reason,
			cut.canCut ? null : cut.reason,
		]).toEqual([copyReason, cutReason]);
	}

	// The type of the field cannot be copied.
	expect(
		getTimelineCopy({...source, selectedItems: [propItem(first, 'name')]}),
	).toEqual({canCopy: false, type: 'layer-prop', reason: 'not-copyable'});
});

test('a source that is not known yet is not the same as an uneditable one', () => {
	const layerProp = copy([propItem(first, 'style.opacity')]).text;
	const effectProp = copy([effectPropItem(first, 1, 'intensity')]).text;
	const sources: [
		SourceStatus,
		TimelinePasteReason | null,
		TimelinePasteReason | null,
	][] = [
		[null, 'source-unknown', 'source-unknown'],
		[{canUpdate: false}, 'not-editable', 'not-editable'],
		// An added effect is known, the layer is not.
		[
			makeStatus(null, [makeEffect(0, 'blur', {}), null]),
			'source-unknown',
			null,
		],
		[
			makeStatus({'style.opacity': staticProp(1)}, [null]),
			null,
			'source-unknown',
		],
		[
			makeStatus({'style.opacity': {status: 'computed'}}, [
				makeEffect(0, 'blur', {intensity: {status: 'computed'}}),
			]),
			'not-editable',
			'not-editable',
		],
		[
			makeStatus({}, [makeEffect(0, 'blur', {}, {hasUnlistedParams: true})]),
			'not-editable',
			'not-editable',
		],
		[
			makeStatus({}, [{canUpdate: false, effectIndex: 0, reason: 'computed'}]),
			'not-editable',
			'not-editable',
		],
	];
	for (const [status, layerReason, effectReason] of sources) {
		const onto = makeSource([
			{nodePathInfo: second, status, mountedEffects: 1},
		]);
		expect(getReason(paste(layerProp, [layerItem(second)], onto))).toBe(
			layerReason,
		);
		expect(getReason(paste(effectProp, [effectItem(second, 0)], onto))).toBe(
			effectReason,
		);
	}

	// Without known props, effects can still be copied one by one.
	const pending = makeSource([
		{
			nodePathInfo: first,
			status: makeStatus(null, [halftone, null]),
			mountedEffects: 1,
		},
	]);
	expect(copy([effectItem(first, 0)], pending)).toMatchObject({effectCount: 1});
});

test('refuses other versions and other content', () => {
	const kinds = [
		[copy([propItem(first, 'style.opacity')]).text, 'layer-prop'],
		[copy([effectPropItem(first, 1, 'intensity')]).text, 'effect-prop'],
		[copy([effectItem(first, 0)]).text, 'effects'],
	] as const;
	for (const [text, type] of kinds) {
		expect(
			paste(text.replace(/"version":\d/, '"version":9'), [layerItem(second)]),
		).toEqual({canPaste: false, type, reason: 'unsupported-version'});
	}

	for (const text of ['', 'Hello', '{}', '{"remotionClipboard":"other"}']) {
		expect(paste(text, [layerItem(second)])).toEqual({
			canPaste: false,
			type: null,
			reason: 'nothing-to-paste',
		});
	}
});
