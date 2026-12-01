import {AsyncLocalStorage} from 'node:async_hooks';
import type {LogLevel} from '@remotion/renderer';
import {validateSourceMutation} from '../source-mutation-guard';

let chain: Promise<unknown> = Promise.resolve();
type FinishHistory = (
	committed: boolean,
	writtenFiles: ReadonlySet<string>,
) => void;

type SourceWrite = {
	writtenFiles: Set<string>;
	startTime: number;
	finishHistory: FinishHistory | null;
};

const sourceWrites = new AsyncLocalStorage<SourceWrite>();

export const finishHistoryAfterSourceWrite = (finish: FinishHistory) => {
	const write = sourceWrites.getStore();
	if (!write) {
		finish(true, new Set());
		return;
	}

	if (write.finishHistory)
		throw new Error('Source edit already has a history entry');
	write.finishHistory = finish;
};

export const recordFileWrittenBySourceEdit = (file: string) => {
	sourceWrites.getStore()?.writtenFiles.add(file);
};

export const getCodemodTimingPrefix = (logLevel: LogLevel) => {
	const startTime = sourceWrites.getStore()?.startTime;
	return logLevel === 'trace' && startTime !== undefined
		? `[${Date.now() - startTime}ms] `
		: '';
};

export const withSourceFileWriteQueue = <T>(
	fn: () => Promise<T> | T,
): Promise<T> => {
	const run = () => {
		const write: SourceWrite = {
			startTime: Date.now(),
			finishHistory: null,
			writtenFiles: new Set(),
		};
		return sourceWrites.run(write, async () => {
			validateSourceMutation();
			let committed = false;
			try {
				const result = await fn();
				committed = !(
					result !== null &&
					typeof result === 'object' &&
					(('success' in result && result.success === false) ||
						('canUpdate' in result && result.canUpdate === false))
				);
				return result;
			} finally {
				write.finishHistory?.(committed, write.writtenFiles);
			}
		});
	};

	const next = chain.then(run, run);

	chain = next.then(
		() => undefined,
		() => undefined,
	);
	return next;
};
