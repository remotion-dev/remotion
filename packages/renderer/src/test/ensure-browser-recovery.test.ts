import {expect, test} from 'bun:test';
import {ensureBrowser} from '../ensure-browser';

test('ensureBrowser() recovers after a rejected call', async () => {
	const first = await ensureBrowser({browserExecutable: process.execPath});
	expect(first.type).toBe('user-defined-path');

	let caughtMessage: string | null = null;
	try {
		await ensureBrowser({browserExecutable: '/missing/remotion-chrome'});
	} catch (err) {
		caughtMessage = err instanceof Error ? err.message : String(err);
	}

	expect(caughtMessage).toContain('/missing/remotion-chrome');

	const recovered = await ensureBrowser({browserExecutable: process.execPath});
	expect(recovered.type).toBe('user-defined-path');
});

test('ensureBrowser() runs a queued valid call after a failing call', async () => {
	const failingPromise = ensureBrowser({
		browserExecutable: '/missing/remotion-queued-chrome',
	});
	const validPromise = ensureBrowser({browserExecutable: process.execPath});

	const [failingResult, validResult] = await Promise.allSettled([
		failingPromise,
		validPromise,
	]);

	expect(failingResult.status).toBe('rejected');
	expect(validResult.status).toBe('fulfilled');
	if (validResult.status === 'fulfilled') {
		expect(validResult.value.type).toBe('user-defined-path');
	}
});
