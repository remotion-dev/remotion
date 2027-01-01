import {expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	getNodeProps,
	getNodes,
	updateEffectProps,
	updateNodeProps,
} from '@remotion/codemods';
import {
	getEditorPropEdit,
	getEditorPropReset,
	getEditorPropStatuses,
} from '@remotion/sdk';
import type {InteractivitySchema, InteractivitySchemaField} from 'remotion';
import {Interactive, Internals} from 'remotion';

type VisibleField = Exclude<InteractivitySchemaField, {type: 'hidden'}>;

const layerCount = 600;
const filePath = '/Layer.tsx';
const videoConfig = {
	fps: 30,
	width: 1920,
	height: 1080,
	durationInFrames: 300,
};

const customSchema = {
	count: {type: 'number', default: 3, hiddenFromList: false},
	fontSize: {type: 'number', default: undefined, hiddenFromList: false},
	visible: {type: 'boolean', default: true},
	tint: {type: 'color', default: 'red'},
	title: {type: 'string', default: 'Title'},
	font: {type: 'font-family', default: 'Arial'},
	center: {type: 'uv-coordinate', default: [0.5, 0.5]},
	list: {
		type: 'array',
		default: [1, 2],
		item: {type: 'number'},
		newItemDefault: 0,
	},
	mode: {
		type: 'enum',
		default: 'small',
		variants: {
			small: {padding: {type: 'number', default: 10, hiddenFromList: false}},
			large: {padding: {type: 'number', default: 20, hiddenFromList: false}},
		},
	},
} satisfies InteractivitySchema;

const effectSchema = {
	...customSchema,
	premountFor: {type: 'number', default: undefined, hiddenFromList: false},
	playbackRate: {type: 'number', default: 1, hiddenFromList: false},
} satisfies InteractivitySchema;

const builtInSchema = {
	...Interactive.sequenceSchema,
	...Interactive.premountSchema,
	...Interactive.textSchema,
	...Interactive.borderRadiusSchema,
} satisfies InteractivitySchema;

const valuesByType: Partial<Record<VisibleField['type'], unknown[]>> = {
	number: [0, 1, 3, 7, 12.5, 30],
	scale: [1, 2, '1 2'],
	boolean: [true, false],
	color: ['red', '#00ff00', 'transparent'],
	string: ['', 'Title', 'A "quoted" text'],
	translate: ['0px 0px', '10px -20.5px'],
	'transform-origin': ['50% 50%', '0% 10px'],
	'rotation-css': ['0deg', '45deg'],
	'font-family': ['Arial', 'Inter'],
	'font-weight': [400, 'bold'],
	'uv-coordinate': [
		[0.5, 0.5],
		[0, 1],
	],
	array: [[1, 2], [1], []],
};

const createRandom = (seed: number) => {
	let state = seed;
	const random = () => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return state / 2 ** 32;
	};

	return <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
};

const toSourceNode = (source: string, tagName: string) => {
	const project = {rootDir: '/', files: {[filePath]: source}};
	const node = getNodes({project, filePath}).find(
		(candidate) => candidate.tagName === tagName,
	)!;
	return {project, node};
};

const printLayer = (
	tagName: string,
	props: Record<string, string>,
	children: string,
) => {
	const style = Object.entries(props).filter(([key]) =>
		key.startsWith('style.'),
	);
	const attributes = Object.entries(props)
		.filter(([key]) => !key.startsWith('style.'))
		.map(([key, value]) => `${key}={${value}}`);
	if (style.length > 0) {
		attributes.push(
			`style={{${style.map(([key, value]) => `${key.slice('style.'.length)}: ${value}`).join(', ')}}}`,
		);
	}

	return `import {interpolate, Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import {Custom, random, glow} from './Custom';
export const Layer = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	return (
		<${tagName} ${attributes.join(' ')}>${children}</${tagName}>
	);
};
`;
};

type PickRandom = ReturnType<typeof createRandom>;

