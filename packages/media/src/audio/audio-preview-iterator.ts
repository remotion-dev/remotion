import {Internals} from 'remotion';
import type {AudioBufferSlice} from '../make-iterator-with-priming';
import type {SharedAudioContextForMediaPlayer} from '../shared-audio-context-for-media-player';
import {getAudioSampleRange} from './audio-sample-range';
import {createAudioWorklet, loadAudioWorklet} from './audio-worklet';

export type PreparedAudioChunk = {
	buffer: AudioBuffer;
	timestamp: number;
	sourceOffsetInSeconds: number;
	sourceDurationInSeconds: number;
	window: AudioBufferSlice['window'];
};

export type QueuedPeriod = {
	from: number;
	until: number;
};

export const makeAudioIterator = ({
	controller,
	startFromSecond,
	iterator,
	gainNode,
	playbackRate,
	getStartTimeInAudioContext,
	subscribeToAudioPlayback,
	onError,
}: {
	controller: AbortController;
	startFromSecond: number;
	iterator: AsyncGenerator<AudioBufferSlice, void, unknown>;
	gainNode: GainNode;
	playbackRate: number;
	getStartTimeInAudioContext: () => number;
	subscribeToAudioPlayback: SharedAudioContextForMediaPlayer['subscribeToAudioPlayback'];
	onError: (error: Error) => void;
}) => {
	Internals.playbackDiagnostics.audioIteratorsCreated++;
	let destroyed = false;
	let finished = false;
	let node: AudioWorkletNode | null = null;
	let unsubscribe: (() => void) | null = null;
	let pendingFlush: (() => void) | null = null;
	let playing = false;
	let revision = 0;
	let queuedFrom = Infinity;
	let queuedUntil = -Infinity;
	let availableFrom = startFromSecond;
	let mostRecentTimestamp = startFromSecond;

	const closeWorklet = () => {
		if (!node) return;
		pendingFlush?.();
		pendingFlush = null;
		unsubscribe?.();
		unsubscribe = null;
		node.port.onmessage = null;
		node.onprocessorerror = null;
		node.port.postMessage({type: 'dispose'});
		node.port.close();
		node.disconnect();
		node = null;
	};

	const updateAnchor = (active: boolean) => {
		playing = active;
		node?.port.postMessage({
			type: 'anchor',
			revision: ++revision,
			startFrame: playing
				? getStartTimeInAudioContext() * gainNode.context.sampleRate
				: null,
		});
	};

	const scheduleAudio = async (chunk: PreparedAudioChunk) => {
		if (destroyed) return;
		const {buffer} = chunk;
		if (!node) {
			await loadAudioWorklet(gainNode.context);
			if (destroyed) return;
			node = createAudioWorklet({
				gainNode,
				playbackRate,
				startFromSecond,
				numberOfChannels: buffer.numberOfChannels,
			});
			node.onprocessorerror = () => {
				onError(new Error('AudioWorklet failed during media playback.'));
			};

			node.port.onmessage = ({
				data,
			}: MessageEvent<'ready' | {revision: number; until: number}>) => {
				if (data === 'ready') {
					pendingFlush?.();
					pendingFlush = null;
					return;
				}

				// A seek can cross a progress notification in flight. Only release
				// samples once both threads agree they're behind the current clock.
				if (data.revision !== revision || !node) return;
				availableFrom = data.until;
				if (finished && availableFrom >= queuedUntil) {
					closeWorklet();
					return;
				}

				node.port.postMessage({type: 'release', until: availableFrom});
			};

			unsubscribe = subscribeToAudioPlayback(updateAnchor);
		}

		const {first, end, offset} = getAudioSampleRange(buffer, chunk);
		const channels = Array.from(
			{length: buffer.numberOfChannels},
			(_, channel) => buffer.getChannelData(channel).slice(first, end),
		);
		const until =
			chunk.timestamp +
			chunk.sourceDurationInSeconds / (chunk.window?.playbackRate ?? 1);
		node.port.postMessage(
			{
				type: 'chunk',
				channels,
				sampleRate: buffer.sampleRate * (chunk.window?.playbackRate ?? 1),
				offset,
				overlap: chunk.window?.continuation && offset > 1e-6,
				timestamp: chunk.timestamp,
				until,
			},
			channels.map((channel) => channel.buffer),
		);
		queuedFrom = Math.min(queuedFrom, chunk.timestamp);
		queuedUntil = Math.max(queuedUntil, until);
	};

	const getNextFn = async () => {
		const next = await iterator.next();
		if (next.value) {
			mostRecentTimestamp = Math.max(
				mostRecentTimestamp,
				next.value.timelineTimestamp +
					next.value.sourceDurationInSeconds /
						(next.value.window?.playbackRate ?? 1),
			);
		} else {
			finished = true;
			if (availableFrom >= queuedUntil) closeWorklet();
		}

		return next;
	};

	return {
		destroy: () => {
			if (destroyed) return;
			destroyed = true;
			closeWorklet();
			controller.abort();
			// Returning an async generator can reject if its underlying media input
			// was disposed. Destruction is fire-and-forget and has no caller to
			// propagate to, so intentionally consume that teardown-only rejection.
			iterator.return().catch(() => undefined);
		},
		getNextFn,
		isDestroyed: () => destroyed,
		scheduleAudio,
		waitForQueuedAudio: () => {
			const worklet = node;
			if (!worklet) return Promise.resolve();
			return new Promise<void>((resolve) => {
				pendingFlush = resolve;
				worklet.port.postMessage({type: 'flush'});
			});
		},
		rescheduleAudio: (time: number) => {
			if (destroyed) return false;
			if (!node) return !finished && time === startFromSecond;
			if (time < availableFrom || time >= queuedUntil) return false;
			// A paused seek moves the prebuffer window too. Release older
			// packets so successive forward seeks cannot accumulate PCM.
			if (time > availableFrom) {
				availableFrom = time;
				node.port.postMessage({type: 'release', until: availableFrom});
			}

			queuedFrom = Math.max(queuedFrom, availableFrom);
			updateAnchor(playing);
			return true;
		},
		isFinished: () => finished,
		getBufferedDuration: () => mostRecentTimestamp - availableFrom,
		guessNextTimestamp: () => mostRecentTimestamp,
		getQueuedPeriod: () => {
			if (
				destroyed ||
				!Number.isFinite(queuedFrom) ||
				!Number.isFinite(queuedUntil)
			) {
				return null;
			}

			return {from: queuedFrom, until: queuedUntil};
		},
	};
};

export type AudioIterator = ReturnType<typeof makeAudioIterator>;

export const isAlreadyQueued = (
	time: number,
	queuedPeriod: {from: number; until: number} | undefined | null,
) => {
	if (!queuedPeriod) {
		return false;
	}

	return time >= queuedPeriod.from && time < queuedPeriod.until;
};
