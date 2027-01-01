import {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals, random, useRemotionEnvironment} from 'remotion';
import type {ToneFrequency} from './validate-tone-frequency';

// Sequence IDs are random across server workers. Siblings can have the same
// source, placement and pitch, so reserve their slots in mount order, before
// any asynchronous decoding. Unrelated tracks never affect this order.
const idsByTimeline = new WeakMap<object, Set<string>>();

export const useRenderAssetId = (
	type: 'audio' | 'video',
	src: string,
	toneFrequency: ToneFrequency,
	sourceEnd: number | undefined,
) => {
	const sequence = useContext(Internals.SequenceContext);
	const {frameRef} = useContext(Internals.SetTimelineContext);
	const {isClientSideRendering} = useRemotionEnvironment();
	const [initialToneFrequency] = useState(
		typeof toneFrequency === 'function' ? 'curve' : toneFrequency,
	);
	const sourceHash = useMemo(
		() => (isClientSideRendering ? null : random(src)),
		[isClientSideRendering, src],
	);

	if (!sequence) {
		throw new Error('Expected a sequence for the media render asset.');
	}

	const baseId = isClientSideRendering
		? sequence.id
		: `media-${type}-${sourceHash}-${sequence.cumulatedFrom}-${sequence.relativeFrom}-${sourceEnd ?? 'end'}-${initialToneFrequency}`;
	const id = useRef(baseId);
	useLayoutEffect(() => {
		if (isClientSideRendering) {
			id.current = baseId;
			return;
		}

		const ids = idsByTimeline.get(frameRef) ?? new Set<string>();
		idsByTimeline.set(frameRef, ids);
		let slot = baseId;
		for (let i = 1; ids.has(slot); i++) {
			slot = `${baseId}-${i}`;
		}

		id.current = slot;
		ids.add(slot);
		return () => {
			ids.delete(slot);
		};
	}, [baseId, frameRef, isClientSideRendering]);

	const getId = useCallback(() => id.current, []);
	return {baseId, getId};
};