const generateProps = (schema: InteractivitySchema, pick: PickRandom) => {
	const values: Record<string, string> = {};
	const pickValue = (field: VisibleField) =>
		field.type === 'enum'
			? pick(Object.keys(field.variants))
			: field.default !== undefined && pick([true, false, false])
				? field.default
				: pick(
						valuesByType[field.type]!.filter(
							(value) =>
								field.type !== 'number' ||
								(Number(value) >= (field.min ?? -Infinity) &&
									Number(value) <= (field.max ?? Infinity)),
						),
					);
	const pickCode = (field: VisibleField) => {
		const form = pick(['value', 'value', 'value', 'computed', 'fps', 'keys']);
		return field.type !== 'number' || form === 'value'
			? JSON.stringify(pickValue(field))
			: form === 'computed'
				? 'random()'
				: form === 'fps'
					? pick(['fps / 10', 'fps * 2', 'fps'])
					: 'interpolate(frame, [0, 20], [0, 1])';
	};

	for (const type of ['enum', 'other']) {
		const fields = Internals.flattenActiveSchema(schema, (key) =>
			values[key] === undefined ? undefined : JSON.parse(values[key]),
		);
		for (const [key, field] of Object.entries(fields)) {
			const hasRadius = Object.keys(values).some((other) =>
				other.endsWith('Radius'),
			);
			if (
				field.type === 'hidden' ||
				(field.type === 'enum') !== (type === 'enum') ||
				(key.endsWith('Radius') && hasRadius) ||
				pick([true, false])
			) {
				continue;
			}

			values[key] = pickCode(field);
		}
	}

	return {values, pickValue};
};

test('updateNodeProps() and updateEffectProps() accept every edit and reset of a prop', () => {
	const pick = createRandom(7);
	const occurrences = new Map<string, number>();
	const count = (name: string) =>
		occurrences.set(name, (occurrences.get(name) ?? 0) + 1);

	for (let index = 0; index < layerCount; index++) {
		const target = pick(['Sequence', 'Custom', 'effect']);
		const isEffect = target === 'effect';
		const schema: InteractivitySchema = isEffect
			? effectSchema
			: target === 'Sequence'
				? builtInSchema
				: customSchema;
		const {values, pickValue} = generateProps(schema, pick);
		const tagName = isEffect ? 'Custom' : target;
		let {project, node} = toSourceNode(
			isEffect
				? printLayer(
						tagName,
						{
							effects: `[glow({${Object.entries(values)
								.map((entry) => entry.join(': '))
								.join(', ')}})]`,
						},
						'',
					)
				: printLayer(
						tagName,
						values,
						'<Sequence style={{opacity: interpolate(frame, [0, 40], [0, 1])}} />',
					),
			tagName,
		);
		const readStatuses = () => {
			const keys = Object.keys(Internals.getFlatSchemaWithAllKeys(schema));
			const result = getNodeProps({
				project,
				node,
				keys: isEffect ? [] : keys,
				effectKeys: isEffect ? [keys] : [],
			});
			const [effect] = result.effects;
			return getEditorPropStatuses({
				props: isEffect && effect.canUpdate ? effect.props : result.props,
				videoConfig,
				includeCallbackKeyframes: true,
			});
		};

		const write = (
			updates: Parameters<typeof updateNodeProps>[0]['updates'] & {},
		) => {
			const result = isEffect
				? updateEffectProps({
						project,
						effect: {...node, effectIndex: 0},
						updates,
						schema,
					})
				: updateNodeProps({project, node, updates, schema, videoConfig});
			project = applyCodemodChanges(project, result.changes);
		};

		const before = readStatuses();
		const activeSchema = Internals.flattenActiveSchema(schema, (prop) => {
			const status = before[prop];
			return status?.status === 'static' ? status.codeValue : undefined;
		});
		const hasCorner = Object.keys(values).some((prop) =>
			/^style\.border.+Radius$/.test(prop),
		);
		const key = pick(
			Object.keys(activeSchema).filter(
				(candidate) => candidate !== 'style.borderRadius' || !hasCorner,
			),
		);
		const field = activeSchema[key] as VisibleField;
		const propStatus = before[key];
		const context = `${index}: ${key} in ${project.files[filePath]}`;

		if (
			!isEffect &&
			propStatus.status === 'static' &&
			pick([true, true, false])
		) {
			const value = pick([true, true, true, false])
				? pickValue(field)
				: undefined;
			const {update, unchanged} = getEditorPropEdit({
				field,
				key,
				propStatus,
				value,
			});
			const source = project.files[filePath];
			write([update]);
			const after = readStatuses()[key];
			const shownBefore = propStatus.codeValue ?? field.default;
			const shownAfter =
				after.status === 'static' ? (after.codeValue ?? field.default) : after;
			expect(shownAfter, context).toEqual(value ?? field.default);
			if (unchanged) {
				expect(shownAfter, context).toEqual(shownBefore);
			}

			const name = unchanged
				? 'unchanged'
				: value === undefined
					? 'removed'
					: after.status === 'static' && after.codeValue === undefined
						? 'set to the default'
						: 'set';
			count(
				`edit of ${target}: ${name}${source === project.files[filePath] ? '' : ', code changes'}`,
			);
			if (
				key === 'playbackRate' &&
				shownAfter !== shownBefore &&
				before.from.status === 'static' &&
				before.trimBefore.status === 'static'
			) {
				expect(project.files[filePath], context).not.toContain('[0, 40]');
				count('keyframes inside the layer moved');
			}

			continue;
		}

		const reset = getEditorPropReset({
			target: isEffect ? 'effect' : 'layer',
			schema,
			field,
			key,
			propStatus,
		});
		if (!reset.canReset) {
			count(`no reset of ${isEffect ? 'effect' : 'layer'}: ${reset.reason}`);
			if (key === 'premountFor') {
				count(`no reset of premountFor in ${target}: ${reset.reason}`);
			}

			continue;
		}

		write(reset.updates);
		const statuses = readStatuses();
		for (const update of reset.updates) {
			expect(statuses[update.key], context).toMatchObject({
				status: 'static',
				codeValue: update.defaultValue === null ? update.value : undefined,
			});
		}

		expect(
			getEditorPropReset({
				target: isEffect ? 'effect' : 'layer',
				schema,
				field,
				key,
				propStatus: statuses[key],
			}),
			context,
		).toEqual({canReset: false, reason: 'already-default'});
		count(`reset of ${target}: ${propStatus.status}`);
		if (reset.updates.length > 1) {
			count('reset with corners');
		}

		if (key === 'padding') {
			count(`reset of a field in a variant: ${field.default}`);
		}
	}

	const changes = ['removed', 'set', 'set to the default', 'unchanged'];
	expect([...occurrences.keys()]).toEqual(
		expect.arrayContaining([
			...['Sequence', 'Custom'].flatMap((target) => [
				...changes.map((name) => `edit of ${target}: ${name}, code changes`),
				`edit of ${target}: unchanged`,
				`reset of ${target}: static`,
				`reset of ${target}: keyframed`,
			]),
			'keyframes inside the layer moved',
			'reset of effect: static',
			'reset of effect: keyframed',
			'reset of a field in a variant: 10',
			'reset of a field in a variant: 20',
			'reset with corners',
			'no reset of premountFor in effect: no-default',
			...['layer', 'effect'].flatMap((target) =>
				['already-default', 'computed', 'no-default'].map(
					(reason) => `no reset of ${target}: ${reason}`,
				),
			),
		]),
	);
}, 30_000);

