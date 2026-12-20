import {useContext, useLayoutEffect, useRef, type RefObject} from 'react';
import type {LoopVolumeCurveBehavior, PlaybackRate} from 'remotion';
import {Internals, useRemotionEnvironment} from 'remotion';
import type {ToneFrequency} from './validate-tone-frequency';

type ConstantMediaProps = {
	readonly playbackRate: PlaybackRate;
	readonly toneFrequency: ToneFrequency;
	readonly preservePitch: boolean | null;
	readonly loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
};

const constantMediaProps = [
	'playbackRate',
	'toneFrequency',
	'preservePitch',
	'loopVolumeCurveBehavior',
] as const;

const MAX_TRACKED_MEDIA = 100;
const MAX_TRACKED_FRAMES = 1000;

type PreviewHistory = Map<
	string,
	{values: Map<number, string>; confirmations: number}
>;

// In a preview, props may also change because they get edited.
// Remember per media which values a frame was entered with. Only if the same
// frames lead to the same values again, the change is driven by the frame.
// The frame ref belongs to one timeline and survives media unmounts.
const previewHistory = new WeakMap<
	RefObject<Record<string, number>>,
	PreviewHistory
>();

export const useValidateConstantMediaProps = ({
	component,
	src,
	props: input,
}: {
	component: 'Audio' | 'Video';
	src: string;
	props: ConstantMediaProps;
}) => {
	// Callback identity may change on every render. Only the change between
	// a fixed value and a callback is a change of the authored prop.
	const props = {
		...input,
		playbackRate:
			typeof input.playbackRate === 'function'
				? 'callback'
				: input.playbackRate,
		toneFrequency:
			typeof input.toneFrequency === 'function'
				? 'callback'
				: input.toneFrequency,
	};
	if (
		props.loopVolumeCurveBehavior !== 'repeat' &&
		props.loopVolumeCurveBehavior !== 'extend'
	) {
		throw new TypeError('The loop behavior must be "repeat" or "extend".');
	}

	const {isRendering} = useRemotionEnvironment();
	const frame = Internals.useTimelinePosition();
	const {frameRef} = useContext(Internals.SetTimelineContext);
	const committed = useRef<{
		frame: number;
		src: string;
		props: typeof props;
	} | null>(null);

	const mediaId = `${component}|${src}`;
	const values = constantMediaProps.map((key) => props[key]).join('|');
	const previous = committed.current?.src === src ? committed.current : null;
	const changedProp =
		previous === null || previous.frame === frame
			? null
			: (constantMediaProps.find((key) => previous.props[key] !== props[key]) ??
				null);

	if (previous !== null && changedProp !== null) {
		const tracked = previewHistory.get(frameRef)?.get(mediaId);
		if (
			isRendering ||
			(tracked !== undefined &&
				tracked.confirmations >= 1 &&
				tracked.values.get(frame) === values)
		) {
			throw new Error(
				`The \`${changedProp}\` prop of <${component}> must not change over time, but it changed from ${String(previous.props[changedProp])} to ${String(props[changedProp])} between frame ${previous.frame} and frame ${frame}. See: https://www.remotion.dev/docs/media/${component.toLowerCase()}#${changedProp.toLowerCase()}`,
			);
		}
	}

	// Only a committed render counts, an abandoned one may not be followed up.
	useLayoutEffect(() => {
		const before = committed.current?.src === src ? committed.current : null;
		committed.current = {frame, src, props};
		if (isRendering) {
			return;
		}

		const changed =
			before !== null &&
			constantMediaProps.some((key) => before.props[key] !== props[key]);
		const frameChanged = before !== null && before.frame !== frame;
		const history = previewHistory.get(frameRef);
		const tracked = history?.get(mediaId);
		const enteredWith = tracked?.values.get(frame);
		if (tracked && changed && frameChanged && enteredWith === values) {
			tracked.confirmations++;
			return;
		}

		// The frame did not change or it led to other values before: This was an edit.
		if (
			(changed && !frameChanged) ||
			(enteredWith !== undefined && enteredWith !== values)
		) {
			history?.delete(mediaId);
		}

		if (!changed || !frameChanged) {
			return;
		}

		const framesEnteredWithChange: PreviewHistory = history ?? new Map();
		if (!history) {
			previewHistory.set(frameRef, framesEnteredWithChange);
		}

		const entry = framesEnteredWithChange.get(mediaId) ?? {
			values: new Map<number, string>(),
			confirmations: 0,
		};
		if (entry.values.size < MAX_TRACKED_FRAMES) {
			entry.values.set(frame, values);
		}

		framesEnteredWithChange.set(mediaId, entry);
		if (framesEnteredWithChange.size > MAX_TRACKED_MEDIA) {
			framesEnteredWithChange.delete(
				framesEnteredWithChange.keys().next().value as string,
			);
		}
	});
};
