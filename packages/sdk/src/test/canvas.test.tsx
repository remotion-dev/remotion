import {afterEach, expect, test} from 'bun:test';
import {Player} from '@remotion/player';
import {act, cleanup, fireEvent, render, waitFor} from '@testing-library/react';
import React, {useRef} from 'react';
import {
	Interactive,
	Sequence,
	type CanUpdateSequencePropSource,
} from 'remotion';
import {
	Canvas,
	connectEditorController,
	createEditorController,
	getEditorSequenceNodePathInfo,
	type EditorSequencePropChange,
	type SequenceNodePathInfo,
} from '../index';
import {getEditorSequenceSelectionKey} from '../selection';

afterEach(() => {
	cleanup();
});

const Composition: React.FC<{
	readonly showNestedSequence: boolean;
}> = ({showNestedSequence}) => {
	return (
		<Sequence name="Parent" from={0} durationInFrames={80} layout="none">
			{showNestedSequence ? (
				<Sequence name="Child" from={5} durationInFrames={40} layout="none">
					<div />
				</Sequence>
			) : null}
		</Sequence>
	);
};

test('publishes the live layers from the Player composition', async () => {
	const controller = createEditorController();
	let updates = 0;
	const unsubscribe = controller.layers.subscribe(() => {
		updates++;
	});

	const view = render(
		<Canvas controller={controller}>
			<Player
				component={Composition}
				inputProps={{showNestedSequence: false}}
				durationInFrames={100}
				compositionWidth={1920}
				compositionHeight={1080}
				fps={30}
				initialFrame={10}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	await waitFor(() => {
		expect(
			controller.layers
				.getSnapshot()
				.map((track) => track.sequence.displayName),
		).toEqual(['Parent']);
	});

	view.rerender(
		<Canvas controller={controller}>
			<Player
				component={Composition}
				inputProps={{showNestedSequence: true}}
				durationInFrames={100}
				compositionWidth={1920}
				compositionHeight={1080}
				fps={30}
				initialFrame={10}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	await waitFor(() => {
		const tracks = controller.layers.getSnapshot();
		expect(tracks.map((track) => track.sequence.displayName)).toEqual([
			'Parent',
			'Child',
		]);
		expect(tracks.map((track) => track.depth)).toEqual([0, 1]);
	});

	expect(updates).toBeGreaterThan(0);
	unsubscribe();
	view.unmount();
	expect(controller.layers.getSnapshot()).toEqual([]);
});

test('the arrow keys move the selected layers that can be moved', async () => {
	const controller = createEditorController();
	const commits: (readonly EditorSequencePropChange[])[] = [];
	const statuses: Record<string, CanUpdateSequencePropSource> = {
		Static: {
			status: 'static',
			codeValue: '10px 20px',
			keyframeDisplayOffsetAdjustment: null,
		},
	};
	const getName = (nodePathInfo: SequenceNodePathInfo) =>
		String(nodePathInfo.sequenceSubscriptionKey.nodePath[0]);
	const Layers = () => (
		<>
			<Interactive.Div name="Static" style={{translate: '10px 20px'}} />
			<Interactive.Div name="No status" style={{translate: '10px 20px'}} />
			<Interactive.Div name="Unregistered" style={{translate: '10px 20px'}} />
		</>
	);
	const getView = (withStatuses: boolean) => (
		<Canvas
			controller={controller}
			onChangeCommitted={(changes) => commits.push(changes)}
			getSequencePropStatuses={
				withStatuses
					? (nodePathInfo) => {
							const status = statuses[getName(nodePathInfo)];
							return status ? {'style.translate': status} : null;
						}
					: undefined
			}
		>
			<Player
				component={Layers}
				durationInFrames={100}
				compositionWidth={1920}
				compositionHeight={1080}
				fps={30}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>
	);
	const view = render(getView(true));
	await waitFor(() => expect(controller.layers.getSnapshot()).toHaveLength(3));
	act(() => {
		controller.setSequenceNodePaths(
			Object.fromEntries(
				controller.layers.getSnapshot().flatMap(({sequence}) =>
					sequence.displayName === 'Unregistered'
						? []
						: [
								[
									sequence.controls!.overrideId,
									{
										absolutePath: '/Comp.tsx',
										nodePath: [sequence.displayName],
										sequenceKeys: [],
										effectKeys: [],
										videoConfigValues: null,
									},
								],
							],
				),
			),
		);
		controller.selection.setSnapshot({
			selectedItems: controller.layers.getSnapshot().map((track) => ({
				type: 'sequence' as const,
				nodePathInfo: getEditorSequenceNodePathInfo(track),
			})),
			anchor: null,
		});
	});

	const overlay = view.getByRole('group', {name: 'Canvas selection'});
	const nudge = () => {
		fireEvent.keyDown(overlay, {key: 'ArrowRight'});
		fireEvent.keyDown(overlay, {key: 'ArrowRight'});
		fireEvent.keyUp(overlay, {key: 'ArrowRight'});
		return commits
			.at(-1)!
			.map(({nodePathInfo, value}) => [getName(nodePathInfo), value]);
	};

	expect(nudge()).toEqual([['Static', '12px 20px']]);
	for (const {nodePathInfo} of controller.layers.getSnapshot()) {
		if (nodePathInfo !== null) {
			act(() => controller.optimisticValues.clear(nodePathInfo));
		}
	}

	// The application may seek with the arrow keys. It does not get them if the
	// position is computed or in percent, but it gets them without a position.
	statuses.Static = {status: 'computed'};
	expect(fireEvent.keyDown(overlay, {key: 'ArrowRight'})).toBe(false);
	statuses.Static = {
		status: 'static',
		codeValue: '10% 20px',
		keyframeDisplayOffsetAdjustment: null,
	};
	expect(fireEvent.keyDown(overlay, {key: 'ArrowRight'})).toBe(false);
	delete statuses.Static;
	expect(fireEvent.keyDown(overlay, {key: 'ArrowRight'})).toBe(true);
	expect(commits).toHaveLength(1);

	// Without statuses, the mounted values are moved. A layer without a
	// registered source stays where it is.
	view.rerender(getView(false));
	expect(nudge()).toEqual([
		['Static', '12px 20px'],
		['No status', '12px 20px'],
	]);
	expect(commits).toHaveLength(2);
});

test('a drag on the canvas reports a move only if it is released', async () => {
	// happy-dom has no layout. Every element measures 100 x 50, and the outlines
	// are 10 high and between these edges.
	const layerEdges: Record<string, [number, number]> = {
		Computed: [0, 20],
		Percent: [60, 90],
		Static: [0, 20],
	};
	const restore = (
		[
			[
				Element.prototype,
				'getBoundingClientRect',
				() => new DOMRect(0, 0, 100, 50),
			],
			[
				Element.prototype,
				'getBoxQuads',
				function (this: Element) {
					const [left, right] = layerEdges[this.id];
					return [
						{
							p1: {x: left, y: 0},
							p2: {x: right, y: 0},
							p3: {x: right, y: 10},
							p4: {x: left, y: 10},
						},
					];
				},
			],
			[SVGElement.prototype, 'getBBox', () => new DOMRect(0, 0, 100, 50)],
			[SVGElement.prototype, 'createSVGPoint', () => ({x: 0, y: 0})],
			[SVGElement.prototype, 'isPointInFill', () => false],
			[SVGElement.prototype, 'isPointInStroke', () => false],
		] as const
	).map(([prototype, key, value]) => {
		const original = Object.getOwnPropertyDescriptor(prototype, key);
		Object.defineProperty(prototype, key, {configurable: true, value});
		return () => {
			Reflect.deleteProperty(prototype, key);
			if (original) {
				Object.defineProperty(prototype, key, original);
			}
		};
	});
	try {
		const controller = createEditorController();
		const commits: unknown[][] = [];
		const Layer = ({name}: {readonly name: string}) => {
			const ref = useRef<HTMLDivElement>(null);
			return (
				<Sequence name={name} refForOutline={ref}>
					<div
						ref={ref}
						id={name}
						style={{width: 30, height: 10, boxSizing: 'border-box'}}
					/>
				</Sequence>
			);
		};

		const Layers = () => (
			<>
				<Layer name="Computed" />
				<Layer name="Percent" />
				<Layer name="Static" />
			</>
		);
		const getName = ({sequenceSubscriptionKey}: SequenceNodePathInfo) =>
			String(sequenceSubscriptionKey.nodePath[0]);
		const getView = (interaction: 'select' | 'interact') => (
			<Canvas
				controller={controller}
				interaction={interaction}
				onChangeCommitted={(changes) =>
					commits.push(
						changes.map(({nodePathInfo, value}) => [
							getName(nodePathInfo),
							value,
						]),
					)
				}
				getSequencePropStatuses={(nodePathInfo) => ({
					'style.translate':
						getName(nodePathInfo) === 'Computed'
							? {status: 'computed'}
							: {
									status: 'static',
									codeValue:
										getName(nodePathInfo) === 'Percent' ? '10% 0px' : '0px 0px',
									keyframeDisplayOffsetAdjustment: null,
								},
				})}
			>
				<Player
					component={Layers}
					durationInFrames={100}
					compositionWidth={100}
					compositionHeight={50}
					fps={30}
					numberOfSharedAudioTags={0}
					initiallyMuted
					acknowledgeRemotionLicense
				/>
			</Canvas>
		);
		const view = render(getView('select'));
		await waitFor(() =>
			expect(controller.layers.getSnapshot()).toHaveLength(3),
		);
		act(() =>
			controller.setSequenceNodePaths(
				Object.fromEntries(
					controller.layers.getSnapshot().map(({sequence}) => [
						sequence.controls!.overrideId,
						{
							absolutePath: '/Comp.tsx',
							nodePath: [sequence.displayName],
							sequenceKeys: [],
							effectKeys: [],
							videoConfigValues: null,
						},
					]),
				),
			),
		);
		const items = controller.layers.getSnapshot().map((track) => ({
			type: 'sequence' as const,
			nodePathInfo: getEditorSequenceNodePathInfo(track),
		}));
		act(() =>
			controller.selection.setSnapshot({selectedItems: items, anchor: null}),
		);
		// Presses the layer and moves the pointer. Ctrl turns snapping off.
		const drag = async (name: string, distance = 30, ctrlKey = true) => {
			const {nodePathInfo} = items.find(
				(item) => getName(item.nodePathInfo) === name,
			)!;
			const outlineKey = getEditorSequenceSelectionKey(nodePathInfo);
			const outline = await waitFor(() => {
				const element = Array.from(document.querySelectorAll('polygon')).find(
					(polygon) =>
						polygon.getAttribute('data-remotion-canvas-outline-key') ===
						outlineKey,
				);
				expect(element).toBeDefined();
				return element!;
			});
			const fire = (type: string, target: EventTarget, clientX: number) =>
				act(() => {
					target.dispatchEvent(
						Object.assign(new Event(type, {bubbles: true}), {
							button: 0,
							buttons: 1,
							pointerId: 1,
							clientX,
							clientY: 0,
							ctrlKey: ctrlKey && type === 'pointermove',
						}),
					);
				});
			fire('pointerdown', outline, 0);
			fire('pointermove', window, distance);
			return {
				move: (nextDistance: number) =>
					fire('pointermove', window, nextDistance),
				release: () => fire('pointerup', window, distance),
			};
		};

		// A selected layer that cannot be moved does not move the others.
		(await drag('Computed')).release();
		expect(commits).toEqual([]);

		const escaped = await drag('Static');
		act(() => {
			fireEvent.keyDown(window, {key: 'Escape'});
		});
		escaped.release();
		expect(controller.selection.getSnapshot().selectedItems).toHaveLength(3);

		const unmounted = await drag('Static');
		view.rerender(getView('interact'));
		unmounted.release();
		expect(commits).toEqual([]);

		view.rerender(getView('select'));
		(await drag('Static')).release();
		expect(commits).toEqual([
			[
				['Percent', '110% 0px'],
				['Static', '30px 0px'],
			],
		]);

		// Until the source contains this move, cancelling another drag returns
		// the layer to 30.
		const clearOptimisticValues = () => {
			for (const {nodePathInfo} of items) {
				controller.optimisticValues.clear(nodePathInfo);
			}
		};

		const cancelled = await drag('Static');
		act(() => {
			fireEvent.keyDown(window, {key: 'Escape'});
		});
		cancelled.release();
		(await drag('Static')).release();
		expect(commits.at(-1)).toEqual([
			['Percent', '210% 0px'],
			['Static', '60px 0px'],
		]);

		// A value that was cleared during the drag does not come back.
		const updated = await drag('Static', 5);
		act(clearOptimisticValues);
		updated.move(30);
		act(() => {
			fireEvent.keyDown(window, {key: 'Escape'});
		});
		updated.release();
		(await drag('Static')).release();
		expect(commits.at(-1)).toEqual([
			['Percent', '110% 0px'],
			['Static', '30px 0px'],
		]);
		act(clearOptimisticValues);

		(await drag('Percent', 15, false)).release();
		expect(commits.at(-1)).toEqual([
			['Percent', '43.333333% 0px'],
			['Static', '10px 0px'],
		]);
	} finally {
		for (const restoreProperty of restore) {
			restoreProperty();
		}
	}
});

test('a detached editor sees the same nested ramp and repeated source frames as the preview', async () => {
	const preview = createEditorController();
	const editor = createEditorController();
	const {port1, port2} = new MessageChannel();
	const editorConnection = connectEditorController({
		controller: editor,
		port: port1,
		side: 'editor',
	});
	const previewConnection = connectEditorController({
		controller: preview,
		port: port2,
		side: 'preview',
	});
	const Ramps = () => (
		<Sequence
			name="Parent"
			durationInFrames={8}
			loop
			playbackRate={(frame) => (frame < 2 ? 1 : 2)}
			layout="none"
		>
			<Sequence
				name="Child"
				from={2}
				durationInFrames={16}
				playbackRate={(frame) => (frame < 2 ? 0.5 : 1)}
				layout="none"
			>
				<div />
			</Sequence>
		</Sequence>
	);
	try {
		render(
			<Canvas controller={preview}>
				<Player
					component={Ramps}
					durationInFrames={20}
					compositionWidth={1920}
					compositionHeight={1080}
					fps={30}
					initialFrame={3}
					numberOfSharedAudioTags={0}
					initiallyMuted
					acknowledgeRemotionLicense
				/>
			</Canvas>,
		);
		await waitFor(() => expect(editor.layers.getSnapshot()).toHaveLength(2));
		for (const controller of [preview, editor]) {
			const [parent, child] = controller.layers.getSnapshot();
			expect(parent.sequence.timelineClock!.sourceAt(5)).toBe(0);
			expect(child.sequence.from).toBe(2);
			const clock = child.sequence.timelineClock!;
			expect(clock.sourceAt(1)).toBe(1);
			expect(clock.sourceAt(2)).toBe(3);
			expect(clock.sourceAt(5)).toBe(0);
			expect(clock.sourceAt(6)).toBe(1);
		}
	} finally {
		previewConnection.disconnect();
		editorConnection.disconnect();
		port1.close();
		port2.close();
	}
});