test('a reset removes the prop from the code, also if its default is null or it is written as the default', () => {
	const schema = {
		amount: {type: 'number', default: null, hiddenFromList: false},
		'style.opacity': {type: 'number', default: 1, hiddenFromList: false},
		children: {type: 'string', default: ''},
	} satisfies InteractivitySchema;
	const reset = (
		source: string,
		isEffect: boolean,
		key: keyof typeof schema,
	) => {
		const {project, node} = toSourceNode(source, 'Custom');
		const {props, effects} = getNodeProps({
			project,
			node,
			keys: isEffect ? [] : Object.keys(schema),
			effectKeys: isEffect ? [Object.keys(schema)] : [],
		});
		const [effect] = effects;
		const result = getEditorPropReset({
			target: isEffect ? 'effect' : 'layer',
			schema,
			field: schema[key],
			key,
			propStatus: getEditorPropStatuses({
				props: isEffect && effect.canUpdate ? effect.props : props,
				videoConfig,
				includeCallbackKeyframes: true,
			})[key],
		});
		if (!result.canReset) {
			return result.reason;
		}

		const {changes} = isEffect
			? updateEffectProps({
					project,
					effect: {...node, effectIndex: 0},
					updates: result.updates,
					schema,
				})
			: updateNodeProps({
					project,
					node,
					updates: result.updates,
					schema,
					videoConfig,
				});
		return applyCodemodChanges(project, changes).files[filePath];
	};

	expect(
		reset(
			printLayer('Custom', {amount: '3', 'style.opacity': '1'}, ''),
			false,
			'amount',
		),
	).toBe(printLayer('Custom', {'style.opacity': '1'}, ''));
	expect(
		reset(
			printLayer('Custom', {amount: '3', 'style.opacity': '1'}, ''),
			false,
			'style.opacity',
		),
	).toBe(printLayer('Custom', {amount: '3'}, ''));
	expect(
		reset(
			printLayer('Custom', {effects: '[glow({amount: 3, opacity: 1})]'}, ''),
			true,
			'amount',
		).replace(/\s/g, ''),
	).toContain('effects={[glow({opacity:1})]}');
	expect(reset(printLayer('Custom', {}, ''), false, 'amount')).toBe(
		'already-default',
	);
	expect(reset(printLayer('Custom', {}, ''), false, 'style.opacity')).toBe(
		'already-default',
	);
	expect(
		reset(printLayer('Custom', {amount: '3'}, 'Hello'), false, 'children'),
	).toBe(printLayer('Custom', {amount: '3'}, ''));
	expect(reset(printLayer('Custom', {}, ''), false, 'children')).toBe(
		'already-default',
	);
});
