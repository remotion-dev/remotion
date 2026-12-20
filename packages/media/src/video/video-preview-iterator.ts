import type {WrappedCanvas} from 'mediabunny';
import {
	type CanvasAheadOfTimeNext,
	releaseStableFrame,
} from '../canvas-ahead-of-time';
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

	let cancelWait: (() => void) | null = null;
	const waitFor = <T>(
		read: () => Promise<T>,
		release: ((value: T) => void) | null,
	) =>
		new Promise<T | null>((resolve, reject) => {
			cancelWait = () => resolve(null);
			read().then(
				(value) => {
					cancelWait = null;
					if (destroyed) {
						release?.(value);
						resolve(null);
					} else {
						resolve(value);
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
			first.type === 'ready'
				? first.frame
				: await waitFor(first.wait, releaseStableFrame);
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

	let pendingPeek: Extract<CanvasAheadOfTimeNext, {type: 'pending'}> | null =
		null;
	let iteratorEnded = initialFrame === null;

	const keyframeLookup = new AbortController();
	const destroy = () => {
		destroyed = true;
		cancelWait?.();
		keyframeLookup.abort();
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
			pendingFrameBehavior:
				| 'wait'
				| ((bufferedUntil: number, signal: AbortSignal) => Promise<boolean>);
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

		// A scrub or a timing edit can request a frame skipped during lookahead.
		const skippedUntil = iterator.stopPrefetch();
		if (skippedUntil !== null && !hasFrameStarted(skippedUntil, time)) {
			return {
				type: 'not-satisfied',
				reason: 'seek is before the prefetched samples',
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
		}

		let checkKeyframe = options.pendingFrameBehavior;
		while (lastReturnedFrame && options.shouldContinue()) {
			if (!peekedFrame && !iteratorEnded) {
				const next = pendingPeek ?? iterator.next();
				if (next.type === 'pending') {
					pendingPeek = next;
					options.onWait();
					const bufferedUntil =
						lastReturnedFrame.timestamp + lastReturnedFrame.duration;
					if (
						checkKeyframe !== 'wait' &&
						!hasFrameStarted(time, bufferedUntil)
					) {
						const shouldAdvance = checkKeyframe;
						const keepIterator = await waitFor(
							() => shouldAdvance(bufferedUntil, keyframeLookup.signal),
							null,
						);
						if (!options.shouldContinue() || destroyed) break;
						if (!keepIterator) {
							return {
								type: 'not-satisfied',
								reason: 'a later keyframe can satisfy the seek',
							};
						}

						// Advancing only brings us closer to this target's keyframe.
						checkKeyframe = 'wait';
					}

					const frame = await waitFor(next.wait, releaseStableFrame);
					if (destroyed) {
						releaseStableFrame(frame);
						break;
					}

					peekedFrame = frame;
					pendingPeek = null;
				} else {
					peekedFrame = next.frame;
				}

				iteratorEnded = peekedFrame === null;
			}

			if (!options.shouldContinue() || destroyed) break;
			if (!peekedFrame || !hasFrameStarted(peekedFrame.timestamp, time)) {
				return {type: 'satisfied', frame: lastReturnedFrame};
			}

			if (lastReturnedFrame !== peekedFrame) {
				releaseStableFrame(lastReturnedFrame);
			}

			lastReturnedFrame = peekedFrame;
			peekedFrame = null;
		}

		return {
			type: 'not-satisfied',
			reason:
				!options.shouldContinue() || destroyed
					? 'seek was superseded'
					: 'iterator ended',
		};
	};

	return {
		destroy,
		prefetch: iterator.prefetch,
		stopPrefetch: iterator.stopPrefetch,
		isWaitingForFrame: () => cancelWait !== null,
		initialFrame,
		isDestroyed: () => {
			return destroyed;
		},
		tryToSatisfySeek,
	};
};

export type VideoIterator = Awaited<ReturnType<typeof createVideoIterator>>;
