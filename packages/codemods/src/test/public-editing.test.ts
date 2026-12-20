import {expect, test} from 'bun:test';
import {
	addComposition,
	addEffect,
	addElement,
	addFolder,
	addMarker,
	applyCodemodChanges,
	createElement,
	deleteComposition,
	deleteEffects,
	deleteNodes,
	detachAudio,
	duplicateComposition,
	duplicateEffects,
	duplicateNodes,
	getMarkers,
	getNodeProps,
	getNodes,
	getTransitionTiming,
	moveComposition,
	moveFolder,
	renameComposition,
	renameFolder,
	reorderEffects,
	reorderNodes,
	resolveCompositionComponent,
	setCompositionDefaultProps,
	splitSequences,
	staticFileValue,
	unwrapFolder,
	updateCompositionMetadata,
	updateEffectKeyframes,
	updateEffectProps,
	updateMarker,
	updateNodeKeyframes,
	updateNodeProps,
	updateTransitionTiming,
	updateMultipleNodeProps,
	wrapNode,
	type CodemodProject,
} from '../index';
import {getChangedContents} from './get-changed-contents';

const compositionFile = 'src/Root.tsx';
const filePath = 'src/Video.tsx';
const compositionTarget = {
	type: 'composition' as const,
	compositionFile,
	compositionId: 'Demo',
};
const makeProject = () => ({
	rootDir: '/',
	entryPoint: 'src/index.ts',
	files: {
		'src/index.ts':
			"import {registerRoot} from 'remotion'; import {Root} from './Root'; registerRoot(Root);",
		[compositionFile]: `import {Composition} from 'remotion';
import {Video} from './Video';
export const Root = () => <Composition id="Demo" component={Video} width={1280} height={720} fps={30} durationInFrames={90} />;
`,
		[filePath]: `import {AbsoluteFill} from 'remotion';
// Preserve this unrelated formatting.
const unrelated  =  {value:"keep"};
export const Video = () => <AbsoluteFill><div style={{opacity: 0.5}}>Hello</div></AbsoluteFill>;
`,
		'src/Title.tsx':
			'export const Title = ({text}: {text: string}) => <div>{text}</div>;',
	},
});

const findNode = (
	project: CodemodProject,
	tagName: string,
	sourceFile = filePath,
) => {
	const node = getNodes({project, filePath: sourceFile}).find(
		(item) => item.tagName === tagName,
	);
	if (!node) throw new Error(`No ${tagName} in ${sourceFile}`);
	return node;
};

test('round-trips a marker range and restores the one-frame default', () => {
	const original = makeProject();
	const added = addMarker({
		project: original,
		target: compositionTarget,
		from: 15,
		durationInFrames: 10,
		name: 'Intro',
		children: null,
		color: null,
		prettierConfigOverride: null,
	});
	const project = applyCodemodChanges(original, added.changes);
	const [marker] = getMarkers({project, filePath});
	expect(marker).toMatchObject({from: 15, durationInFrames: 10});
	const update = {
		project,
		marker,
		from: 19,
		durationInFrames: null,
		name: undefined,
		children: undefined,
		color: undefined,
		prettierConfigOverride: null,
	};
	expect(() => updateMarker({...update, durationInFrames: 0})).toThrow();
	const reset = updateMarker(update);
	const singleFrame = applyCodemodChanges(project, reset.changes);
	expect(getMarkers({project: singleFrame, filePath})[0]).toMatchObject({
		from: 19,
		durationInFrames: 1,
		name: 'Intro',
	});
});

