import {expect, test} from 'bun:test';
import {EventEmitter} from '../browser/EventEmitter';
import {
	formatPageCrashedMessage,
	makePageCrashReporter,
} from '../browser/page-crash-reporter';

const setup = (detailsTimeoutMs = 10) => {
	const connection = new EventEmitter();
	const errors: Error[] = [];
	const reporter = makePageCrashReporter({
		connection,
		targetId: 'target-a',
		onCrash: (err) => errors.push(err),
		detailsTimeoutMs,
	});
	return {connection, errors, reporter};
};

const sleep = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

test('Includes details when the browser event arrives after the page event', async () => {
	const {connection, errors, reporter} = setup();
	const isWindows = process.platform === 'win32';
	reporter.onPageCrashed();
	expect(errors).toHaveLength(0);
	connection.emit('Target.targetCrashed', {
		targetId: 'target-a',
		status: 'crashed',
		errorCode: isWindows ? -1073741819 : 6,
	});
	expect(errors.map((e) => e.message)).toEqual([
		isWindows
			? 'Page crashed! (status: crashed, errorCode: -1073741819, reason: Access violation)'
			: 'Page crashed! (status: crashed, errorCode: 6, signal: SIGABRT)',
	]);
	await sleep(100);
	expect(errors).toHaveLength(1);
});

test('Includes details when the browser event arrives first', () => {
	const {connection, errors, reporter} = setup();
	connection.emit('Target.targetCrashed', {
		targetId: 'target-a',
		status: 'oom',
		errorCode: -536870904,
	});
	expect(errors).toHaveLength(0);
	reporter.onPageCrashed();
	expect(errors.map((e) => e.message)).toEqual([
		'Page crashed! (status: oom, errorCode: -536870904, reason: Out of memory)',
	]);
});

test('Ignores crash details of other tabs', async () => {
	const {connection, errors, reporter} = setup();
	reporter.onPageCrashed();
	connection.emit('Target.targetCrashed', {
		targetId: 'target-b',
		status: 'crashed',
		errorCode: 6,
	});
	expect(errors).toHaveLength(0);
	await sleep(100);
	expect(errors.map((e) => e.message)).toEqual(['Page crashed!']);
});

test('Falls back to the plain message if the browser never sends details', async () => {
	const {errors, reporter} = setup();
	reporter.onPageCrashed();
	reporter.onPageCrashed();
	await sleep(100);
	expect(errors.map((e) => e.message)).toEqual(['Page crashed!']);
});

test('Reports a pending crash immediately when the target closes', () => {
	const {errors, reporter} = setup(10_000);
	reporter.onPageCrashed();
	reporter.dispose();
	expect(errors.map((e) => e.message)).toEqual(['Page crashed!']);
});

test('Does not report anything if the page never crashed', async () => {
	const {connection, errors, reporter} = setup();
	connection.emit('Target.targetCrashed', {
		targetId: 'target-a',
		status: 'crashed',
		errorCode: 6,
	});
	reporter.dispose();
	await sleep(100);
	expect(errors).toHaveLength(0);
});

test('Keeps the message Lambda retries on', () => {
	expect(formatPageCrashedMessage({status: 'crashed', errorCode: 6})).toContain(
		'Page crashed!',
	);
	expect(formatPageCrashedMessage(null)).toBe('Page crashed!');
});
