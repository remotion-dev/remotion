import {expect, test} from 'bun:test';
import {createBrowserStudioHmrAssetManager} from '../browser-studio-hmr-assets';

const createScriptElement = (isConnected: boolean) =>
	Object.assign(new EventTarget(), {isConnected}) as HTMLScriptElement;

test('serves HMR manifests and script blobs from browser memory', async () => {
	const script = createScriptElement(false);
	const created: Blob[] = [];
	const revoked: string[] = [];
	const manager = createBrowserStudioHmrAssetManager({
		createObjectUrl: (blob) => {
			created.push(blob);
			return `blob:hmr-${created.length}`;
		},
		revokeObjectUrl: (url) => revoked.push(url),
	});

	manager.updateAssets([
		{
			content: '{"c":["bundle"],"r":[],"m":["changed"]}',
			name: 'bundle.old.hot-update.json',
		},
		{
			content: 'self.rspackHotUpdate("bundle", {changed: true});',
			name: 'bundle.old.hot-update.js',
		},
	]);

	expect(
		await manager.bridge.getManifest(
			'/__remotion_browser_studio_hmr__/bundle.old.hot-update.json',
		),
	).toEqual({c: ['bundle'], r: [], m: ['changed']});
	expect(
		manager.bridge.resolveScriptUrl(
			'https://example.test/bundle.old.hot-update.js',
			script,
		),
	).toBe('blob:hmr-1');
	expect(
		manager.bridge.resolveScriptUrl('bundle.old.hot-update.js', script),
	).toBe('blob:hmr-1');
	expect(await created[0].text()).toContain('rspackHotUpdate');

	manager.updateAssets([
		{
			content: 'self.rspackHotUpdate("bundle", {changed: false});',
			name: 'bundle.old.hot-update.js',
		},
	]);
	expect(revoked).toEqual(['blob:hmr-1']);
	expect(
		manager.bridge.resolveScriptUrl('bundle.old.hot-update.js', script),
	).toBe('blob:hmr-2');

	manager.dispose();
	expect(revoked).toEqual(['blob:hmr-1', 'blob:hmr-2']);
});

test('downloads an update while the next one arrives', async () => {
	const created: Blob[] = [];
	const revoked: string[] = [];
	const manager = createBrowserStudioHmrAssetManager({
		createObjectUrl: (blob) => {
			created.push(blob);
			return `blob:hmr-${created.length}`;
		},
		revokeObjectUrl: (url) => revoked.push(url),
	});
	const update = (hash: string) => [
		{
			content: '{"c":["bundle"],"r":[],"m":[]}',
			name: `bundle.${hash}.hot-update.json`,
		},
		{
			content: `self.rspackHotUpdate("bundle", {"${hash}": true});`,
			name: `bundle.${hash}.hot-update.js`,
		},
	];
	manager.updateAssets(update('first'));

	// Rspack can ask for an update in the microtasks after the script of the
	// previous update ran. The load event of that script fires in the same task,
	// after these microtasks, and ends the wait for whichever update script is
	// pending. Here, a task queued before the request stands in for it: the
	// manifest must only be answered after it.
	const order: string[] = [];
	setTimeout(() => order.push('load event of the previous update script'));
	const manifest = await Promise.resolve().then(() =>
		manager.bridge.getManifest('bundle.first.hot-update.json'),
	);
	order.push('manifest');
	expect(manifest).toEqual({c: ['bundle'], r: [], m: []});
	expect(order).toEqual([
		'load event of the previous update script',
		'manifest',
	]);

	// The next build has finished before Rspack loads the script of this update.
	manager.updateAssets(update('second'));
	expect(
		manager.bridge.resolveScriptUrl(
			'bundle.first.hot-update.js',
			createScriptElement(false),
		),
	).toBe('blob:hmr-1');
	expect(await created[0].text()).toContain('"first"');
	expect(revoked).toEqual([]);

	manager.updateAssets(update('third'));
	expect(revoked).toEqual(['blob:hmr-1']);
	manager.dispose();
});

test('fails clearly when Rspack asks for a missing HMR script', () => {
	const manager = createBrowserStudioHmrAssetManager({
		createObjectUrl: () => 'blob:unused',
		revokeObjectUrl: () => undefined,
	});

	expect(() =>
		manager.bridge.resolveScriptUrl(
			'missing.hot-update.js',
			createScriptElement(false),
		),
	).toThrow('Missing browser HMR asset: missing.hot-update.js');
});

test('keeps scripts available while the preview catches up with rapid undo', async () => {
	const revoked: string[] = [];
	let count = 0;
	const manager = createBrowserStudioHmrAssetManager({
		createObjectUrl: () => `blob:update-${++count}`,
		revokeObjectUrl: (url) => revoked.push(url),
	});
	const build = (hash: string) =>
		manager.updateAssets([
			{
				name: `bundle.${hash}.hot-update.json`,
				content: JSON.stringify({c: ['bundle']}),
			},
			{name: `bundle.${hash}.hot-update.js`, content: hash},
		]);
	const manifest = (hash: string) =>
		manager.bridge.getManifest(`bundle.${hash}.hot-update.json`);
	const script = (hash: string, element: HTMLScriptElement) =>
		manager.bridge.resolveScriptUrl(`bundle.${hash}.hot-update.js`, element);
	const tag = createScriptElement(true);
	build('first');
	await manifest('first');
	build('second');
	expect(script('first', tag)).toBe('blob:update-1');
	build('third');
	expect(revoked).toEqual([]);
	const next = manifest('second');
	await Promise.resolve();
	expect(revoked).toEqual([]);
	tag.dispatchEvent(new Event('load'));
	expect(await next).toEqual({c: ['bundle']});
	expect(revoked).toEqual(['blob:update-1']);
	expect(await manifest('first')).toBeUndefined();
	expect(script('second', createScriptElement(false))).toBe('blob:update-2');
	expect(await manifest('third')).toEqual({c: ['bundle']});
	expect(revoked).toEqual(['blob:update-1', 'blob:update-2']);
	expect(script('third', tag)).toBe('blob:update-3');
	build('fourth');
	const interrupted = manifest('fourth');
	manager.dispose();
	expect(await interrupted).toBeUndefined();
	expect(revoked).toEqual(['blob:update-1', 'blob:update-2', 'blob:update-3']);
});