test('edits transition timing options on their own or together', () => {
	const transitionFile = 'src/Transitions.tsx';
	const project = {
		rootDir: '/',
		files: {
			[transitionFile]: `import {TransitionSeries, linearTiming} from '@remotion/transitions';
const customEasing = (t: number) => t;
export const Transitions = () => (
	<TransitionSeries>
		<TransitionSeries.Transition timing={linearTiming({durationInFrames: 30})} />
		<TransitionSeries.Transition timing={linearTiming({durationInFrames: 30, easing: customEasing})} />
	</TransitionSeries>
);
`,
		},
	};
	const [plain, withComputedEasing] = getNodes({
		project,
		filePath: transitionFile,
	}).filter((node) => node.tagName === 'TransitionSeries.Transition');
	expect(getTransitionTiming({project, node: plain})).toMatchObject({
		durationInFrames: {status: 'static', codeValue: 30},
		easing: {status: 'static', codeValue: {type: 'linear'}},
	});
	expect(
		getTransitionTiming({project, node: withComputedEasing}),
	).toMatchObject({
		durationInFrames: {status: 'static', codeValue: 30},
		easing: {status: 'computed'},
	});
	const edit = {
		project,
		node: plain,
		durationInFrames: undefined,
		easing: undefined,
		prettierConfigOverride: null,
	};
	expect(() => updateTransitionTiming(edit)).toThrow('at least one');
	expect(() => updateTransitionTiming({...edit, durationInFrames: 0})).toThrow(
		'positive whole number',
	);
	expect(() =>
		updateTransitionTiming({
			...edit,
			node: findNode(project, 'TransitionSeries', transitionFile),
			durationInFrames: 20,
		}),
	).toThrow('Could not find a <TransitionSeries.Transition>');

	const durationOnly = getChangedContents(
		updateTransitionTiming({...edit, durationInFrames: 20}),
		transitionFile,
	);
	expect(durationOnly).toContain('linearTiming({durationInFrames: 20})');
	expect(durationOnly).not.toContain("from 'remotion'");
	expect(
		getChangedContents(
			updateNodeProps({project, node: plain, props: {durationInFrames: 20}}),
			transitionFile,
		),
	).toBe(durationOnly);

	const easingOnly = getChangedContents(
		updateTransitionTiming({...edit, easing: {type: 'step1'}}),
		transitionFile,
	);
	expect(easingOnly).toContain("import {Easing} from 'remotion';");
	// The edited element is reprinted on multiple lines.
	expect(easingOnly.replace(/\s/g, '')).toContain(
		'linearTiming({durationInFrames:30,easing:Easing.step1})',
	);

	const both = getChangedContents(
		updateTransitionTiming({
			...edit,
			durationInFrames: 45,
			easing: {type: 'step1'},
		}),
		transitionFile,
	);
	expect(both.replace(/\s/g, '')).toContain(
		'linearTiming({durationInFrames:45,easing:Easing.step1})',
	);

	const keepsComputedEasing = getChangedContents(
		updateTransitionTiming({
			...edit,
			node: withComputedEasing,
			durationInFrames: 12,
		}),
		transitionFile,
	);
	expect(keepsComputedEasing).toContain(
		'linearTiming({durationInFrames: 12, easing: customEasing})',
	);
	expect(keepsComputedEasing).not.toContain('Easing.');
	expect(() =>
		updateTransitionTiming({
			...edit,
			node: withComputedEasing,
			easing: {type: 'linear'},
		}),
	).toThrow('Cannot update computed prop "easing"');

	const existingFile = 'src/Existing.tsx';
	const existing = {
		rootDir: '/',
		files: {
			[existingFile]: `import {Easing} from 'remotion';
import {TransitionSeries, linearTiming} from '@remotion/transitions';
const frames = 30;
export const Existing = () => (
	<TransitionSeries>
		<TransitionSeries.Transition timing={linearTiming({durationInFrames: frames, easing: Easing.linear})} />
	</TransitionSeries>
);
`,
		},
	};
	const [withComputedDuration] = getNodes({
		project: existing,
		filePath: existingFile,
	}).filter((node) => node.tagName === 'TransitionSeries.Transition');
	expect(
		getTransitionTiming({project: existing, node: withComputedDuration}),
	).toMatchObject({
		durationInFrames: {status: 'computed'},
		easing: {status: 'static', codeValue: {type: 'linear'}},
	});
	const existingEdit = {...edit, project: existing, node: withComputedDuration};
	expect(() =>
		updateTransitionTiming({...existingEdit, durationInFrames: 20}),
	).toThrow('Cannot update computed prop "durationInFrames"');
	expect(() =>
		updateTransitionTiming({...existingEdit, easing: {type: 'nope'} as never}),
	).toThrow('Expected an editable linearTiming easing.');
	const replacedEasing = getChangedContents(
		updateTransitionTiming({...existingEdit, easing: {type: 'step1'}}),
		existingFile,
	);
	expect(replacedEasing.replace(/\s/g, '')).toContain(
		'linearTiming({durationInFrames:frames,easing:Easing.step1})',
	);
	expect(replacedEasing.match(/from 'remotion'/g)).toHaveLength(1);
});

