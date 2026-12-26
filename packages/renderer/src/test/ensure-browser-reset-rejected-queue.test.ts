import {expect, test} from 'bun:test';
import {ensureBrowser} from '../ensure-browser';

const missingBrowserExecutable =
	'/missing/chrome-for-ensure-browser-reset-test';

const expectUserDefinedPath = (
	status: Awaited<ReturnType<typeof ensureBrowser>>,
) => {
	expect(status).toEqual({
		type: 'user-defined-path',
		path: process.execPath,
	});
};

test('ensureBrowser() uses later options after a missing browserExecutable rejection', async () => {
	expectUserDefinedPath(
		await ensureBrowser({browserExecutable: process.execPath}),
	);

	await expect(
		ensureBrowser({browserExecutable: missingBrowserExecutable}),
	).rejects.toThrow(
		`"browserExecutable" was specified as '${missingBrowserExecutable}' but the path doesn't exist`,
	);

	expectUserDefinedPath(
		await ensureBrowser({browserExecutable: process.execPath}),
	);
});

test('ensureBrowser() recovers after onBrowserDownload throws', async () => {
	await expect(
		ensureBrowser({
			logLevel: 'error',
			onBrowserDownload: () => {
				throw new Error('onBrowserDownload exploded');
			},
		}),
	).rejects.toThrow('onBrowserDownload exploded');

	expectUserDefinedPath(
		await ensureBrowser({browserExecutable: process.execPath}),
	);
});

test('a concurrent ensureBrowser() call still runs after an earlier pending failure', async () => {
	const failing = ensureBrowser({
		browserExecutable: missingBrowserExecutable,
	});
	const succeeding = ensureBrowser({browserExecutable: process.execPath});

	await expect(failing).rejects.toThrow(
		`"browserExecutable" was specified as '${missingBrowserExecutable}' but the path doesn't exist`,
	);
	expectUserDefinedPath(await succeeding);
});

test('handled ensureBrowser() rejection does not emit unhandledRejection', async () => {
	const unhandledRejections: unknown[] = [];
	const onUnhandledRejection = (reason: unknown) => {
		unhandledRejections.push(reason);
	};

	process.on('unhandledRejection', onUnhandledRejection);
	try {
		await expect(
			ensureBrowser({browserExecutable: missingBrowserExecutable}),
		).rejects.toThrow(
			`"browserExecutable" was specified as '${missingBrowserExecutable}' but the path doesn't exist`,
		);
		await new Promise<void>((resolve) => {
			setTimeout(resolve, 50);
		});
		expect(unhandledRejections).toEqual([]);
	} finally {
		process.off('unhandledRejection', onUnhandledRejection);
	}

	expectUserDefinedPath(
		await ensureBrowser({browserExecutable: process.execPath}),
	);
});
