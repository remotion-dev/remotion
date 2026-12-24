import React, {
	createContext,
	forwardRef,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from 'react';
import type {CaptionFragment} from './CompositionManager.js';
import {RenderResourceManagerContext} from './render-resource-manager.js';
import {RenderAssetManager} from './RenderAssetManager.js';
import {SequenceContext} from './SequenceContext.js';
import {
	useAbsoluteTimelinePosition,
	useIsInsideFreeze,
} from './timeline-position-state.js';
import {useCurrentFrame} from './use-current-frame.js';
import {useVideoConfig} from './use-video-config.js';

type Captions = readonly CaptionFragment['caption'][];
const emptyCaptions: Captions = [];

const ParentCaptions = createContext<{
	captions: Captions;
	localFrame: number;
	playbackRate: number;
} | null>(null);

const CollectCaptions: React.FC<{
	readonly captions: Captions;
	readonly frameDuration: number;
	readonly children: React.ReactNode;
}> = ({captions, frameDuration, children}) => {
	const {registerRenderAsset, unregisterRenderAsset} =
		useContext(RenderAssetManager);
	const sequence = useContext(SequenceContext);
	const parent = useContext(ParentCaptions);
	const frame = useAbsoluteTimelinePosition();
	const localFrame = useCurrentFrame();
	const frozen = useIsInsideFreeze();
	const {fps} = useVideoConfig();
	const playbackRate = sequence?.playbackRate ?? 1;
	const source = useMemo(
		() => ({captions, localFrame, playbackRate}),
		[captions, localFrame, playbackRate],
	);
	const [id] = useState(() => String(Math.random()));

	const cueIndex = useMemo(() => {
		const sorted = captions
			.map((caption, index) => ({caption, index, latestEnd: 0}))
			.sort((a, b) => a.caption.startMs - b.caption.startMs);
		let latestEnd = 0;
		for (const cue of sorted) {
			latestEnd = Math.max(latestEnd, cue.caption.endMs);
			cue.latestEnd = latestEnd;
		}

		const firstOverlapping = (startMs: number) => {
			let low = 0;
			let high = sorted.length;
			while (low < high) {
				const mid = Math.floor((low + high) / 2);
				if (sorted[mid].latestEnd < startMs) {
					low = mid + 1;
				} else {
					high = mid;
				}
			}

			return low;
		};

		return {cues: sorted, firstOverlapping};
	}, [captions]);

	useLayoutEffect(() => {
		if (captions.length === 0) {
			return;
		}

		if (
			parent?.captions === captions &&
			parent.localFrame === localFrame &&
			parent.playbackRate === playbackRate
		) {
			return;
		}

		const through = frame + frameDuration;
		const fragments: CaptionFragment[] = [];
		let cursor = frame;
		while (cursor < through) {
			const pass = frozen ? null : sequence?.getLoopWindow?.(cursor, through);
			if (!frozen && sequence?.getLoopWindow && !pass) {
				break;
			}

			const origin = pass
				? pass.mapping.toComposition(0)
				: (sequence?.absoluteFrom ?? 0);
			const mapping = pass?.mapping ?? sequence?.frameMapping;
			const toComposition = (local: number) =>
				mapping ? mapping.toComposition(local) : origin + local / playbackRate;
			const localStart = pass
				? Math.max(pass.first, pass.mapping.toLocal(cursor))
				: localFrame;
			const localEnd = frozen
				? localFrame
				: (pass?.end ?? sequence?.getLocalFrameEnd(through) ?? through);
			const until = frozen
				? through
				: Math.min(through, toComposition(localEnd));
			if (until <= cursor) {
				break;
			}

			const projectMs = (ms: number) =>
				toComposition(Math.min(localEnd, (ms * fps) / 1000));
			const startMs = (localStart * 1000) / fps;
			const endMs = (localEnd * 1000) / fps;
			// A fractional playback rate can put an exact cut a few floating-point
			// units past a word (e.g. frame 3 at 0.1x and 10 fps is 30 ms).
			const tolerance =
				Number.EPSILON * Math.max(1, Math.abs(startMs), Math.abs(endMs)) * 8;
			const first = cueIndex.firstOverlapping(startMs - tolerance);
			for (let i = first; i < cueIndex.cues.length; i++) {
				const {caption, index} = cueIndex.cues[i];
				if (
					frozen
						? caption.startMs > startMs + tolerance
						: caption.startMs >= endMs - tolerance
				) {
					break;
				}

				// A point belongs to the frame starting here. A word ending
				// here with positive duration belongs to the preceding frame.
				const isPoint = caption.startMs === caption.endMs;
				if (
					isPoint
						? caption.startMs < startMs - tolerance
						: caption.endMs <= startMs + tolerance
				) {
					continue;
				}

				const startFrame = frozen
					? frame
					: Math.max(cursor, projectMs(Math.max(caption.startMs, startMs)));
				const endFrame =
					frozen || caption.endMs >= endMs
						? until
						: isPoint
							? startFrame
							: Math.min(until, projectMs(caption.endMs));
				if (!isPoint && endFrame <= startFrame) {
					continue;
				}

				fragments.push({
					caption,
					index,
					origin,
					playbackRate,
					localStart,
					localEnd,
					startFrame,
					endFrame,
					timestampFrame:
						caption.timestampMs === null || frozen
							? null
							: projectMs(caption.timestampMs),
				});
			}

			if (!pass) {
				break;
			}

			cursor = until;
		}

		if (fragments.length === 0) {
			return;
		}

		registerRenderAsset({type: 'captions', id, frame, fragments});
		return () => unregisterRenderAsset(id);
	}, [
		captions,
		cueIndex,
		fps,
		frame,
		frameDuration,
		frozen,
		id,
		localFrame,
		parent,
		playbackRate,
		registerRenderAsset,
		sequence,
		unregisterRenderAsset,
	]);

	return (
		<ParentCaptions.Provider value={captions.length === 0 ? parent : source}>
			{children}
		</ParentCaptions.Provider>
	);
};

export const withCaptionCollection = (
	Component: React.ComponentType<object>,
) => {
	const Wrapped = forwardRef<unknown, object>((props, ref) => {
		const componentProps = {...props, ref};
		const content = React.createElement(Component, componentProps);
		const {captionFrameDuration} = useContext(RenderResourceManagerContext);
		if (!captionFrameDuration) {
			return content;
		}

		const captions =
			'captions' in props && Array.isArray(props.captions)
				? props.captions
				: emptyCaptions;
		return (
			<CollectCaptions captions={captions} frameDuration={captionFrameDuration}>
				{content}
			</CollectCaptions>
		);
	});

	Wrapped.displayName = Component.displayName ?? Component.name;
	return Wrapped;
};
