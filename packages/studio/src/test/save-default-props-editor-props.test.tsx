import {afterEach, expect, test} from 'bun:test';
import type {UpdateDefaultPropsRequest} from '@remotion/studio-shared';
import {act, cleanup, render, waitFor} from '@testing-library/react';
import type {ContextType} from 'react';
import {useContext} from 'react';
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

test('saveDefaultProps() keeps a prop that was just edited in the inspector', async () => {
	window.remotion_isStudio = true;
	const requests: UpdateDefaultPropsRequest[] = [];
	window.remotion_browserStudio = makeBrowserStudioOperations({
		updateDefaultProps: (request) => {
			requests.push(request);
			return Promise.resolve({success: true});
		},
	});

	let editorProps: ContextType<typeof Internals.EditorPropsContext> | null =
		null;
	const CaptureEditorProps = () => {
		editorProps = useContext(Internals.EditorPropsContext);
		return null;
	};

	render(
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
				<Internals.EditorPropsProvider>
					<Composition
						id="Card"
						component={() => null}
						durationInFrames={30}
						fps={30}
						width={100}
						height={100}
						schema={z.object({title: z.string(), color: z.string()})}
						defaultProps={{title: 'Hello', color: 'blue'}}
					/>
					<CaptureEditorProps />
				</Internals.EditorPropsProvider>
			</Internals.CompositionManagerProvider>
		</Internals.RemotionEnvironmentContext.Provider>,
	);

	await waitFor(() => {
		expect(Internals.compositionsRef.current?.getCompositions()).toHaveLength(
			1,
		);
	});

	// The inspector saves the edit and updates the editor props. The Studio
	// server does not hot-reload the file afterwards, so the composition
	// keeps the defaultProps from code.
	act(() => {
		editorProps!.updateProps({
			id: 'Card',
			defaultProps: {title: 'Hello', color: 'blue'},
			newProps: {title: 'World', color: 'blue'},
		});
	});

	await saveDefaultProps({
		compositionId: 'Card',
		defaultProps: ({savedDefaultProps}) => ({
			...savedDefaultProps,
			color: 'red',
		}),
	});

	expect(requests).toHaveLength(1);
	expect(JSON.parse(requests[0].defaultProps)).toEqual({
		title: 'World',
		color: 'red',
	});
});