test('discover, inspect, edit, animate, and remove JSX through the public API', () => {
	const project = makeProject();
	expect(
		resolveCompositionComponent({
			project,
			compositionFile,
			compositionId: 'Demo',
		}),
	).toMatchObject({filePath, exportName: 'Video', canAddContent: true});
	const node = findNode(project, 'div');
	expect(node.location?.line).toBe(4);
	expect(
		getNodeProps({project, node, keys: ['children']}).props.children,
	).toMatchObject({status: 'static', codeValue: 'Hello'});
	const changed = updateNodeProps({
		project,
		node,
		props: {children: 'Goodbye', 'style.opacity': 0.75, title: 'Example'},
	});
	const afterChange = applyCodemodChanges(project, changed.changes);
	expect(afterChange.entryPoint).toBe(project.entryPoint);
	expect(project.files[filePath]).toContain('Hello');
	expect(getChangedContents(changed, filePath)).toContain('Goodbye');
	expect(getChangedContents(changed, filePath)).toContain(
		'const unrelated  =  {value:"keep"};',
	);
	const animated = updateNodeKeyframes({
		project: afterChange,
		node: changed.updatedNode,
		updates: [
			{key: 'style.opacity', operation: {type: 'add', frame: 0, value: 0}},
			{key: 'style.opacity', operation: {type: 'add', frame: 30, value: 1}},
		],
	});
	const afterAnimation = applyCodemodChanges(afterChange, animated.changes);
	expect(getChangedContents(animated, filePath)).toContain('useCurrentFrame');
	expect(
		animated.nodePathRemappings.some(
			(entry) =>
				JSON.stringify(entry.oldNodePath) === JSON.stringify(node.nodePath),
		),
	).toBe(true);
	expect(
		getNodeProps({
			project: afterAnimation,
			node: animated.updatedNode,
			keys: ['style.opacity'],
		}).props['style.opacity'],
	).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframes: [
			{frame: 0, value: 0},
			{frame: 30, value: 1},
		],
	});
	const withoutTitle = updateNodeProps({
		project: afterAnimation,
		node: animated.updatedNode,
		props: {title: undefined},
	});
	expect(getChangedContents(withoutTitle, filePath)).not.toContain('title=');
	const afterRemoveTitle = applyCodemodChanges(
		afterAnimation,
		withoutTitle.changes,
	);
	const deleted = deleteNodes({
		project: afterRemoveTitle,
		nodes: [withoutTitle.updatedNode],
	});
	expect(
		getNodes({
			project: applyCodemodChanges(afterRemoveTitle, deleted.changes),
			filePath,
		}).map((entry) => entry.tagName),
	).toEqual(['AbsoluteFill']);
	expect(
		deleted.nodePathRemappings.some((entry) => entry.newNodePath === null),
	).toBe(true);
});

