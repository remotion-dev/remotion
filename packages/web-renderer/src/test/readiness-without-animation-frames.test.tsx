import {useContext, useEffect, useState} from 'react';
import {Internals, useDelayRender, type DelayRenderScope} from 'remotion';
import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';

// Hidden tabs stop requestAnimationFrame. Readiness must still settle.
beforeEach(() => {
	vi.stubGlobal('requestAnimationFrame', () => 0);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const settlesWithin = <T,>(promise: Promise<T>, ms: number) =>
	Promise.race([
		promise.then(
			(value) => ({status: 'resolved' as const, value}),
			(error: Error) => ({status: 'rejected' as const, error}),
		),
		new Promise<{status: 'pending'}>((resolve) => {
			setTimeout(() => resolve({status: 'pending'}), ms);
		}),
	]);

const ContinuesAfterDelay: React.FC = () => {
	const {delayRender, continueRender} = useDelayRender();
	const [handle] = useState(() => delayRender('waiting for data'));

	useEffect(() => {
		const timeout = setTimeout(() => continueRender(handle), 50);
		return () => clearTimeout(timeout);
	}, [continueRender, handle]);

	return <div style={{width: 10, height: 10, backgroundColor: 'green'}} />;
};

const NeverContinues: React.FC = () => {
	const {delayRender} = useDelayRender();
	useState(() => delayRender('never continued'));
	return null;
};

const composition = (component: React.FC) => ({
	component,
	id: 'readiness-without-animation-frames',
	width: 10,
	height: 10,
	fps: 30,
	durationInFrames: 10,
});

test('renderStillOnWeb finishes after continueRender', async () => {
	const result = await settlesWithin(
		renderStillOnWeb({
			licenseKey: 'free-license',
			composition: composition(ContinuesAfterDelay),
			frame: 0,
			inputProps: {},
		}),
		3000,
	);

	expect(result.status).toBe('resolved');
});

test('renderFramesOnWeb wakes after continueRender even without worker ticks', async () => {
	vi.stubGlobal(
		'Worker',
		class {
			postMessage() {}
			terminate() {}
		},
	);
	const result = await settlesWithin(
		renderFramesOnWeb({
			licenseKey: 'free-license',
			composition: composition(ContinuesAfterDelay),
			frames: [0],
			inputProps: {},
		}),
		3000,
	);

	expect(result.status).toBe('resolved');
});

test('renderStillOnWeb rejects when delayRender times out', async () => {
	const result = await settlesWithin(
		renderStillOnWeb({
			licenseKey: 'free-license',
			composition: composition(NeverContinues),
			frame: 0,
			inputProps: {},
			delayRenderTimeoutInMilliseconds: 200,
		}),
		6000,
	);

	expect(result.status).toBe('rejected');
	expect(result.status === 'rejected' && result.error.message).toContain(
		'never continued',
	);
});

test('renderStillOnWeb rejects when aborted', async () => {
	const controller = new AbortController();
	const rendering = renderStillOnWeb({
		licenseKey: 'free-license',
		composition: composition(NeverContinues),
		frame: 0,
		inputProps: {},
		signal: controller.signal,
	});
	setTimeout(() => controller.abort(), 50);

	const result = await settlesWithin(rendering, 3000);

	expect(result.status).toBe('rejected');
	expect(result.status === 'rejected' && result.error.message).toBe(
		'renderStillOnWeb() was cancelled',
	);
});

test.each(['release', 'cancel', 'throw'])(
	'waits for a newly mounted effect to %s',
	async (mode) => {
		const failure = new Error('child failed');
		const captured: {scope: DelayRenderScope | null} = {scope: null};
		const Child = () => {
			const {delayRender, continueRender, cancelRender} = useDelayRender();
			const [ready, setReady] = useState(false);
			const scope = useContext(Internals.DelayRenderContextType);
			useEffect(() => {
				captured.scope = scope;
				const handle = delayRender('child');
				if (mode === 'throw') throw failure;
				if (mode === 'cancel') {
					try {
						cancelRender(failure);
					} catch {
						// The caller must also receive the failure stored on the scope.
					}

					return;
				}

				const timer = setTimeout(() => {
					setReady(true);
					continueRender(handle);
				}, 10);
				return () => clearTimeout(timer);
			}, [scope, delayRender, continueRender, cancelRender]);

			return (
				<div
					style={{width: 10, height: 10, background: ready ? 'green' : 'red'}}
				/>
			);
		};

		const Parent = () => {
			const {delayRender, continueRender} = useDelayRender();
			const [handle] = useState(() => delayRender('parent'));
			const [show, setShow] = useState(false);
			useEffect(() => {
				const timer = setTimeout(() => {
					setShow(true);
					continueRender(handle);
				}, 10);
				return () => clearTimeout(timer);
			}, [continueRender, handle]);

			return show ? <Child /> : null;
		};

		const render = renderStillOnWeb({
			licenseKey: 'free-license',
			composition: composition(Parent),
			frame: 0,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		if (mode === 'release') {
			const canvas = await (await render).canvas();
			expect(
				Array.from(canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data),
			).toEqual([0, 128, 0, 255]);
		} else {
			await expect(render).rejects.toBe(failure);
		}

		expect(captured.scope?.remotion_delayRenderHandles).toEqual([]);
		expect(captured.scope?.remotion_delayRenderTimeouts).toEqual({});
	},
);
