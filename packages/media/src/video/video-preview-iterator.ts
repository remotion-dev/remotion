import type {WrappedCanvas} from 'mediabunny';
import {releaseStableFrame} from '../canvas-ahead-of-time';
import {hasFrameStarted} from '../helpers/has-frame-started';
import {roundTo4Digits} from '../helpers/round-to-4-digits';
import type {PrewarmedVideoIteratorCache} from '../prewarm-iterator-for-looping';

export const createVideoIterator = async (
	timeToSeek: number,
	cache: Pick<PrewarmedVideoIteratorCache, 'makeIteratorOrUsePrewarmed'>,
	startSignal: AbortSignal | null = null,
) => {
	let destroyed = false;
	const iterator = cache.makeIteratorOrUsePrewarmed(timeToSeek);
	let iteratorEnded = false;

	let cancelWait: (() => void) | null = null;
	const waitForFrame = (read: () => Promise<WrappedCanvas | null>) =>
		new Promise<WrappedCanvas | null>((resolve, reject) => {
			cancelWait = () => resolve(null);
			read().then(
				(frame) => {
					cancelWait = null;
					if (destroyed) {
						releaseStableFrame(frame);
						resolve(null);
					} else {
						resolve(frame);
					}
				},
				(error: unknown) => {
					cancelWait = null;
					reject(error);
				},
			);
		});

	const abortStart = () => {
		destroyed = true;
		cancelWait?.();
	};

	let initialFrame: WrappedCanvas | null = null;
	try {
		startSignal?.throwIfAborted();
		startSignal?.addEventListener('abort', abortStart);
		const first = iterator.next();
		initialFrame =
			first.type === 'ready' ? first.frame : await waitForFrame(first.wait);
		startSignal?.throwIfAborted();
	} catch (error) {
		releaseStableFrame(initialFrame);
		const closed = iterator.closeIterator().catch(() => undefined);
		// A generator can queue return() behind its pending next().
		if (!startSignal?.aborted) await closed;
		throw error;
	} finally {
		startSignal?.removeEventListener('abort', abortStart);
	}

	let lastReturnedFrame = initialFrame;
	let peekedFrame: WrappedCanvas | null = null;

	const setLastReturnedFrame = (frame: WrappedCanvas) => {
		if (destroyed) {
			releaseStableFrame(frame);
			return;
		}

		if (lastReturnedFrame !== frame) {
			releaseStableFrame(lastReturnedFrame);
		}

		lastReturnedFrame = frame;
	};

	const setPeekedFrame = (frame: WrappedCanvas | null) => {
		if (destroyed) {
			releaseStableFrame(frame);
			return null;
		}

		peekedFrame = frame;
		if (peekedFrame === null) {
			iteratorEnded = true;
		}

		return peekedFrame;
	};

	const peekIfReady = () => {
		if (peekedFrame) {
			return {type: 'ready' as const, frame: peekedFrame};
		}

		if (iteratorEnded) {
			return {type: 'ready' as const, frame: null};
		}

		const next = iterator.next();
		if (next.type === 'ready') {
			return {type: 'ready' as const, frame: setPeekedFrame(next.frame)};
		}

		return {
			type: 'pending' as const,
			wait: () => waitForFrame(next.wait),
		};
	};

	const getFrameEndTimestampFromPeek = (frame: WrappedCanvas | null) => {
		return frame ? frame.timestamp : Infinity;
	};

	const getFrameEndTimestamp = async ({
		pendingFrameBehavior,
		onWait,
		shouldContinue,
	}: {
		pendingFrameBehavior: 'wait' | 'restart-iterator';
		onWait: () => void;
		shouldContinue: () => boolean;
	}) => {
		const peeked = peekIfReady();
		if (peeked.type === 'ready') {
			return {
				type: 'ready' as const,
				timestamp: getFrameEndTimestampFromPeek(peeked.frame),
			};
		}

		if (pendingFrameBehavior === 'restart-iterator') {
			return {type: 'pending' as const};
		}

		if (!shouldContinue()) {
			return {type: 'cancelled' as const};
		}

		onWait();
		const awaitedPeeked = setPeekedFrame(await peeked.wait());
		if (!shouldContinue()) {
			return {type: 'cancelled' as const};
		}

		return {
			type: 'ready' as const,
			timestamp: getFrameEndTimestampFromPeek(awaitedPeeked),
		};
	};

	const getNextOrNullIfNotAvailable = () => {
		if (peekedFrame) {
			const frame = peekedFrame;
			setLastReturnedFrame(frame);
			const retValue = {
				type: 'got-frame-or-end' as const,
				frame,
			};
			peekedFrame = null;
			return retValue;
		}

		const next = iterator.next();

		if (next.type === 'pending') {
			return {
				type: 'need-to-wait-for-it' as const,
				waitPromise: async () => {
					const res = await waitForFrame(next.wait);
					if (res) {
						setLastReturnedFrame(res);
					} else {
						iteratorEnded = true;
					}

					return res;
				},
			};
		}

		if (next.frame) {
			setLastReturnedFrame(next.frame);
		} else {
			iteratorEnded = true;
		}

		return {
			type: 'got-frame-or-end' as const,
			frame: next.frame ?? null,
		};
	};

	const destroy = () => {
		destroyed = true;
		cancelWait?.();
		cancelWait = null;
		releaseStableFrame(lastReturnedFrame);
		if (peekedFrame !== lastReturnedFrame) {
			releaseStableFrame(peekedFrame);
		}

		lastReturnedFrame = null;
		peekedFrame = null;
		iterator.closeIterator().catch(() => undefined);
	};

	const tryToSatisfySeek = async (
		time: number,
		options: {
			pendingFrameBehavior: 'wait' | 'restart-iterator';
			onWait: () => void;
			shouldContinue: () => boolean;
		},
	): Promise<
		| {
				type: 'not-satisfied';
				reason: string;
		  }
		| {
				type: 'satisfied';
				frame: WrappedCanvas;
		  }
	> => {
		if (!options.shouldContinue()) {
			return {
				type: 'not-satisfied',
				reason: 'seek was superseded',
			};
		}

		const timestamp = roundTo4Digits(time);
		if (lastReturnedFrame) {
			const frameTimestamp = roundTo4Digits(lastReturnedFrame.timestamp);

			if (timestamp < frameTimestamp) {
				const lastFrameWasInitialFrame = lastReturnedFrame === initialFrame;
				const firstFrameDoesSatisfy =
					lastFrameWasInitialFrame &&
					roundTo4Digits(time) >= roundTo4Digits(timeToSeek);

				if (firstFrameDoesSatisfy) {
					return {
						type: 'satisfied' as const,
						frame: lastReturnedFrame,
					};
				}

				return {
					type: 'not-satisfied' as const,
					reason: `iterator is too far, most recently returned ${frameTimestamp}`,
				};
			}

			const frameEndTimestamp = await getFrameEndTimestamp({
				onWait: options.onWait,
				pendingFrameBehavior: options.pendingFrameBehavior,
				shouldContinue: options.shouldContinue,
			});
			if (frameEndTimestamp.type === 'cancelled') {
				return {
					type: 'not-satisfied',
					reason: 'seek was superseded',
				};
			}

			if (frameEndTimestamp.type === 'pending') {
				return {
					type: 'not-satisfied' as const,
					reason: 'iterator did not have next frame ready',
				};
			}

			if (
				hasFrameStarted(lastReturnedFrame.timestamp, time) &&
				!hasFrameStarted(frameEndTimestamp.timestamp, time)
			) {
				return {
					type: 'satisfied' as const,
					frame: lastReturnedFrame,
				};
			}
		}

		if (iteratorEnded) {
			if (lastReturnedFrame) {
				return {
					type: 'satisfied' as const,
					frame: lastReturnedFrame,
				};
			}

			return {
				type: 'not-satisfied' as const,
				reason: 'iterator ended',
			};
		}

		while (true) {
			if (!options.shouldContinue()) {
				return {
					type: 'not-satisfied',
					reason: 'seek was superseded',
				};
			}

			let frame = getNextOrNullIfNotAvailable();

			if (frame.type === 'need-to-wait-for-it') {
				if (options.pendingFrameBehavior === 'restart-iterator') {
					return {
						type: 'not-satisfied' as const,
						reason: 'iterator did not have frame ready',
					};
				}

				options.onWait();
				const awaitedFrame = await frame.waitPromise();
				if (!options.shouldContinue()) {
					return {
						type: 'not-satisfied',
						reason: 'seek was superseded',
					};
				}

				frame = {type: 'got-frame-or-end', frame: awaitedFrame};
			}

			if (frame.type === 'got-frame-or-end') {
				if (frame.frame === null) {
					iteratorEnded = true;
					if (lastReturnedFrame) {
						return {
							type: 'satisfied' as const,
							frame: lastReturnedFrame,
						};
					}

					return {
						type: 'not-satisfied' as const,
						reason: 'iterator ended and did not have frame ready',
					};
				}

				const frameEndTimestamp = await getFrameEndTimestamp({
					onWait: options.onWait,
					pendingFrameBehavior: options.pendingFrameBehavior,
					shouldContinue: options.shouldContinue,
				});
				if (frameEndTimestamp.type === 'cancelled') {
					return {
						type: 'not-satisfied',
						reason: 'seek was superseded',
					};
				}

				if (frameEndTimestamp.type === 'pending') {
					return {
						type: 'not-satisfied' as const,
						reason: 'iterator did not have next frame ready',
					};
				}

				if (
					hasFrameStarted(frame.frame.timestamp, time) &&
					!hasFrameStarted(frameEndTimestamp.timestamp, time)
				) {
					return {
						type: 'satisfied' as const,
						frame: frame.frame,
					};
				}

				continue;
			}

			throw new Error('Unreachable');
		}
	};

	return {
		destroy,
		isWaitingForFrame: () => cancelWait !== null,
		initialFrame,
		isDestroyed: () => {
			return destroyed;
		},
		tryToSatisfySeek,
	};
};

export type VideoIterator = Awaited<ReturnType<typeof createVideoIterator>>;
