import {Player} from '@remotion/player';
import type {CDPSession} from '@vitest/browser-playwright';
import {createRoot} from 'react-dom/client';
import {expect, test, vi} from 'vitest';
import {cdp} from 'vitest/browser';
import {MediaPlayer} from '../media-player';
import {Video} from '../video/video';
import {findLargestCanvas, waitFor} from './player-frame-accuracy-utils';

test('a disposed player is collectible while the replacement video is loading', async () => {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	let draws = 0;
	const Composition = ({src}: {readonly src: string}) => (
		<Video
			src={src}
			muted
			onVideoFrame={() => {
				draws++;
			}}
		/>
	);
	const render = (src: string) => {
		root.render(
			<Player
				acknowledgeRemotionLicense
				component={Composition}
				inputProps={{src}}
				compositionWidth={320}
				compositionHeight={180}
				durationInFrames={300}
				fps={30}
				numberOfSharedAudioTags={0}
			/>,
		);
	};

	const replacement = '/bigbuckbunny.mp4?replacement';
	let requested = false;
	let resume = () => {};
	const pending = new Promise<void>((resolve) => {
		resume = resolve;
	});
	const originalFetch = globalThis.fetch;
	const fetchSpy = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			if (url.endsWith(replacement)) {
				requested = true;
				await pending;
			}

			return originalFetch(input, init);
		});
	const seek = vi.spyOn(MediaPlayer.prototype, 'seekTo');
	try {
		render('/bigbuckbunny.mp4');
		await waitFor(() => draws > 0 && seek.mock.calls.length > 0);
		const canvas = findLargestCanvas(container);
		const previous = new WeakRef(seek.mock.contexts[0] as MediaPlayer);
		// The spy itself retains the receiver of each seek.
		seek.mockClear();

		render(replacement);
		await waitFor(() => requested);
		const session = cdp() as CDPSession;
		await session.send('HeapProfiler.collectGarbage');
		await session.send('HeapProfiler.collectGarbage');
		expect(previous.deref()).toBeUndefined();
		expect(findLargestCanvas(container)).toBe(canvas);

		draws = 0;
		resume();
		await waitFor(() => draws > 0);
	} finally {
		resume();
		fetchSpy.mockRestore();
		seek.mockRestore();
		root.unmount();
		container.remove();
	}
}, 15000);
