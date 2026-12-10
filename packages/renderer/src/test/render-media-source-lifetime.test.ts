import {expect, test} from 'bun:test';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {installRenderMediaChannel} from '../install-render-media-channel';

test('the main tab waits for the last worker using a media source', async () => {
	const groupId = randomUUID();
	const channels: BroadcastChannel[] = [];
	const openTab = (pageIndex: number): Window => {
		return runInNewContext(
			`window = globalThis; window.top = window;
			(${installRenderMediaChannel.toString()})(groupId, pageIndex, 2);
			window`,
			{
				groupId,
				pageIndex,
				queueMicrotask,
				BroadcastChannel: class extends BroadcastChannel {
					constructor(name: string) {
						super(name);
						channels.push(this);
					}
				},
			},
		);
	};

	try {
		const main = openTab(0);
		const worker = openTab(1);
		const src = 'shared.webm';
		const claimed = Promise.withResolvers<void>();
		const evicted = Promise.withResolvers<void>();
		const evictions: string[] = [];
		let mainMounted = false;
		main.remotion_renderMediaSources = {
			takeMountedSources: () => ({
				mounted: mainMounted ? [src] : [],
				released: mainMounted ? [] : [src],
			}),
			flushMountedSources: () => {},
			setSourceMountedByRenderTabs: (source, mounted) => {
				if (mounted) {
					claimed.resolve();
				} else {
					evictions.push(source);
					evicted.resolve();
				}
			},
		};
		worker.remotion_claimMediaSource!(src);
		await claimed.promise;

		mainMounted = true;
		main.remotion_reportMountedMediaSources!();
		mainMounted = false;
		main.remotion_reportMountedMediaSources!();
		expect(evictions).toEqual([]);

		worker.remotion_renderMediaSources = {
			takeMountedSources: () => ({mounted: [], released: [src]}),
			flushMountedSources: () => {},
			setSourceMountedByRenderTabs: () => {},
		};
		worker.remotion_reportMountedMediaSources!();
		await evicted.promise;
		expect(evictions).toEqual([src]);
	} finally {
		for (const channel of channels) {
			channel.close();
		}
	}
});
