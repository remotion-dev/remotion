import {
	EditorInternals,
	type TimelineSequenceTimingLimits,
} from '@remotion/sdk';
import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import {useCallback, useContext, useRef} from 'react';
import type {InteractivitySchema, SequencePropsSubscriptionKey} from 'remotion';
import {Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {getCachedMediaDurationInSeconds} from '../../helpers/use-media-metadata';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {getKeyframeTrimConstraints} from './get-keyframe-trim-constraints';

const {getTimelineSequenceTimingLimits} = EditorInternals;

const timelineLoopComponentIdentities = new Set([
	'dev.remotion.media.Video',
	'dev.remotion.media.Audio',
	'dev.remotion.gif.Gif',
	'dev.remotion.remotion.AnimatedImage',
]);

export const useClampSequenceTimingValue = () => {
	const calculateTimeline = useTimelineCalculator();
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const mappingsRef = useContext(OverrideIdToNodePathMappingsRefContext);
	const video = Internals.useVideo();
	const limitsRef = useRef(new Map<string, TimelineSequenceTimingLimits>());
	const tracksBySourceRef = useRef<{
		tracks: readonly EditorLayer[];
		bySource: Map<string, EditorLayer[]>;
	} | null>(null);
	const clearTimingLimits = useCallback(() => {
		limitsRef.current.clear();
		tracksBySourceRef.current = null;
	}, []);
	const getLoopToggleError = useCallback(
		(
			nodePath: SequencePropsSubscriptionKey,
			fieldKey: string,
			value: unknown,
		): string | null => {
			if (fieldKey !== 'loop' || value !== true || !video) {
				return null;
			}

			const sequences = sequencesRef.current;
			const {tracks} = calculateTimeline({
				sequences,
				overrideIdsToNodePaths: mappingsRef.current,
			});
			const key = stringifySequenceSubscriptionKey(nodePath);
			for (const track of tracks) {
				if (
					!timelineLoopComponentIdentities.has(
						track.sequence.controls?.componentIdentity ?? '',
					) ||
					!track.nodePathInfo ||
					stringifySequenceSubscriptionKey(
						track.nodePathInfo.sequenceSubscriptionKey,
					) !== key
				) {
					continue;
				}

				const limits = getTimelineSequenceTimingLimits({
					getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
					propStatuses: propStatusesRef.current,
					movingSequenceIds: null,
					track,
					tracks,
					sequences,
					timelineDurationInFrames: video.durationInFrames,
				});
				const loopEnd = Math.min(
					video.durationInFrames,
					track.parentVisibleEnd ?? Infinity,
				);
				const tolerance =
					Number.EPSILON *
					Math.max(1, Math.abs(loopEnd), Math.abs(limits.maximumEnd)) *
					4;
				if (loopEnd - limits.maximumEnd > tolerance) {
					return 'Looping this clip would overlap another item on this track.';
				}
			}

			return null;
		},
		[calculateTimeline, mappingsRef, propStatusesRef, sequencesRef, video],
	);
	const clampTimingValue = useCallback(
		(
			nodePath: SequencePropsSubscriptionKey,
			fieldKey: string,
			value: unknown,
		) => {
			if (
				typeof value !== 'number' ||
				!['from', 'durationInFrames', 'trimBefore', 'trimAfter'].includes(
					fieldKey,
				)
			)
				return value;
			const key = stringifySequenceSubscriptionKey(nodePath);
			let limits = limitsRef.current.get(key);
			if (!limits) {
				const sequences = sequencesRef.current;
				const {tracks} = calculateTimeline({
					sequences,
					overrideIdsToNodePaths: mappingsRef.current,
				});
				const propStatuses =
					fieldKey === 'from'
						? propStatusesRef.current
						: getKeyframeTrimConstraints({
								propStatuses: propStatusesRef.current,
								overrideIdsToNodePaths: mappingsRef.current,
								sequences,
								affectedNodePaths: [nodePath],
							});
				if (tracksBySourceRef.current?.tracks !== tracks) {
					const bySource = new Map<string, EditorLayer[]>();
					for (const track of tracks) {
						if (!track.nodePathInfo) continue;
						const sourceKey = stringifySequenceSubscriptionKey(
							track.nodePathInfo.sequenceSubscriptionKey,
						);
						const matchingTracks = bySource.get(sourceKey) ?? [];
						matchingTracks.push(track);
						bySource.set(sourceKey, matchingTracks);
					}

					tracksBySourceRef.current = {tracks, bySource};
				}

				const matching = tracksBySourceRef.current.bySource.get(key) ?? [];
				for (const track of matching) {
					const next = getTimelineSequenceTimingLimits({
						getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
						propStatuses,
						movingSequenceIds: null,
						track,
						tracks,
						sequences,
						timelineDurationInFrames: video?.durationInFrames ?? Infinity,
					});
					limits = limits
						? {
								...next,
								minimumDuration: Math.max(
									limits.minimumDuration,
									next.minimumDuration,
								),
								maximumDuration: Math.min(
									limits.maximumDuration,
									next.maximumDuration,
								),
								minimumFrom: Math.max(limits.minimumFrom, next.minimumFrom),
								maximumFrom: Math.min(limits.maximumFrom, next.maximumFrom),
								minimumTrimBefore: Math.max(
									limits.minimumTrimBefore,
									next.minimumTrimBefore,
								),
								maximumTrimBefore: Math.min(
									limits.maximumTrimBefore,
									next.maximumTrimBefore,
								),
								minimumTrimAfter: Math.max(
									limits.minimumTrimAfter,
									next.minimumTrimAfter,
								),
								maximumTrimAfter: Math.min(
									limits.maximumTrimAfter,
									next.maximumTrimAfter,
								),
							}
						: next;
				}

				if (!limits) return value;
				limitsRef.current.set(key, limits);
			}

			const [minimum, maximum] =
				fieldKey === 'from'
					? [limits.minimumFrom, limits.maximumFrom]
					: fieldKey === 'durationInFrames'
						? [
								limits.sourceDuration(limits.minimumDuration),
								limits.sourceDuration(limits.maximumDuration),
							]
						: fieldKey === 'trimBefore'
							? [limits.minimumTrimBefore, limits.maximumTrimBefore]
							: [limits.minimumTrimAfter, limits.maximumTrimAfter];
			return Math.max(
				minimum,
				Math.min(
					maximum,
					Number.isFinite(value)
						? value
						: Number.isFinite(maximum) && value === Infinity
							? maximum
							: minimum,
				),
			);
		},
		[
			calculateTimeline,
			mappingsRef,
			sequencesRef,
			propStatusesRef,
			video?.durationInFrames,
		],
	);
	// Items without an intrinsic duration need a finite loop range. Filling it
	// with the current end keeps the output unchanged until the clip is extended.
	const getLoopDurationChange = useCallback(
		({
			nodePath,
			fieldKey,
			value,
			schema,
		}: {
			readonly nodePath: SequencePropsSubscriptionKey;
			readonly fieldKey: string;
			readonly value: unknown;
			readonly schema: InteractivitySchema;
		}): number | null => {
			if (fieldKey !== 'loop' || value !== true || !schema.durationInFrames) {
				return null;
			}

			const durationStatus = Internals.getPropStatusesCtx(
				propStatusesRef.current,
				nodePath,
			)?.durationInFrames;
			if (
				durationStatus?.status !== 'static' ||
				durationStatus.codeValue !== undefined
			) {
				return null;
			}

			const key = stringifySequenceSubscriptionKey(nodePath);
			const overrideIdToNodePathMappings = mappingsRef.current;
			const sequence = sequencesRef.current.find((candidate) => {
				const overrideId = candidate.controls?.overrideId;
				const path = overrideId
					? overrideIdToNodePathMappings[overrideId]
					: undefined;
				return path && stringifySequenceSubscriptionKey(path) === key;
			});
			if (
				!sequence ||
				sequence.type === 'audio' ||
				sequence.type === 'video' ||
				!Number.isFinite(sequence.duration) ||
				sequence.duration <= 0
			) {
				return null;
			}

			return sequence.duration * sequence.sequencePlaybackRate;
		},
		[mappingsRef, propStatusesRef, sequencesRef],
	);
	return {
		clampTimingValue,
		clearTimingLimits,
		getLoopDurationChange,
		getLoopToggleError,
	};
};
