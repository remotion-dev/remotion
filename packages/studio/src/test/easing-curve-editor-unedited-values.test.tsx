import {afterEach, expect, mock, test} from 'bun:test';
import {act, cleanup, fireEvent, render, within} from '@testing-library/react';
import {EasingCurveEditor} from '../components/Timeline/EasingEditorModal';
import type {TimelineEasingValue} from '../components/Timeline/update-selected-easing';
import {StudioServerConnectionCtx} from '../helpers/client-id';

afterEach(cleanup);

const connection = {
	previewServerState: {type: 'connected', clientId: 'test'} as const,
	configFileChangeRevision: 0,
	restartRequired: false,
	subscribeToEvent: () => () => undefined,
};

const renderEditor = (initialEasing: TimelineEasingValue) => {
	const commitEasing = mock((_easing: TimelineEasingValue) => undefined);
	const view = render(
		<StudioServerConnectionCtx.Provider value={connection}>
			<EasingCurveEditor
				initialEasing={initialEasing}
				graphLabels={null}
				renderHeader={null}
				applyLiveEasing={() => undefined}
				commitEasing={commitEasing}
				cancelPreview={() => undefined}
			/>
		</StudioServerConnectionCtx.Provider>,
	);
	const handleTops = () =>
		[1, 2].map(
			(handle) =>
				(
					within(view.container).getByLabelText(
						`Bézier control point ${handle}`,
					) as unknown as SVGElement
				).style.top,
		);
	return {view, commitEasing, handleTops};
};

test('typing one bezier value keeps the other values outside the graph as written', async () => {
	const edge = renderEditor({type: 'bezier', x1: 0.2, y1: -2, x2: 0.8, y2: 3});
	const edgeTops = edge.handleTops();
	edge.view.unmount();

	const {view, commitEasing, handleTops} = renderEditor({
		type: 'bezier',
		x1: 0.2,
		y1: -4,
		x2: 0.8,
		y2: 5,
	});
	expect(view.getByRole('button', {name: 'Y1: -4'})).toBeTruthy();
	expect(view.getByRole('button', {name: 'Y2: 5'})).toBeTruthy();
	expect(handleTops()).toEqual(edgeTops);

	fireEvent.click(view.getByRole('button', {name: 'X1: 0.2'}));
	await act(async () => {});
	const input = view.getByRole('textbox', {name: 'X1'});
	fireEvent.change(input, {target: {value: '0.3'}});
	fireEvent.keyDown(input, {key: 'Enter'});
	await act(async () => {});

	expect(commitEasing).toHaveBeenLastCalledWith({
		type: 'bezier',
		x1: 0.3,
		y1: -4,
		x2: 0.8,
		y2: 5,
	});
});

test('confirming an unchanged bezier value outside the graph keeps it, an edited one is clamped', async () => {
	const {view, commitEasing} = renderEditor({
		type: 'bezier',
		x1: 0.2,
		y1: -4,
		x2: 0.8,
		y2: 5,
	});

	fireEvent.click(view.getByRole('button', {name: 'Y1: -4'}));
	await act(async () => {});
	fireEvent.keyDown(view.getByRole('textbox', {name: 'Y1'}), {key: 'Enter'});
	await act(async () => {});
	expect(view.queryByRole('textbox', {name: 'Y1'})).toBeNull();

	fireEvent.click(view.getByRole('button', {name: 'Y2: 5'}));
	await act(async () => {});
	const input = view.getByRole('textbox', {name: 'Y2'});
	fireEvent.keyDown(input, {key: 'ArrowUp'});
	fireEvent.keyDown(input, {key: 'Enter'});
	await act(async () => {});

	expect(view.queryByRole('textbox', {name: 'Y2'})).toBeNull();
	expect(commitEasing).toHaveBeenLastCalledWith({
		type: 'bezier',
		x1: 0.2,
		y1: -4,
		x2: 0.8,
		y2: 5,
	});

	fireEvent.click(view.getByRole('button', {name: 'Y2: 5'}));
	await act(async () => {});
	const y2Input = view.getByRole('textbox', {name: 'Y2'});
	fireEvent.keyDown(y2Input, {key: 'ArrowDown'});
	fireEvent.keyDown(y2Input, {key: 'Enter'});
	await act(async () => {});

	fireEvent.click(view.getByRole('button', {name: 'Y1: -4'}));
	await act(async () => {});
	const y1Input = view.getByRole('textbox', {name: 'Y1'});
	fireEvent.keyDown(y1Input, {key: 'ArrowUp'});
	fireEvent.keyDown(y1Input, {key: 'Enter'});
	await act(async () => {});

	expect(view.getByRole('button', {name: 'Y1: -2'})).toBeTruthy();
	expect(view.getByRole('button', {name: 'Y2: 3'})).toBeTruthy();
	expect(commitEasing).toHaveBeenLastCalledWith({
		type: 'bezier',
		x1: 0.2,
		y1: -2,
		x2: 0.8,
		y2: 3,
	});
});
