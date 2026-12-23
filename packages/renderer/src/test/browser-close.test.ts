import {afterEach, expect, test} from 'bun:test';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {BrowserRunner} from '../browser/BrowserRunner';
import {makeBrowserRunner} from '../browser/BrowserRunner';

const workers: {runner: BrowserRunner | null; directory: string}[] = [];
const extraPids: number[] = [];

const pidExists = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

const startWorker = (mode: string, timeout: number) => {
	const directory = mkdtempSync(join(tmpdir(), 'remotion-browser-close-'));
	const profile = join(directory, 'profile');
	mkdirSync(profile);
	const entry: {runner: BrowserRunner | null; directory: string} = {
		runner: null,
		directory,
	};
	workers.push(entry);
	const promise = makeBrowserRunner({
		executablePath: process.execPath,
		processArguments: [
			join(__dirname, 'fixtures', 'browser-close-worker.ts'),
			mode,
			directory,
		],
		userDataDir: profile,
		logLevel: 'error',
		indent: false,
		timeout,
	});
	return {entry, promise, directory, profile};
};

const startBrowser = async (mode: string) => {
	const {entry, promise, directory, profile} = startWorker(mode, 5000);
	const runner = await promise;
	entry.runner = runner;
	const pid = Number(readFileSync(join(directory, 'pid'), 'utf8'));
	return {runner, directory, profile, pid};
};

