import {constants} from 'node:os';
import type {CommonEventEmitter} from './EventEmitter';

// https://chromedevtools.github.io/devtools-protocol/tot/Target/#event-targetCrashed
export type TargetCrashedEvent = {
	targetId: string;
	status: string;
	errorCode: number;
};

type CrashDetails = {
	status: string;
	errorCode: number;
};

// How long to wait for `Target.targetCrashed` after `Inspector.targetCrashed`
// before reporting the crash without details.
export const PAGE_CRASH_DETAILS_TIMEOUT_MS = 500;

// Chromium classifies these signals in base/process/kill_posix.cc.
const signalsByStatus = {
	crashed: [
		'SIGABRT',
		'SIGBUS',
		'SIGFPE',
		'SIGILL',
		'SIGSEGV',
		'SIGTRAP',
		'SIGSYS',
	],
	killed: ['SIGKILL', 'SIGINT', 'SIGTERM'],
} as const;

export const formatPageCrashedMessage = (details: CrashDetails | null) => {
	// "Page crashed!" is being checked against in is-flaky-error.ts
	if (details === null) {
		return 'Page crashed!';
	}

	const {status, errorCode} = details;
	let explanation = '';
	if (status === 'oom' || status === 'oom killed') {
		explanation = ', reason: Out of memory';
	} else if (process.platform === 'win32') {
		if (status === 'crashed' && errorCode >>> 0 === 0xc0000005) {
			explanation = ', reason: Access violation';
		}
	} else if (
		(status === 'crashed' || status === 'killed') &&
		errorCode > 0 &&
		errorCode <= 0xff
	) {
		// Chromium passes the raw waitpid status, including the core dump flag.
		const signal = signalsByStatus[status].find(
			(name) => constants.signals[name] === (errorCode & 0x7f),
		);
		if (signal) {
			explanation = `, signal: ${signal}`;
		}
	}

	return `Page crashed! (status: ${status}, errorCode: ${errorCode}${explanation})`;
};

// Chromium reports a crash twice: `Inspector.targetCrashed` on the page session
// (no payload) and `Target.targetCrashed` on the browser connection (with
// status and error code). They can arrive in either order. This combines them
// into a single error for the page with the given target ID.
export const makePageCrashReporter = ({
	connection,
	targetId,
	onCrash,
	detailsTimeoutMs,
}: {
	connection: CommonEventEmitter;
	targetId: string;
	onCrash: (err: Error) => void;
	detailsTimeoutMs: number;
}) => {
	let details: CrashDetails | null = null;
	let pageCrashed = false;
	let reported = false;
	let timeout: ReturnType<typeof setTimeout> | null = null;

	const onTargetCrashed = (event: TargetCrashedEvent) => {
		if (event.targetId !== targetId) {
			return;
		}

		details = {status: event.status, errorCode: event.errorCode};
		if (pageCrashed) {
			report();
		}
	};

	const cleanup = () => {
		connection.off('Target.targetCrashed', onTargetCrashed);
		if (timeout !== null) {
			clearTimeout(timeout);
			timeout = null;
		}
	};

	const report = () => {
		if (reported) {
			return;
		}

		reported = true;
		cleanup();
		onCrash(new Error(formatPageCrashedMessage(details)));
	};

	connection.on('Target.targetCrashed', onTargetCrashed);

	return {
		onPageCrashed: () => {
			if (pageCrashed || reported) {
				return;
			}

			pageCrashed = true;
			if (details !== null) {
				report();
				return;
			}

			timeout = setTimeout(report, detailsTimeoutMs);
		},
		dispose: () => {
			if (pageCrashed) {
				report();
				return;
			}

			cleanup();
		},
	};
};
