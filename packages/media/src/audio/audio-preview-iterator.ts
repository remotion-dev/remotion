import {Internals} from 'remotion';
import type {AudioBufferSlice} from '../make-iterator-with-priming';

export const HEALTHY_BUFFER_THRESHOLD_SECONDS = 1;

export type PreparedAudioChunk = {
	buffer: AudioBuffer;
	timestamp: number;
	originalUnloopedMediaTimestamp: number;
	sourceOffsetInSeconds: number;
	sourceDurationInSeconds: number;
};

export type QueuedPeriod = {
	from: number;
	until: number;
};

export type MakeAudioIteratorOptions = {
	controller: AbortController;
	startFromSecond: number;
	iterator: AsyncGenerator<AudioBufferSlice, void, unknown>;
	scheduleChunk: (chunk: PreparedAudioChunk) => AudioBufferSourceNode | null;
	unscheduleAudioNode: (node: AudioBufferSourceNode) => boolean | void;
	keepPlayedSeconds: number;
};

export const makeAudioIterator = ({
	controller,
	startFromSecond,
	iterator,
	scheduleChunk,
	unscheduleAudioNode,
	keepPlayedSeconds,
}: MakeAudioIteratorOptions) => {
	Internals.playbackDiagnostics.audioIteratorsCreated++;
	let destroyed = false;
	const queuedAudioNodes = new Map<AudioBufferSourceNode, PreparedAudioChunk>();
	// Seek deduplication needs the scheduling history, including ended audio and
	// silent gaps. Keep its bounds without retaining the historical nodes.
	let queuedFrom = Infinity;
	let queuedUntil = -Infinity;
	// Keep-alive Players keep the audio clock running through buffering waits
	// and pauses, so audio queued for the held frame can play out unheard.
	// Keeping recently ended chunks lets the resync reschedule them instead of
	// starting a new iterator that reads the source and holds playback again.
	let playedChunks: PreparedAudioChunk[] = [];
	const endOf = (chunk: PreparedAudioChunk) =>
		chunk.timestamp + chunk.sourceDurationInSeconds;
	// Counted back from the start of the newest chunk: the reads that fill the
	// queue can stop anywhere inside it.
	const keepPlayedChunk = (chunk: PreparedAudioChunk | undefined) => {
		if (!chunk || keepPlayedSeconds <= 0) {
			return;
		}

		playedChunks.push(chunk);
		while (
			playedChunks.length > 0 &&
			endOf(playedChunks[0]) < chunk.timestamp - keepPlayedSeconds
		) {
			playedChunks.shift();
		}
	};

	const onEnded = (event: Event) => {
		const node = event.currentTarget as AudioBufferSourceNode;
		keepPlayedChunk(queuedAudioNodes.get(node));
		queuedAudioNodes.delete(node);
		node.disconnect();
	};

	let mostRecentTimestamp = -Infinity;
	let waitingForFirstChunk = true;

	const clearSchedule = () => {
		for (const node of queuedAudioNodes.keys()) {
			// Pending nodes may never emit ended; remove their listener synchronously.
			node.removeEventListener('ended', onEnded);
			node.disconnect();
			if (unscheduleAudioNode(node) === true) {
				continue;
			}

			try {
				node.stop();
			} catch {
				// AudioBufferSourceNode.stop() throws if the node was never started.
				// Cleanup is a safe boundary: it must continue stopping other nodes.
			}
		}

		queuedAudioNodes.clear();
		queuedFrom = Infinity;
		queuedUntil = -Infinity;
	};

	const scheduleAudio = (chunk: PreparedAudioChunk) => {
		if (destroyed) return;
		waitingForFirstChunk = false;
		const node = scheduleChunk(chunk);
		// Too late to start now, but a later resync can move the clock back to it.
		if (!node) {
			keepPlayedChunk(chunk);
			return;
		}

		queuedFrom = Math.min(queuedFrom, chunk.timestamp);
		queuedUntil = Math.max(
			queuedUntil,
			chunk.timestamp + chunk.sourceDurationInSeconds,
		);
		queuedAudioNodes.set(node, chunk);
		node.addEventListener('ended', onEnded, {once: true});
	};

	const getNextFn = async () => {
		const next = await iterator.next();
		waitingForFirstChunk = false;

		if (next.value) {
			mostRecentTimestamp = Math.max(
				mostRecentTimestamp,
				next.value.timelineTimestamp + next.value.sourceDurationInSeconds,
			);
		}

		return next;
	};

	return {
		destroy: () => {
			clearSchedule();
			playedChunks = [];
			destroyed = true;
			controller.abort();
			// Returning an async generator can reject if its underlying media input
			// was disposed. Destruction is fire-and-forget and has no caller to
			// propagate to, so intentionally consume that teardown-only rejection.
			iterator.return().catch(() => undefined);
		},
		getNextFn,
		isDestroyed: () => {
			return destroyed;
		},

		scheduleAudio,
		// Keep the decoder and its in-flight read. WebAudio nodes are one-shot,
		// so replace only their scheduling after the shared clock moves.
		rescheduleAudio: (time: number) => {
			const chunks = [...playedChunks, ...queuedAudioNodes.values()];
			const canKeepPendingRead =
				waitingForFirstChunk && time === startFromSecond;
			if (
				destroyed ||
				(!canKeepPendingRead &&
					!chunks.some(
						(chunk) => time >= chunk.timestamp && time < endOf(chunk),
					))
			) {
				return false;
			}

			clearSchedule();
			// Audio that ended before the resync time stays kept, without a node.
			playedChunks = chunks.filter((chunk) => endOf(chunk) <= time);
			for (const chunk of chunks) {
				if (endOf(chunk) > time) {
					scheduleAudio(chunk);
				}
			}

			return true;
		},
		guessNextTimestamp: () => {
			return !Number.isFinite(mostRecentTimestamp)
				? startFromSecond
				: mostRecentTimestamp;
		},
		getQueuedPeriod: () => {
			const from = queuedFrom;
			const until = queuedUntil;

			if (!Number.isFinite(from) || !Number.isFinite(until)) {
				return null;
			}

			return {
				from,
				until,
			};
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
