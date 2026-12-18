import {afterEach, beforeEach, expect, mock, test} from 'bun:test';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import type {_InternalTypes} from 'remotion';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import {z} from 'zod';
import {ZodProvider} from '../components/get-zod-if-possible';
import {CompositionDefaultPropsSection} from '../components/InspectorPanel/CompositionInspector';
import {ObserveDefaultPropsContext} from '../components/ObserveDefaultPropsContext';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {SetSelectedModalContext} from '../state/modals';

const originalInputProps = window.remotion_inputProps;
const originalIsStudio = window.remotion_isStudio;
const originalStaticBase = window.remotion_staticBase;
const originalStaticFiles = window.remotion_staticFiles;

beforeEach(() => {
	window.remotion_inputProps = JSON.stringify({title: 'Hello'});
	window.remotion_isStudio = true;
	window.remotion_staticBase = '/testbed/';
	window.remotion_staticFiles = [];
});

afterEach(() => {
	cleanup();
	window.remotion_inputProps = originalInputProps;
	window.remotion_isStudio = originalIsStudio;
	window.remotion_staticBase = originalStaticBase;
	window.remotion_staticFiles = originalStaticFiles;
});

test('shows invalid empty defaults and keeps computed defaults read-only independently of JSON warnings', async () => {
	const schema = z.object({
		title: z.string(),
		align: z.enum(['left', 'right']),
		layers: z.array(z.object({size: z.number(), visible: z.boolean()})),
	});
	const composition = {
		calculateMetadata: null,
		component: () => null,
		defaultProps: {},
		durationInFrames: 30,
		folderName: null,
		fps: 30,
		height: 1080,
		id: 'invalid-default-props',
		order: 0,
		parentFolderName: null,
		schema,
		stack: null,
		width: 1920,
	} as unknown as _InternalTypes['AnyComposition'];

	const setDefaultProps = mock(() => undefined);
	const setSelectedModal = mock(() => undefined);
	const editor = (
		cannotSaveReason: string | null,
		defaultProps: Record<string, unknown>,
	) => (
		<StudioServerConnectionCtx.Provider
			value={{
				previewServerState: {type: 'connected', clientId: 'test'},
				configFileChangeRevision: 0,
				restartRequired: false,
				subscribeToEvent: () => () => undefined,
			}}
		>
			<ZodProvider>
				<SetSelectedModalContext.Provider value={{setSelectedModal}}>
					<ObserveDefaultPropsContext.Provider value={cannotSaveReason}>
						<CompositionDefaultPropsSection
							composition={{...composition, defaultProps}}
							currentDefaultProps={defaultProps}
							setDefaultProps={setDefaultProps}
							readOnlyStudio={false}
						/>
					</ObserveDefaultPropsContext.Provider>
				</SetSelectedModalContext.Provider>
			</ZodProvider>
		</StudioServerConnectionCtx.Provider>
	);
	const {rerender} = render(editor(null, {}));

	expect(await screen.findByText(/is not valid:/)).toBeTruthy();
	expect(screen.getByText('title')).toBeTruthy();
	expect(screen.queryByText('Editing here is disabled')).toBeNull();

	const props = {
		title: 'Computed',
		align: 'left',
		layers: [{size: 24, visible: true}],
	};
	const reason =
		'defaultProps references “defaults”. Define the object inline.';
	rerender(editor(reason, props));
	expect(screen.getByText('Editing here is disabled')).toBeTruthy();
	fireEvent.click(screen.getByRole('button', {name: 'Fix'}));
	expect(setSelectedModal).toHaveBeenCalledWith({
		type: 'fix-computed-default-props',
		compositionId: composition.id,
		reason,
		location: null,
	});
	expect(screen.queryByRole('button', {name: '1'})).toBeNull();
	const title = screen.getByRole<HTMLInputElement>('textbox', {name: 'title'});
	expect(title.readOnly).toBe(true);
	expect(title.value).toBe(props.title);
	expect(screen.getByDisplayValue<HTMLInputElement>('left').readOnly).toBe(
		true,
	);
	expect(screen.getByDisplayValue<HTMLInputElement>('24').readOnly).toBe(true);
	expect(screen.getByRole<HTMLInputElement>('checkbox').disabled).toBe(true);
	expect(screen.queryByRole('button', {name: 'Remove'})).toBeNull();

	fireEvent.click(screen.getByRole('button', {name: 'JSON'}));
	const jsonEditor = () =>
		screen.getByRole<HTMLTextAreaElement>('textbox', {
			name: 'Input props JSON',
		});
	const json = jsonEditor();
	expect(json.readOnly).toBe(true);
	expect(JSON.parse(json.value)).toEqual(props);
	expect(screen.queryByRole('button', {name: 'Reset'})).toBeNull();
	expect(screen.queryByRole('button', {name: 'Format'})).toBeNull();
	fireEvent.blur(json);
	expect(setDefaultProps).not.toHaveBeenCalled();
	expect(screen.getByText(/passed using --props/)).toBeTruthy();
	fireEvent.click(screen.getByRole('button', {name: '1'}));
	expect(screen.queryByText(/passed using --props/)).toBeNull();
	expect(screen.getByText('Editing here is disabled')).toBeTruthy();
	fireEvent.click(screen.getByRole('button', {name: '1'}));
	expect(screen.getByText(/passed using --props/)).toBeTruthy();
	fireEvent.click(screen.getByRole('button', {name: 'Schema'}));
	expect(screen.queryByText(/passed using --props/)).toBeNull();
	expect(screen.queryByRole('button', {name: '1'})).toBeNull();
	expect(screen.getByText('Editing here is disabled')).toBeTruthy();

	rerender(editor(null, props));
	expect(screen.queryByText('Editing here is disabled')).toBeNull();
	const editableTitle = screen.getByRole<HTMLInputElement>('textbox', {
		name: 'title',
	});
	expect(editableTitle.readOnly).toBe(false);
	expect(screen.getByRole<HTMLInputElement>('checkbox').disabled).toBe(false);
	expect(screen.getByRole('button', {name: 'left'})).toBeTruthy();
	expect(screen.getByRole('button', {name: 'Remove'})).toBeTruthy();
	fireEvent.change(editableTitle, {target: {value: 'Updated'}});
	expect(setDefaultProps).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByRole('button', {name: 'JSON'}));
	expect(jsonEditor().readOnly).toBe(false);
	expect(screen.getByRole('button', {name: 'Format'})).toBeTruthy();
});
