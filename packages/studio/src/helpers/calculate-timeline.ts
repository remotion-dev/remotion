import {EditorInternals} from '@remotion/sdk';
import {useContext, useMemo, type ContextType} from 'react';
import {Internals, type TSequence} from 'remotion';
import {getVolumeKeyframeRanges} from '../components/Timeline/volume-callback-keyframes';

type TimelineCalculator = ReturnType<
	typeof EditorInternals.createTimelineCalculator
>;
type TimelineInput = Parameters<TimelineCalculator>[0];
type Compositions = NonNullable<TimelineInput['compositions']>;
const emptyCompositions: Compositions = [];
const calculatorsByRegistry = new WeakMap<
	NonNullable<ContextType<typeof Internals.SequenceRegistryContext>>,
	TimelineCalculator
>();

const createStudioTimelineCalculator = (): TimelineCalculator => {
	const calculateTracks = EditorInternals.createTimelineCalculator();
	type Result = ReturnType<TimelineCalculator>;
	type Track = Result['tracks'][number];
	let lastResult: Result | null = null;
	let projected: Result | null = null;
	const mediaTracks = new WeakMap<
		Track,
		{ancestors: TSequence[]; track: Track}
	>();
	return (options) => {
		const result = calculateTracks(options);
		if (lastResult === result && projected) return projected;
		const byId = new Map(options.sequences.map((s) => [s.id, s]));
		const tracks = result.tracks.map((track) => {
			const media = track.sequence;
			if (
				(media.type !== 'audio' && media.type !== 'video') ||
				(!media.controls && typeof media.runtimeVolume !== 'function') ||
				!media.loopVolumeCurveBehavior
			)
				return track;
			const ancestors: TSequence[] = [];
			for (
				let sequence = byId.get(media.id);
				sequence;
				sequence =
					sequence.parent === null ? undefined : byId.get(sequence.parent)
			)
				ancestors.unshift(sequence);
			const cached = mediaTracks.get(track);
			if (
				cached &&
				cached.ancestors.length === ancestors.length &&
				ancestors.every((s, i) => s === cached.ancestors[i])
			)
				return cached.track;
			let ranges: ReturnType<typeof getVolumeKeyframeRanges> | null = null;
			const projectedMedia = {
				...media,
				volumeKeyframeRanges: () => {
					ranges ??= getVolumeKeyframeRanges(track, ancestors);
					return ranges;
				},
			};
			const projectedTrack = {...track, sequence: projectedMedia};
			mediaTracks.set(track, {ancestors, track: projectedTrack});
			return projectedTrack;
		});
		lastResult = result;
		projected = {...result, tracks};
		return projected;
	};
};

export const useTimelineCalculator = (): TimelineCalculator => {
	const registry = useContext(Internals.SequenceRegistryContext);
	return useMemo(() => {
		const existing =
			registry === null ? null : calculatorsByRegistry.get(registry);
		if (existing) {
			return existing;
		}

		// Consumers in one preview share retained models. Different composition
		// visibility settings need independent models of the same registrations.
		const calculatorsByConfiguration = new WeakMap<
			TimelineInput['overrideIdsToNodePaths'],
			WeakMap<Compositions, Map<boolean, TimelineCalculator>>
		>();
		const calculate: TimelineCalculator = (input) => {
			const compositions = input.compositions?.length
				? input.compositions
				: emptyCompositions;
			const showConnectedCompositionChildren =
				input.showConnectedCompositionChildren ?? false;
			let byCompositions = calculatorsByConfiguration.get(
				input.overrideIdsToNodePaths,
			);
			if (!byCompositions) {
				byCompositions = new WeakMap();
				calculatorsByConfiguration.set(
					input.overrideIdsToNodePaths,
					byCompositions,
				);
			}

			let byVisibility = byCompositions.get(compositions);
			if (!byVisibility) {
				byVisibility = new Map();
				byCompositions.set(compositions, byVisibility);
			}

			let calculator = byVisibility.get(showConnectedCompositionChildren);
			if (!calculator) {
				calculator = createStudioTimelineCalculator();
				byVisibility.set(showConnectedCompositionChildren, calculator);
			}

			return calculator({
				...input,
				compositions,
				showConnectedCompositionChildren,
			});
		};

		if (registry !== null) {
			calculatorsByRegistry.set(registry, calculate);
		}

		return calculate;
	}, [registry]);
};