const waitForPidFile = async (directory: string) => {
	const pidFile = join(directory, 'pid');
	for (let attempt = 0; attempt < 500 && !existsSync(pidFile); attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	if (!existsSync(pidFile)) {
		throw new Error(`Worker did not write pid file in ${directory}`);
	}

	const pid = Number(readFileSync(pidFile, 'utf8'));
	extraPids.push(pid);
	return pid;
};

const waitForPidToExit = async (pid: number) => {
	const deadline = Date.now() + 5000;
	while (pidExists(pid) && Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	return !pidExists(pid);
};

afterEach(async () => {
	for (const {runner, directory} of workers.splice(0)) {
		try {
			await runner?.closeProcess();
		} finally {
			runner?.connection.dispose();
			rmSync(directory, {recursive: true, force: true});
		}
	}

	for (const pid of extraPids.splice(0)) {
		if (pidExists(pid)) {
			try {
				process.kill(pid, 'SIGKILL');
			} catch {}
		}
	}
});

for (const mode of ['graceful', 'no-response', 'disconnect']) {
	test(`lets the browser finish its own cleanup before resolving (${mode})`, async () => {
		const {runner, directory, profile, pid} = await startBrowser(mode);
		await runner.closeProcess();

		expect(existsSync(join(directory, 'closed'))).toBe(true);
		expect(readFileSync(join(directory, 'closed'), 'utf8')).toBe(
			'profile-present',
		);
		expect(readFileSync(join(directory, 'requests'), 'utf8')).toBe(
			'Browser.close\n',
		);
		expect(pidExists(pid)).toBe(false);
		expect(existsSync(profile)).toBe(false);
		expect(runner.listeners).toHaveLength(0);
	});
}

test('force-kills unresponsive browsers and still cleans up', async () => {
	const [forced, disposed] = await Promise.all([
		Promise.all(
			(['hang', 'reject'] as const).map(async (mode) => {
				const {runner, directory, profile, pid} = await startBrowser(mode);
				const start = Date.now();
				await runner.closeProcess();

				return {
					mode,
					duration: Date.now() - start,
					requests: readFileSync(join(directory, 'requests'), 'utf8'),
					closed: existsSync(join(directory, 'closed')),
					pidExists: pidExists(pid),
					profileExists: existsSync(profile),
					listeners: runner.listeners.length,
				};
			}),
		),
		(async () => {
			const {runner, profile, pid} = await startBrowser('hang');
			runner.connection.dispose();
			await runner.closeProcess();

			return {
				pidExists: pidExists(pid),
				profileExists: existsSync(profile),
				listeners: runner.listeners.length,
			};
		})(),
	]);
	for (const result of forced) {
		expect(result.duration).toBeGreaterThanOrEqual(1500);
		expect(result.duration).toBeLessThan(5000);
		expect(result.requests).toBe('Browser.close\n');
		expect(result.closed).toBe(false);
		expect(result.pidExists).toBe(false);
		expect(result.profileExists).toBe(false);
		expect(result.listeners).toBe(0);
	}

	expect(disposed.pidExists).toBe(false);
	expect(disposed.profileExists).toBe(false);
	expect(disposed.listeners).toBe(0);
});

test('cleans up after the browser has already exited', async () => {
	const {runner, profile, pid} = await startBrowser('graceful');
	await runner.connection.send('Browser.close').catch(() => undefined);
	for (let attempt = 0; attempt < 500 && pidExists(pid); attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	expect(pidExists(pid)).toBe(false);
	await runner.closeProcess();
	expect(existsSync(profile)).toBe(false);
	expect(runner.listeners).toHaveLength(0);
});

test('concurrent runner shutdown requests share the same cleanup', async () => {
	const {runner, directory, profile, pid} = await startBrowser('graceful');
	await Promise.all([
		runner.closeProcess(),
		runner.closeProcess(),
		runner.closeProcess(),
	]);
	await runner.closeProcess();

	expect(readFileSync(join(directory, 'requests'), 'utf8')).toBe(
		'Browser.close\n',
	);
	expect(pidExists(pid)).toBe(false);
	expect(existsSync(profile)).toBe(false);
	expect(runner.listeners).toHaveLength(0);
});

test('force-kills the browser from the Node process exit handler', async () => {
	const previous = process.listeners('exit');
	const {runner, directory, profile, pid} = await startBrowser('hang');
	const onExit = process.listeners('exit').find((listener) => {
		return !previous.includes(listener);
	});
	if (!onExit) {
		throw new Error('The browser exit listener was not registered');
	}

	onExit(0);
	expect(existsSync(profile)).toBe(false);
	expect(runner.listeners).toHaveLength(0);

	for (let attempt = 0; attempt < 500 && pidExists(pid); attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	expect(existsSync(join(directory, 'requests'))).toBe(false);
	expect(pidExists(pid)).toBe(false);
	await runner.closeProcess();
});

for (const {mode, timeout, expectedMessage} of [
	{
		mode: 'stall',
		timeout: 1500,
		expectedMessage: /Timed out after 1500 ms while trying to connect/,
	},
	{
		mode: 'refuse-ws',
		timeout: 5000,
		expectedMessage: /ECONNREFUSED|Failed to connect/,
	},
]) {
	test(`kills the browser and removes the profile when launch fails (${mode})`, async () => {
		const before = {
			exit: process.listeners('exit'),
			SIGINT: process.listeners('SIGINT'),
			SIGTERM: process.listeners('SIGTERM'),
			SIGHUP: process.listeners('SIGHUP'),
		};
		const {promise, directory, profile} = startWorker(mode, timeout);

		let caught: unknown = null;
		try {
			await promise;
		} catch (err) {
			caught = err;
		}

		expect(caught).toBeTruthy();
		expect((caught as {message?: string}).message).toMatch(expectedMessage);

		const pid = await waitForPidFile(directory);
		expect(await waitForPidToExit(pid)).toBe(true);
		expect(existsSync(profile)).toBe(false);
		expect(process.listeners('exit')).toEqual(before.exit);
		expect(process.listeners('SIGINT')).toEqual(before.SIGINT);
		expect(process.listeners('SIGTERM')).toEqual(before.SIGTERM);
		expect(process.listeners('SIGHUP')).toEqual(before.SIGHUP);
	}, 10_000);
}

test('registers exit and signal handlers while waiting for the browser endpoint', async () => {
	const before = {
		exit: process.listeners('exit'),
		SIGINT: process.listeners('SIGINT'),
		SIGTERM: process.listeners('SIGTERM'),
		SIGHUP: process.listeners('SIGHUP'),
	};
	const {promise, directory, profile} = startWorker('stall', 10_000);
	const pid = await waitForPidFile(directory);

	const onExit = process
		.listeners('exit')
		.find((listener) => !before.exit.includes(listener));
	expect(onExit).toBeDefined();
	expect(process.listeners('SIGINT').length).toBe(before.SIGINT.length + 1);
	expect(process.listeners('SIGTERM').length).toBe(before.SIGTERM.length + 1);
	expect(process.listeners('SIGHUP').length).toBe(before.SIGHUP.length + 1);

	onExit!(0);
	expect(existsSync(profile)).toBe(false);
	await expect(promise).rejects.toThrow(/Failed to launch the browser process/);
	expect(await waitForPidToExit(pid)).toBe(true);
	expect(process.listeners('exit')).toEqual(before.exit);
	expect(process.listeners('SIGINT')).toEqual(before.SIGINT);
	expect(process.listeners('SIGTERM')).toEqual(before.SIGTERM);
	expect(process.listeners('SIGHUP')).toEqual(before.SIGHUP);
}, 10_000);
