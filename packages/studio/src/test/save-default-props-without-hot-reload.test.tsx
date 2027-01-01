import {afterEach, expect, test} from 'bun:test';
import type {
	EventSourceEvent,
	UpdateDefaultPropsRequest,
} from '@remotion/studio-shared';
import {act, cleanup, render, waitFor} from '@testing-library/react';
import {Composition, Internals} from 'remotion';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import {z} from 'zod';
import {saveDefaultProps} from '../api/save-default-props';
import {ObserveDefaultProps} from '../components/ObserveDefaultPropsContext';
import {StudioServerConnectionCtx} from '../helpers/client-id';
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
	let answerSubscribe: (props: Record<string, unknown>) => void = () => {
		throw new Error('Not subscribed');
	};

	window.remotion_browserStudio = makeBrowserStudioOperations({
		updateDefaultProps: (request) => {
			requests.push(request);
			return Promise.resolve(
				saveSucceeds
					? {success: true, nodePathMutation: null}
					: {success: false, reason: 'Rejected', stack: ''},
			);
		},
		subscribeToDefaultProps: () =>
			new Promise((resolve) => {
				answerSubscribe = (props) =>
					resolve({canUpdate: true, currentDefaultProps: props});
			}),
		unsubscribeFromDefaultProps: () => Promise.resolve(undefined),
	});
	const listeners = new Set<(event: EventSourceEvent) => void>();
	const connection = {
		previewServerState: {type: 'connected', clientId: 'test'} as const,
		configFileChangeRevision: 0,
		restartRequired: false,
		subscribeToEvent: (
			type: EventSourceEvent['type'],
			listener: (event: EventSourceEvent) => void,
		) => {
			if (type === 'default-props-updatable-changed') listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};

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
			<StudioServerConnectionCtx.Provider value={connection}>
				<Internals.EditorPropsContext.Provider
					value={{props: {}, updateProps: () => undefined}}
				>
					<Internals.CompositionManagerProvider
						currentCompositionMetadata={null}
						initialCanvasContent={null}
						initialCompositions={[]}
						onlyRenderComposition={null}
					>
						<ObserveDefaultProps compositionId={id} readOnlyStudio={false}>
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
						</ObserveDefaultProps>
					</Internals.CompositionManagerProvider>
				</Internals.EditorPropsContext.Provider>
			</StudioServerConnectionCtx.Provider>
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
		answerSubscribe: async (props: Record<string, unknown>) => {
			await act(async () => {
				answerSubscribe(props);
				await Promise.resolve();
			});
		},
		fileChanged: (props: Record<string, unknown>) => {
			act(() => {
				for (const listener of listeners) {
					listener({
						type: 'default-props-updatable-changed',
						compositionId: id,
						result: {canUpdate: true, currentDefaultProps: props},
					});
				}
			});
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

test('saveDefaultProps() keeps a file reverted to the props in code', async () => {
	const comp = await renderComposition('Reverted');
	await comp.save({title: 'World'});
	comp.fileChanged({title: 'World', color: 'blue'});
	comp.fileChanged({title: 'Hello', color: 'blue'});
	await comp.save({color: 'red'});

	expect(comp.lastWritten()).toEqual({title: 'Hello', color: 'red'});
});

test('saveDefaultProps() ignores file contents read before the last save', async () => {
	const comp = await renderComposition('LateSubscribe');
	await comp.save({title: 'World'});
	await comp.answerSubscribe({title: 'Hello', color: 'blue'});
	await comp.save({color: 'red'});

	expect(comp.lastWritten()).toEqual({title: 'World', color: 'red'});
});
