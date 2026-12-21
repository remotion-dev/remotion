import {afterEach, expect, test} from 'bun:test';
import type {UpdateDefaultPropsRequest} from '@remotion/studio-shared';
import {cleanup, render, waitFor} from '@testing-library/react';
import {Composition, Internals} from 'remotion';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import {z} from 'zod';
import {saveDefaultProps} from '../api/save-default-props';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

const originalIsStudio = window.remotion_isStudio;

afterEach(() => {
	cleanup();
	window.remotion_isStudio = originalIsStudio;
	Reflect.deleteProperty(window, 'remotion_browserStudio');
});

const renderComposition = async (id: string) => {
	window.remotion_isStudio = true;
	const requests: UpdateDefaultPropsRequest[] = [];
	let saveSucceeds = true;
	window.remotion_browserStudio = makeBrowserStudioOperations({
		updateDefaultProps: (request) => {
			requests.push(request);
			return Promise.resolve(
				saveSucceeds
					? {success: true}
					: {success: false, reason: 'Rejected', stack: ''},
			);
		},
	});

	const tree = (title: string) => (
		<Internals.RemotionEnvironmentContext.Provider
			value={{
				isClientSideRendering: false,
				isPlayer: false,
				isReadOnlyStudio: false,
				isRendering: false,
				isStudio: true,
			}}
		>
			<Internals.CompositionManagerProvider
				currentCompositionMetadata={null}
				initialCanvasContent={null}
				initialCompositions={[]}
				onlyRenderComposition={null}
			>
				<Composition
					id={id}
					component={() => null}
					durationInFrames={30}
					fps={30}
					width={100}
					height={100}
					schema={z.object({title: z.string(), color: z.string()})}
					defaultProps={{title, color: 'blue'}}
				/>
			</Internals.CompositionManagerProvider>
		</Internals.RemotionEnvironmentContext.Provider>
	);

	const {rerender} = render(tree('Hello'));
	await waitFor(() => {
		expect(Internals.compositionsRef.current?.getCompositions()).toHaveLength(
			1,
		);
	});

	return {
		save: (newProps: Record<string, unknown>) =>
			saveDefaultProps({
				compositionId: id,
				defaultProps: ({savedDefaultProps}) => ({
					...savedDefaultProps,
					...newProps,
				}),
			}),
		lastWritten: () =>
			JSON.parse(requests[requests.length - 1].defaultProps) as unknown,
		failSaves: () => {
			saveSucceeds = false;
		},
		succeedSaves: () => {
			saveSucceeds = true;
		},
		hotReload: async (title: string) => {
			rerender(tree(title));
			await waitFor(() => {
				expect(
					Internals.compositionsRef.current?.getCompositions()[0].defaultProps,
				).toEqual({title, color: 'blue'});
			});
		},
	};
};

test('saveDefaultProps() keeps a prop saved before without a hot reload', async () => {
	const comp = await renderComposition('Saved');
	await comp.save({title: 'World'});
	await comp.save({color: 'red'});

	expect(comp.lastWritten()).toEqual({title: 'World', color: 'red'});
});

test('saveDefaultProps() keeps a change made to the file after the last save', async () => {
	const comp = await renderComposition('HandEdit');
	await comp.save({title: 'World'});
	await comp.hotReload('Code');
	await comp.save({color: 'red'});

	expect(comp.lastWritten()).toEqual({title: 'Code', color: 'red'});
});

test('saveDefaultProps() does not write a value whose save failed', async () => {
	const comp = await renderComposition('Failed');
	comp.failSaves();
	await expect(comp.save({title: 'World'})).rejects.toThrow('Rejected');
	comp.succeedSaves();
	await comp.save({color: 'red'});

	expect(comp.lastWritten()).toEqual({title: 'Hello', color: 'red'});
});