test('insert media and components, reorder copies, and delete nodes across files', () => {
	const project = makeProject();
	const image = createElement({
		component: 'Img',
		importPath: 'remotion',
		props: {
			src: staticFileValue('photo.png'),
			style: {width: 100, height: 100},
		},
	});
	const media = addElement({
		project,
		element: createElement({
			component: 'Sequence',
			importPath: 'remotion',
			props: {from: 10, durationInFrames: 30},
		}).withChild(image),
		target: compositionTarget,
	});
	expect(getChangedContents(media, filePath)).toMatch(
		/staticFile\(["']photo\.png["']\)/,
	);
	expect(getChangedContents(media, filePath)).toContain(
		"import {AbsoluteFill, Sequence, Img, staticFile} from 'remotion';",
	);
	const afterMedia = applyCodemodChanges(project, media.changes);
	expect(
		getNodeProps({
			project: afterMedia,
			node: media.insertedNode,
			keys: ['from'],
		}).props.from,
	).toMatchObject({codeValue: 10});
	const imageNode = getNodes({project: afterMedia, filePath}).find(
		(node) => node.tagName === 'Img',
	)!;
	expect(imageNode.parentNodePath).toEqual(media.insertedNode.nodePath);
	const added = addElement({
		project: afterMedia,
		element: createElement({
			component: 'Title',
			importPath: './Title',
			props: {text: 'A title'},
		}),
		target: compositionTarget,
	});
	expect(getChangedContents(added, filePath)).toContain("from './Title'");
	expect(getChangedContents(added, filePath)).toContain(
		'<Title text="A title" />',
	);
	const afterAdd = applyCodemodChanges(afterMedia, added.changes);
	const duplicated = duplicateNodes({
		project: afterAdd,
		nodes: [added.insertedNode, findNode(afterAdd, 'div', 'src/Title.tsx')],
	});
	expect(duplicated.insertedNodes).toHaveLength(2);
	expect(duplicated.changes.map((change) => change.filePath)).toEqual([
		filePath,
		'src/Title.tsx',
	]);
	const copiedTitle = duplicated.insertedNodes.find(
		(node) => node.filePath === filePath,
	)!;
	const afterDuplicate = applyCodemodChanges(afterAdd, duplicated.changes);
	const reordered = reorderNodes({
		project: afterDuplicate,
		nodes: [copiedTitle],
		target: added.insertedNode,
		position: 'before',
	});
	const afterReorder = applyCodemodChanges(afterDuplicate, reordered.changes);
	const updatedCopy = updateNodeProps({
		project: afterReorder,
		node: reordered.updatedNodes[0],
		props: {text: 'Copied title'},
	});
	expect(
		getChangedContents(updatedCopy, filePath).indexOf('Copied title'),
	).toBeLessThan(getChangedContents(updatedCopy, filePath).indexOf('A title'));
	const afterUpdate = applyCodemodChanges(afterReorder, updatedCopy.changes);
	const deleted = deleteNodes({
		project: afterUpdate,
		nodes: [
			updatedCopy.updatedNode,
			duplicated.insertedNodes.find(
				(node) => node.filePath === 'src/Title.tsx',
			)!,
		],
	});
	const afterDelete = applyCodemodChanges(afterUpdate, deleted.changes);
	expect(
		getNodes({project: afterDelete, filePath}).filter(
			(node) => node.tagName === 'Title',
		),
	).toHaveLength(1);
	expect(getChangedContents(deleted, 'src/Title.tsx')).toContain('{text}');
	expect(Object.keys(afterDelete.files)).toEqual(Object.keys(project.files));
});

test('split timeline media and detach audio', () => {
	const project = makeProject();
	project.files[filePath] = `import {Video, Audio} from '@remotion/media';
export const VideoComposition = () => <><Video src="video.mp4" from={10} durationInFrames={80} trimBefore={5}/><Audio src="audio.mp3" from={0} durationInFrames={90}/></>;`;
	const split = splitSequences({
		project,
		splits: [
			{node: findNode(project, 'Video'), frame: 40},
			{node: findNode(project, 'Audio'), frame: 40},
		],
	});
	expect(split.insertedNodes).toHaveLength(2);
	const secondVideo = split.insertedNodes[0];
	const afterSplit = applyCodemodChanges(project, split.changes);
	expect(
		getNodeProps({
			project: afterSplit,
			node: secondVideo,
			keys: ['from', 'durationInFrames', 'trimBefore'],
		}).props,
	).toMatchObject({
		from: {codeValue: 40},
		durationInFrames: {codeValue: 50},
		trimBefore: {codeValue: 35},
	});
	const detached = detachAudio({
		project: afterSplit,
		node: secondVideo,
	});
	const afterDetach = applyCodemodChanges(afterSplit, detached.changes);
	expect(
		getNodeProps({
			project: afterDetach,
			node: detached.updatedNode,
			keys: ['muted'],
		}).props.muted,
	).toMatchObject({codeValue: true});
	expect(
		getNodeProps({
			project: afterDetach,
			node: detached.insertedNode,
			keys: ['src', 'trimBefore'],
		}).props,
	).toMatchObject({src: {codeValue: 'video.mp4'}, trimBefore: {codeValue: 35}});
	expect(project.files[filePath]).not.toContain('muted');
});

test('manage composition registrations and nested folders without changing components', () => {
	const original = makeProject();
	const helper = 'const Helper = () => <div>Keep this helper unchanged</div>;';
	original.files[compositionFile] = original.files[compositionFile]
		.replace(
			'export const Root = () => ',
			`export const Root = () => {\n${helper}\nreturn `,
		)
		.replace('/>;\n', '/>;\n};\n');
	let project = applyCodemodChanges(
		original,
		addComposition({
			project: original,
			compositionFile,
			compositionId: 'Second',
			component: {importName: 'Title', importPath: './Title'},
			metadata: {width: 1920, height: 1080, fps: 30, durationInFrames: 60},
		}).changes,
	);
	expect(project.files[compositionFile]).toContain(helper);
	project = applyCodemodChanges(
		project,
		setCompositionDefaultProps({
			project,
			compositionFile,
			compositionId: 'Second',
			defaultProps: {text: 'Title'},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		duplicateComposition({
			project,
			compositionFile,
			compositionId: 'Second',
			newId: 'Portrait',
			metadata: {width: 1080, height: 1920},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		renameComposition({
			project,
			compositionFile,
			compositionId: 'Portrait',
			newId: 'Vertical',
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		updateCompositionMetadata({
			project,
			compositionFile,
			compositionId: 'Vertical',
			metadata: {fps: 60, durationInFrames: 120},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		addFolder({
			project,
			compositionFile,
			folder: {name: 'Social', parentName: null},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		addFolder({
			project,
			compositionFile,
			folder: {name: 'Archive', parentName: 'Social'},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		moveComposition({
			project,
			compositionFile,
			compositionId: 'Vertical',
			destination: {
				type: 'folder',
				folder: {name: 'Archive', parentName: 'Social'},
			},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		renameFolder({
			project,
			compositionFile,
			folder: {name: 'Archive', parentName: 'Social'},
			newName: 'Published',
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		moveFolder({
			project,
			compositionFile,
			folder: {name: 'Published', parentName: 'Social'},
			destination: {type: 'root'},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		moveFolder({
			project,
			compositionFile,
			folder: {name: 'Published', parentName: null},
			destination: {type: 'folder', folder: {name: 'Social', parentName: null}},
		}).changes,
	);
	project = applyCodemodChanges(
		project,
		unwrapFolder({
			project,
			compositionFile,
			folder: {name: 'Social', parentName: null},
		}).changes,
	);
	expect(project.files[compositionFile]).not.toContain('name="Social"');
	expect(project.files[compositionFile]).toContain('name="Published"');
	const composition = getNodes({project, filePath: compositionFile}).find(
		(node) => {
			const status = getNodeProps({project, node, keys: ['id']}).props.id;
			return status.status === 'static' && status.codeValue === 'Vertical';
		},
	)!;
	expect(
		getNodeProps({
			project,
			node: composition,
			keys: ['width', 'height', 'fps', 'durationInFrames', 'defaultProps'],
		}).props,
	).toMatchObject({
		width: {codeValue: 1080},
		height: {codeValue: 1920},
		fps: {codeValue: 60},
		durationInFrames: {codeValue: 120},
		defaultProps: {codeValue: {text: 'Title'}},
	});
	project = applyCodemodChanges(
		project,
		deleteComposition({
			project,
			compositionFile,
			compositionId: 'Second',
		}).changes,
	);
	expect(project.files[compositionFile]).not.toContain('id="Second"');
	expect(project.files[filePath]).toBe(original.files[filePath]);
	expect(project.files['src/Title.tsx']).toBe(original.files['src/Title.tsx']);
	expect(original.files[compositionFile]).not.toContain('Vertical');
});

test('add, duplicate, reorder, edit, animate, and delete effects', () => {
	const project = makeProject();
	const node = findNode(project, 'AbsoluteFill');
	const first = addEffect({
		wrapInHtmlInCanvas: null,
		project,
		node,
		importName: 'blur',
		importPath: '@remotion/effects/blur',
		props: {radius: 1},
	});
	const afterFirst = applyCodemodChanges(project, first.changes);
	const second = addEffect({
		wrapInHtmlInCanvas: null,
		project: afterFirst,
		node: first.insertedEffect,
		importName: 'tint',
		importPath: '@remotion/effects/tint',
		props: {color: 'red', opacity: 1},
	});
	const afterSecond = applyCodemodChanges(afterFirst, second.changes);
	const duplicate = duplicateEffects({
		project: afterSecond,
		effects: [first.insertedEffect, second.insertedEffect],
	});
	expect(duplicate.insertedEffects.map((effect) => effect.effectIndex)).toEqual(
		[1, 3],
	);
	const afterDuplicate = applyCodemodChanges(afterSecond, duplicate.changes);
	const reordered = reorderEffects({
		project: afterDuplicate,
		effects: [duplicate.insertedEffects[1], duplicate.insertedEffects[0]],
		toIndex: 0,
	});
	expect(reordered.updatedEffects.map((effect) => effect.effectIndex)).toEqual([
		1, 0,
	]);
	const afterReorder = applyCodemodChanges(afterDuplicate, reordered.changes);
	const edited = updateEffectProps({
		project: afterReorder,
		effect: reordered.updatedEffects[0],
		updates: [
			{key: 'opacity', value: 0.5, defaultValue: 1},
			{key: 'color', value: 'blue', defaultValue: 'black'},
			{key: 'opacity', value: 0.75, defaultValue: 1},
		],
	});
	expect(
		edited.results.map(({oldValueString, newValueString}) => ({
			oldValueString,
			newValueString,
		})),
	).toEqual([
		{oldValueString: '1', newValueString: '0.5'},
		{oldValueString: "'red'", newValueString: '"blue"'},
		{oldValueString: '0.5', newValueString: '0.75'},
	]);
	for (const [index, result] of edited.results.entries()) {
		const previousSource =
			index === 0
				? afterReorder.files[filePath]
				: edited.results[index - 1].output;
		expect(result.logLine).toBe(
			previousSource.slice(0, previousSource.indexOf('tint(')).split('\n')
				.length,
		);
	}

	expect(edited.results[0].output).toContain('opacity: 0.5');
	expect(edited.results[1].output).toContain("color: 'blue'");
	expect(edited.results[2].output).toContain('opacity: 0.75');
	expect(edited.results[2].output).toBe(getChangedContents(edited, filePath));
	const afterEdit = applyCodemodChanges(afterReorder, edited.changes);
	const animated = updateEffectKeyframes({
		project: afterEdit,
		effect: edited.updatedEffect,
		updates: [
			{key: 'opacity', operation: {type: 'add', frame: 0, value: 0}},
			{key: 'opacity', operation: {type: 'add', frame: 30, value: 1}},
		],
	});
	const afterAnimation = applyCodemodChanges(afterEdit, animated.changes);
	const status = getNodeProps({
		project: afterAnimation,
		node: animated.updatedEffect,
		keys: [],
		effectKeys: [['radius'], ['opacity'], ['radius'], ['opacity']],
	}).effects;
	expect(status[1]).toMatchObject({
		canUpdate: true,
		callee: 'tint',
		props: {opacity: {status: 'keyframed'}},
	});
	const deleted = deleteEffects({
		project: afterAnimation,
		effects: [
			animated.updatedEffect,
			{...animated.updatedEffect, effectIndex: 3},
		],
	});
	const afterDelete = applyCodemodChanges(afterAnimation, deleted.changes);
	expect(
		getNodeProps({
			project: afterDelete,
			node: animated.updatedEffect,
			keys: [],
			effectKeys: [['radius'], ['radius']],
		}).effects.map((effect) => (effect.canUpdate ? effect.callee : null)),
	).toEqual(['blur', 'blur']);
	expect(getChangedContents(deleted, filePath)).toContain(
		'const unrelated  =  {value:"keep"};',
	);
	expect(project.files[filePath]).not.toContain('effects=');
});

test('reject unsupported expressions and invalid edits atomically', () => {
	const project = makeProject();
	project.files[filePath] =
		'export const Video = ({timing, style}) => <div {...timing} style={style}>Hello</div>;';
	const original = {...project.files};
	const node = findNode(project, 'div');
	expect(
		getNodeProps({project, node, keys: ['from', 'style.opacity']}).props,
	).toEqual({
		from: {status: 'computed'},
		'style.opacity': {status: 'computed'},
	});
	expect(() =>
		updateNodeProps({project, node, props: {'style.opacity': 1}}),
	).toThrow('computed');
	expect(() =>
		duplicateComposition({
			project,
			compositionFile,
			compositionId: 'Demo',
			newId: 'Demo',
		}),
	).toThrow('already exists');
	expect(() =>
		updateCompositionMetadata({
			project,
			compositionFile,
			compositionId: 'Demo',
			metadata: {fps: -1},
		}),
	).toThrow('positive');
	expect(() =>
		deleteNodes({
			project,
			nodes: [node, {filePath: 'missing.tsx', nodePath: []}],
		}),
	).toThrow();
	expect(() =>
		reorderNodes({
			project,
			nodes: [node],
			target: findNode(project, 'Composition', compositionFile),
			position: 'before',
		}),
	).toThrow('same file');
	expect(project.files).toEqual(original);
});

test('addElement returns remappings usable by public discovery and targets nodes', () => {
	const project = makeProject();
	const solid = createElement({
		component: 'Solid',
		importPath: 'remotion',
		props: {width: 100, height: 100, color: 'gray'},
	});
	const inserted = addElement({
		project,
		element: createElement({
			component: 'Sequence',
			importPath: 'remotion',
			props: {from: 15},
			children: [solid],
		}),
		target: compositionTarget,
	});
	const afterInsert = applyCodemodChanges(project, inserted.changes);
	expect(
		inserted.nodePathRemappings.some(
			(entry) =>
				entry.oldNodePath === null &&
				JSON.stringify(entry.newNodePath) ===
					JSON.stringify(inserted.insertedNode.nodePath),
		),
	).toBe(true);
	expect(
		getNodeProps({
			project: afterInsert,
			node: inserted.insertedNode,
			keys: ['from'],
		}).props.from,
	).toMatchObject({status: 'static', codeValue: 15});

	const nodes = getNodes({project: afterInsert, filePath});
	const sequence = nodes.find((node) => node.tagName === 'Sequence')!;
	const div = nodes.find((node) => node.tagName === 'div')!;
	const caption = createElement({
		component: 'p',
		props: {className: 'caption', 'data-testid': 'caption'},
		children: ['Hello {world} & friends', {component: 'br'}],
	});
	const inside = addElement({
		project: afterInsert,
		element: caption,
		target: {type: 'inside', node: sequence},
	});
	expect(getChangedContents(inside, filePath)).toContain(
		`<p className="caption" data-testid="caption">`,
	);
	expect(getChangedContents(inside, filePath)).toContain(
		"{'Hello {world} & friends'}",
	);
	const afterInside = applyCodemodChanges(afterInsert, inside.changes);
	expect(
		getNodes({project: afterInside, filePath})
			.filter(
				(node) =>
					JSON.stringify(node.parentNodePath) ===
					JSON.stringify(inside.insertedNode.nodePath),
			)
			.map((node) => node.tagName),
	).toEqual(['br']);
	const before = addElement({
		project: afterInside,
		element: createElement({component: 'span', children: ['first']}),
		target: {
			type: 'before',
			node: getNodes({project: afterInside, filePath}).find(
				(node) => node.tagName === 'div',
			)!,
		},
	});
	const afterBefore = applyCodemodChanges(afterInside, before.changes);
	expect(
		getNodes({project: afterBefore, filePath}).map((node) => node.tagName),
	).toEqual(['AbsoluteFill', 'span', 'div', 'Sequence', 'Solid', 'p', 'br']);
	expect(afterBefore.files[filePath]).toContain('<span>first</span>');
	const wrapped = wrapNode({
		project: afterBefore,
		node: getNodes({project: afterBefore, filePath}).find(
			(node) => node.tagName === 'div',
		)!,
		wrapper: createElement({
			component: 'Sequence',
			importPath: 'remotion',
			props: {from: 5, name: 'Wrapped'},
		}),
	});
	expect(getChangedContents(wrapped, filePath)).toContain(
		'<Sequence from={5} name="Wrapped">',
	);
	expect(() =>
		wrapNode({
			project: afterBefore,
			node: div,
			wrapper: createElement({component: 'div', children: ['x']}),
		}),
	).toThrow('cannot have children');
	// Canvas wrappers are validated even when they reuse an existing import.
	expect(() =>
		wrapNode({
			project: afterBefore,
			node: div,
			wrapper: createElement({
				component: 'HtmlInCanvas',
				props: {width: 0, height: 0},
			}),
		}),
	).toThrow('inherits width and height');
	const conflicting = {
		rootDir: '/',
		files: {
			'svg.tsx': `import {staticFile} from './util';\nexport const Icon = () => <svg />;\n`,
		},
	};
	const escaped = addElement({
		project: conflicting,
		element: createElement({
			component: 'use',
			props: {'xlink:href': 'a"b&amp;<c>', href: staticFileValue('x.png')},
		}),
		target: {
			type: 'inside',
			node: getNodes({project: conflicting, filePath: 'svg.tsx'})[0],
		},
	});
	expect(getChangedContents(escaped, 'svg.tsx')).toContain(
		`<use xlink:href="a&quot;b&amp;amp;&lt;c&gt;" href={staticFile2('x.png')} />`,
	);
	expect(getChangedContents(escaped, 'svg.tsx')).toContain(
		"import {staticFile as staticFile2} from 'remotion';",
	);
	expect(() =>
		updateNodeProps({
			project: conflicting,
			node: getNodes({project: conflicting, filePath: 'svg.tsx'})[0],
			props: {href: staticFileValue('x.png')},
		}),
	).toThrow('already bound');
	expect(() =>
		createElement({component: 'div', importPath: 'remotion'}),
	).toThrow('uppercase');
	expect(() => createElement({component: '1Bad'})).toThrow('tag name');
	expect(() =>
		createElement({component: 'div', props: {'bad name': 1}}),
	).toThrow('prop name');
	expect(solid.withProp('width', 200).props.width).toBe(200);
	expect(solid.props.width).toBe(100);
	expect(solid.withoutProp('color').props).toEqual({width: 100, height: 100});
	expect(JSON.parse(JSON.stringify(caption))).toEqual({
		component: 'p',
		importPath: null,
		importName: null,
		props: {className: 'caption', 'data-testid': 'caption'},
		children: [
			'Hello {world} & friends',
			{
				component: 'br',
				importPath: null,
				importName: null,
				props: {},
				children: [],
			},
		],
	});
});

test('nested copies return root references and insertion preserves relative keys under a project root', () => {
	const original = {...makeProject(), rootDir: '/project'};
	const media = addElement({
		project: original,
		element: createElement({
			component: 'Sequence',
			importPath: 'remotion',
			props: {from: 0, durationInFrames: 60},
			children: [
				{
					component: 'Video',
					importPath: '@remotion/media',
					props: {src: 'https://example.com/video.mp4'},
				},
			],
		}),
		target: compositionTarget,
	});
	// The component file already declares `Video`, so the import is aliased.
	expect(getChangedContents(media, filePath)).toContain(
		"import {Video as Video2} from '@remotion/media';",
	);
	expect(getChangedContents(media, filePath)).toContain(
		'<Video2 src="https://example.com/video.mp4" />',
	);
	expect(media.insertedNode.filePath).toBe(filePath);
	const afterMedia = applyCodemodChanges(original, media.changes);
	expect(Object.keys(afterMedia.files)).toEqual(Object.keys(original.files));
	const copy = duplicateNodes({
		project: afterMedia,
		nodes: [media.insertedNode],
	});
	expect(copy.insertedNodes).toHaveLength(1);
	expect(
		copy.nodePathRemappings.filter((entry) => entry.oldNodePath === null),
	).toHaveLength(2);
	const afterCopy = applyCodemodChanges(afterMedia, copy.changes);
	const split = splitSequences({
		project: afterCopy,
		splits: [{node: copy.insertedNodes[0], frame: 30}],
	});
	expect(split.insertedNodes).toHaveLength(1);
	const afterSplit = applyCodemodChanges(afterCopy, split.changes);
	const deleted = deleteNodes({
		project: afterSplit,
		nodes: split.insertedNodes,
	});
	expect(
		getNodes({
			project: applyCodemodChanges(afterSplit, deleted.changes),
			filePath,
		}).filter((node) => node.tagName === 'Sequence'),
	).toHaveLength(2);
});

test('reject ambiguous registration roots and unsupported splitting or audio detachment', () => {
	const project = makeProject();
	project.files[compositionFile] +=
		'\nconst AnotherRoot = () => <Composition id="Other" component={Video} />;';
	expect(() =>
		addComposition({
			project,
			compositionFile,
			compositionId: 'Second',
			component: {importName: 'Title', importPath: './Title'},
			metadata: {width: 100, height: 100, fps: 30, durationInFrames: 30},
		}),
	).toThrow('single JSX component');
	const node = findNode(project, 'div');
	expect(() => splitSequences({project, splits: [{node, frame: 10}]})).toThrow(
		'Only Remotion',
	);
	expect(() => detachAudio({project, node})).toThrow('Remotion video');
});

test('node discovery and edits use original source locations with tabs and CRLF', () => {
	const project = makeProject();
	project.files[filePath] =
		'\uFEFFexport const Video = () => (\r\n\t<div style={{opacity: 1}}>Hello</div>\r\n);\r\n';
	const node = findNode(project, 'div');
	expect(node.location).toEqual({line: 2, column: 1});
	const edited = updateNodeProps({
		project,
		node,
		props: {'style.opacity': 0.25},
	});
	expect(getChangedContents(edited, filePath)).toContain('opacity: 0.25');
	expect(getChangedContents(edited, filePath).startsWith('\uFEFF')).toBe(true);
	expect(getChangedContents(edited, filePath)).toContain('\r\n');
});

test('batch structured prop edits across files and preserve edit results in request order', () => {
	const project = {
		rootDir: '/',
		files: {
			'first.tsx':
				'export const First = () => <div style={{opacity: 0.5}} title="first" />;',
			'second.tsx': 'export const Second = () => <div title="second" />;',
		},
	};
	const first = getNodes({project, filePath: 'first.tsx'})[0];
	const second = getNodes({project, filePath: 'second.tsx'})[0];
	const result = updateMultipleNodeProps({
		project,
		changes: [
			{
				node: first,
				updates: [{key: 'style.opacity', value: 1, defaultValue: 1}],
			},
			{node: second, props: {title: 'updated second'}},
			{node: first, props: {title: 'updated first'}},
		],
	});

	expect(result.changes).toHaveLength(2);
	expect(result.results[0].oldValueStrings).toEqual(['0.5']);
	expect(result.updatedNodes.map((node) => node.filePath)).toEqual([
		'first.tsx',
		'second.tsx',
		'first.tsx',
	]);
	const updated = applyCodemodChanges(project, result.changes);
	expect(
		getNodeProps({
			project: updated,
			node: result.updatedNodes[0],
			keys: ['style.opacity', 'title'],
		}).props,
	).toMatchObject({
		'style.opacity': {codeValue: undefined},
		title: {codeValue: 'updated first'},
	});
	expect(
		getNodeProps({
			project: updated,
			node: result.updatedNodes[1],
			keys: ['title'],
		}).props.title,
	).toMatchObject({codeValue: 'updated second'});
	expect(project.files['first.tsx']).toContain('opacity: 0.5');
});

test('set composition default props preserves serialized dates and enum assertions', () => {
	const input = `import {Composition} from 'remotion';
const untouched    = "keep this spacing";
export const Root = () => <Composition id="Comp" defaultProps={{mode: 'old'}} />;
`;
	const result = setCompositionDefaultProps({
		project: {rootDir: '/', files: {'Root.tsx': input}},
		compositionFile: 'Root.tsx',
		compositionId: 'Comp',
		defaultProps: {
			mode: 'fast',
			date: 'remotion-date:2026-07-29T00:00:00.000Z',
		},
		enumPaths: [['mode']],
	});
	expect(result.logLine).toBe(3);
	expect(getChangedContents(result, 'Root.tsx')).toContain(
		'const untouched    = "keep this spacing";',
	);
	expect(getChangedContents(result, 'Root.tsx')).toContain(
		"mode: 'fast' as const",
	);
	expect(getChangedContents(result, 'Root.tsx')).toMatch(
		/date: new Date\(\s*'2026-07-29T00:00:00\.000Z',?\s*\)/,
	);
});

test('default prop enum serialization shares node lookup, insertion, and spread protections', () => {
	for (const [imports, tag] of [
		["import {Composition as Comp} from 'remotion';", 'Comp'],
		["import * as R from 'remotion';", 'R.Composition'],
	]) {
		for (const enumPaths of [undefined, [], [['mode']]]) {
			const input = `${imports}\nconst untouched    = 'keep spacing';\nexport const Root = () => <${tag} id={'Target'} />;\n`;
			const original = {rootDir: '/', files: {[compositionFile]: input}};
			const inserted = setCompositionDefaultProps({
				project: original,
				compositionFile,
				compositionId: 'Target',
				defaultProps: {mode: 'fast'},
				enumPaths,
			});
			const afterInsert = applyCodemodChanges(original, inserted.changes);
			const updated = setCompositionDefaultProps({
				project: afterInsert,
				compositionFile,
				compositionId: 'Target',
				defaultProps: {mode: 'slow'},
				enumPaths,
			});
			const afterUpdate = applyCodemodChanges(afterInsert, updated.changes);
			expect(
				getNodeProps({
					project: afterUpdate,
					node: updated.updatedNode,
					keys: ['defaultProps'],
				}).props.defaultProps,
			).toMatchObject({status: 'static', codeValue: {mode: 'slow'}});
			expect(getChangedContents(updated, compositionFile)).toContain(
				"const untouched    = 'keep spacing';",
			);
			if (enumPaths?.length) {
				expect(getChangedContents(updated, compositionFile)).toContain(
					"mode: 'slow' as const",
				);
			}

			expect(original.files[compositionFile]).toBe(input);

			for (const attributes of [
				"defaultProps={{...defaults}} id={'Target'}",
				"{...props} id={'Target'}",
				"defaultProps={{mode: 'old'}} {...props} id={'Target'}",
			]) {
				const unsafeInput = `${imports}\nexport const Root = () => <${tag} ${attributes} />;\n`;
				const project = {rootDir: '/', files: {[compositionFile]: unsafeInput}};
				expect(() =>
					setCompositionDefaultProps({
						project,
						compositionFile,
						compositionId: 'Target',
						defaultProps: {mode: 'fast'},
						enumPaths,
					}),
				).toThrow('computed');
				expect(project.files[compositionFile]).toBe(unsafeInput);
			}
		}
	}
});
