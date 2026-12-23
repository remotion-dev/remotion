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
const DEFAULT_DETAILS_TIMEOUT_MS = 500;

export const formatPageCrashedMessage = (details: CrashDetails | null) => {
	// "Page crashed!" is being checked against in is-flaky-error.ts
	if (details === null) {
		return 'Page crashed!';
	}

	return `Page crashed! (status: ${details.status}, errorCode: ${details.errorCode})`;
};

// Chromium reports a crash twice: `Inspector.targetCrashed` on the page session
// (no payload) and `Target.targetCrashed` on the browser connection (with
// status and error code). They can arrive in either order. This combines them
// into a single error for the page with the given target ID.
export const makePageCrashReporter = ({
	connection,
	targetId,
	onCrash,
	detailsTimeoutMs = DEFAULT_DETAILS_TIMEOUT_MS,
}: {
	connection: CommonEventEmitter;
	targetId: string;
	onCrash: (err: Error) => void;
	detailsTimeoutMs?: number;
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
