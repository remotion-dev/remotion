import {afterEach, expect, test} from 'bun:test';
import {Player} from '@remotion/player';
import {cleanup, render, waitFor} from '@testing-library/react';
import React from 'react';
import {Sequence} from 'remotion';
import {
	Canvas,
	connectEditorController,
	createEditorController,
} from '../index';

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
