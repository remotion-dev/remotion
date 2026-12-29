import type {_InternalTypes, OverrideIdToNodePaths, TSequence} from 'remotion';
import type {
	EditorLayer,
	TimelineLoopDisplay,
} from './get-timeline-sequence-sort-key';
import {createTimelineRanges} from './keyframe-ranges';
import {sortItemsByCommitOrder} from './sort-by-commit-order';
import {createTimelineClock, createTimelineMapping} from './timeline-clock';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';

type SequenceTiming = {
	mapping: ReturnType<typeof createTimelineMapping>;
	hasRamp: boolean;
	parentOrigin: number;
	parentPlaybackRate: number;
	sequencePlaybackRate: number;
	cascadedStart: number;
	visibleStart: number;
	visibleDuration: number;
	depth: number;
	loopOwner: TSequence | null;
	mediaIterationStart: number;
	trackClip: TSequence | null;
	hasCollapsedConnectedCompositionAncestor: boolean;
	isFrozen: boolean;
};

type TimelineCalculationInput = {
	sequences: readonly TSequence[];
	overrideIdsToNodePaths: OverrideIdToNodePaths;
	compositions?: readonly _InternalTypes['AnyComposition'][];
	showConnectedCompositionChildren?: boolean;
};

type TimelineCalculation = {
	tracks: EditorLayer[];
	structure: {trackIndexById: ReadonlyMap<string, number>};
};

type TimelineCalculationSnapshot = {
	input: TimelineCalculationInput;
	result: TimelineCalculation;
};

const EMPTY_COMPOSITIONS: readonly _InternalTypes['AnyComposition'][] = [];

const calculateTimelineState = (
	{
		sequences,
		overrideIdsToNodePaths,
		compositions = EMPTY_COMPOSITIONS,
		showConnectedCompositionChildren = false,
	}: TimelineCalculationInput,
	previous: TimelineCalculationSnapshot | null,
): {
	result: TimelineCalculation;
	update: (input: TimelineCalculationInput) => TimelineCalculation | null;
} => {
	const registeredSequencesById = new Map(
		sequences.map((sequence) => [sequence.id, sequence]),
	);
	// Nested renderers can unregister a child after its parent during navigation.
	const completenessById = new Map<string, boolean>();
	const hasCompleteAncestors = (sequence: TSequence): boolean => {
		if (sequence.parent === null) {
			return true;
		}

		const cached = completenessById.get(sequence.id);
		if (cached !== undefined) {
			return cached;
		}

		const parent = registeredSequencesById.get(sequence.parent);
		const complete = parent !== undefined && hasCompleteAncestors(parent);
		completenessById.set(sequence.id, complete);
		return complete;
	};

	const completeSequences = sequences.filter(hasCompleteAncestors);
	const sortedSequences = sortItemsByCommitOrder(
		completeSequences,
		(sequence) => sequence.timelineOrder,
	);
	const connectedCompositionsBySequenceId = new Map<
		string,
		readonly _InternalTypes['AnyComposition'][]
	>();
	const compositionsByComponent = new Map<
		unknown,
		_InternalTypes['AnyComposition'][]
	>();
	for (const composition of compositions) {
		const component = composition.componentFromProps;
		if (
			component === null ||
			component === undefined ||
			(typeof component === 'number' && Number.isNaN(component))
		) {
			continue;
		}

		const connectedCompositions = compositionsByComponent.get(component);
		if (connectedCompositions) {
			connectedCompositions.push(composition);
		} else {
			compositionsByComponent.set(component, [composition]);
		}
	}

	for (const sequence of sortedSequences) {
		const connectedCompositions = compositionsByComponent.get(
			sequence.singleChildComponent,
		);
		if (connectedCompositions) {
			connectedCompositionsBySequenceId.set(
				sequence.id,
				connectedCompositions.slice(),
			);
		}
	}

	const sequencesById = new Map(
		sortedSequences.map((sequence) => [sequence.id, sequence]),
	);
	const childrenByParentId = new Map<string, TSequence[]>();
	for (const sequence of sortedSequences) {
		if (sequence.parent === null) {
			continue;
		}

		const siblings = childrenByParentId.get(sequence.parent);
		if (siblings) {
			siblings.push(sequence);
		} else {
			childrenByParentId.set(sequence.parent, [sequence]);
		}
	}

	const timelineRanges = createTimelineRanges(sequencesById);
	const timingsById = new Map<string, SequenceTiming>();
	const getTiming = (sequence: TSequence): SequenceTiming => {
		const cached = timingsById.get(sequence.id);
		if (cached) {
			return cached;
		}

		const parent =
			sequence.parent === null ? null : sequencesById.get(sequence.parent);
		if (sequence.parent !== null && !parent) {
			throw new TypeError('Parent not found for sequence ' + sequence.id);
		}

		const parentTiming = parent ? getTiming(parent) : null;
		const parentPlaybackRate = parentTiming?.sequencePlaybackRate ?? 1;
		const sequencePlaybackRate =
			parentPlaybackRate * sequence.sequencePlaybackRate;
		const parentTrimBefore = parent?.trimBefore ?? 0;
		const parentOrigin = parentTiming
			? parentTiming.cascadedStart - parentTrimBefore / parentPlaybackRate
			: 0;
		const parentMapping = parentTiming?.mapping ?? null;
		const toComposition = (frame: number) => {
			if (!parentMapping) {
				return parentTiming
					? parentTiming.cascadedStart +
							(frame - parentTrimBefore) / parentPlaybackRate
					: frame;
			}

			const mapped = parentMapping.toComposition(frame);
			return Number.isFinite(mapped)
				? mapped
				: parentTiming!.visibleStart + parentTiming!.visibleDuration;
		};

		const cascadedStart = toComposition(sequence.from);
		const visibleStart = Math.max(
			parentTiming?.visibleStart ?? 0,
			cascadedStart,
		);
		const end = toComposition(sequence.from + sequence.duration);
		// Media applies its own rate to decoding only. Its enclosing Sequence
		// and callback keyframes continue to use the unretimed input clock.
		const mapping = createTimelineMapping({
			sequence,
			parent: parentMapping,
			parentOrigin,
			parentRate: parentPlaybackRate,
		});
		const visibleDuration = Math.max(
			0,
			(parentTiming
				? Math.min(
						end,
						parentTiming.visibleStart + parentTiming.visibleDuration,
					)
				: end) - visibleStart,
		);
		const loopOwner = sequence.loopDisplay
			? sequence
			: (parentTiming?.loopOwner ?? null);
		const mediaIterationStart = sequence.loopDisplay
			? cascadedStart
			: parentTiming?.loopOwner
				? Math.max(parentTiming.mediaIterationStart, cascadedStart)
				: cascadedStart;
		// A series clip and its interactive component can represent the same
		// connected composition, with hidden transition wrappers between them.
		const trackClip =
			sequence.timelineTrack?.role === 'clip'
				? sequence
				: parentTiming?.trackClip &&
					  (!sequence.showInTimeline ||
							sequence.singleChildComponent ===
								parentTiming.trackClip.singleChildComponent)
					? parentTiming.trackClip
					: null;
		const timing: SequenceTiming = {
			mapping,
			hasRamp: Boolean(sequence.playbackRateCurve || parentTiming?.hasRamp),
			parentOrigin,
			parentPlaybackRate,
			sequencePlaybackRate,
			cascadedStart,
			visibleStart,
			visibleDuration,
			depth: parentTiming
				? parentTiming.depth + (parent!.showInTimeline ? 1 : 0)
				: 0,
			loopOwner,
			mediaIterationStart,
			trackClip,
			hasCollapsedConnectedCompositionAncestor: parent
				? parentTiming!.hasCollapsedConnectedCompositionAncestor ||
					(connectedCompositionsBySequenceId.has(parent.id) &&
						!(
							showConnectedCompositionChildren &&
							(parent.timelineTrack?.role === 'track' ||
								parentTiming!.trackClip?.singleChildComponent ===
									parent.singleChildComponent)
						))
				: false,
			isFrozen:
				sequence.frozenFrame !== null || (parentTiming?.isFrozen ?? false),
		};
		timingsById.set(sequence.id, timing);
		return timing;
	};

	const timelineSequences = sortedSequences.filter(
		(sequence) => !getTiming(sequence).hasCollapsedConnectedCompositionAncestor,
	);

	const getTrack = (sequence: TSequence): EditorLayer => {
		const timing = getTiming(sequence);
		const parentTiming =
			sequence.parent === null
				? null
				: getTiming(sequencesById.get(sequence.parent)!);
		const {
			cascadedStart,
			parentPlaybackRate,
			sequencePlaybackRate,
			visibleStart,
			visibleDuration,
		} = timing;
		const cascadedStartWithTrim =
			cascadedStart - (sequence.trimBefore ?? 0) / sequencePlaybackRate;
		let displayDuration = visibleDuration;
		if (
			sequence.autoDuration &&
			!timing.isFrozen &&
			timing.loopOwner === null
		) {
			// Keep runtime timings intact: capping the parent would change child
			// clocks and mounting. Only the container's displayed bar is shortened.
			let end = visibleStart;
			for (const child of childrenByParentId.get(sequence.id) ?? []) {
				end = Math.max(
					end,
					timing.mapping
						? timing.mapping.toComposition(
								child.from + (child.unclippedDuration ?? child.duration),
							)
						: getTiming(child).cascadedStart +
								(child.unclippedDuration ?? child.duration) /
									sequencePlaybackRate,
				);
			}

			displayDuration = Math.min(visibleDuration, end - visibleStart);
		}

		let loopDisplay: TimelineLoopDisplay | undefined;
		if (
			sequence.loopDisplay ||
			sequence.type === 'audio' ||
			sequence.type === 'video' ||
			(sequence.type === 'image' && sequence.animated !== null)
		) {
			const owner = timing.loopOwner;
			if (owner?.loopDisplay) {
				const ownerTiming = getTiming(owner);
				let durationInFrames =
					owner.loopDisplay.durationInFrames / ownerTiming.parentPlaybackRate;
				const origin =
					timing.mediaIterationStart +
					owner.loopDisplay.startOffset / ownerTiming.parentPlaybackRate;
				let start = Math.max(0, origin);
				let end = origin + durationInFrames * owner.loopDisplay.numberOfTimes;
				if (timing.hasRamp && parentTiming) {
					start = Math.max(start, visibleStart);
					// The inverse mapping selects the first occurrence. A looping
					// parent can revisit a shorter child, with gaps between passes.
					end = parentTiming.loopOwner
						? (timelineRanges.getLastVisibleEnd(sequence) ?? start)
						: visibleStart + visibleDuration;
					if (sequence.loopDisplay && parentTiming.mapping) {
						const firstReset = parentTiming.mapping.toComposition(
							sequence.from +
								sequence.loopDisplay.startOffset +
								sequence.loopDisplay.durationInFrames,
						);
						if (Number.isFinite(firstReset) && firstReset > origin) {
							durationInFrames = firstReset - origin;
						}
					}
				} else if (owner.parent !== null) {
					const loopParentTiming = getTiming(sequencesById.get(owner.parent)!);
					start = Math.max(start, loopParentTiming.visibleStart);
					end = Math.min(
						end,
						loopParentTiming.visibleStart + loopParentTiming.visibleDuration,
					);
				}

				loopDisplay = {
					sourceDurationInFrames: owner.loopDisplay.sourceDurationInFrames,
					durationInFrames,
					numberOfTimes: Math.max(0, end - start) / durationInFrames,
					startOffset: start - visibleStart,
					phaseOffsetInFrames: (start - origin) % durationInFrames,
					mediaOffsetInFrames: visibleStart - timing.mediaIterationStart,
				};
			}
		}

		const overrideId = sequence.controls?.overrideId ?? null;
		const nodePath = overrideId ? overrideIdsToNodePaths[overrideId] : null;
		const hasKeyframeRows =
			sequence.controls !== null || sequence.effects.length > 0;
		const connectedCompositions =
			connectedCompositionsBySequenceId.get(sequence.id) ?? [];

		const sequenceFrameOffset = timing.mapping
			? timing.mapping.toLocal(visibleStart)
			: (visibleStart - cascadedStartWithTrim) * sequencePlaybackRate;
		const waveformOrigin =
			timing.hasRamp &&
			parentTiming?.loopOwner &&
			(sequence.type === 'audio' || sequence.type === 'video')
				? visibleStart
				: null;
		const layerTiming =
			timing.hasRamp ||
			sequence.controls?.schema.playbackRate ||
			sequence.type === 'audio' ||
			sequence.type === 'video'
				? timelineRanges.getLayerTiming(sequence, waveformOrigin)
				: null;
		const timelineClock =
			timing.hasRamp && layerTiming
				? createTimelineClock({
						sequence,
						getRanges: layerTiming.getRanges,
						hasLoopingParent: waveformOrigin !== null,
						parent: parentTiming?.mapping ?? null,
						local: timing.mapping,
						visibleStart,
						sequenceFrameOffset,
						sequencePlaybackRate,
					})
				: null;
		const track: EditorLayer = {
			...(connectedCompositions.length > 0 ? {connectedCompositions} : {}),
			sequence: {
				...sequence,
				...(layerTiming ? {keyframeTiming: layerTiming.keyframeTiming} : {}),
				timelineClock,
				from: visibleStart,
				sequencePlaybackRate,
				premountDisplay:
					sequence.premountDisplay === null
						? null
						: sequence.premountDisplay / parentPlaybackRate,
				postmountDisplay:
					sequence.postmountDisplay === null
						? null
						: sequence.postmountDisplay / parentPlaybackRate,
				duration: displayDuration,
				loopDisplay,
			},
			depth: timing.depth,
			cascadedStart,
			localStart: sequence.from,
			parentVisibleStart: parentTiming?.visibleStart ?? 0,
			parentVisibleEnd: parentTiming
				? parentTiming.visibleStart + parentTiming.visibleDuration
				: null,
			keyframeDisplayOffset: hasKeyframeRows
				? parentTiming?.mapping
					? cascadedStart - sequence.from / parentPlaybackRate
					: timing.parentOrigin
				: 0,
			sequenceFrameOffset,
			keyframePlaybackRate: parentPlaybackRate,
			nodePathInfo: nodePath
				? {
						sequenceSubscriptionKey: {
							...nodePath,
							videoConfigValues: sequence.controls?.videoConfigValues ?? null,
						},
						auxiliaryKeys: [],
						index: 0,
						numberOfSequencesWithThisNodePath: 0,
						supportsEffects: sequence.controls?.supportsEffects === true,
					}
				: null,
		};
		return track;
	};

	const tracks = timelineSequences.map(getTrack);

	const sequenceRanks = new Map<string, number>();
	for (let i = 0; i < tracks.length; i++) {
		sequenceRanks.set(tracks[i].sequence.id, i);
	}

	const tracksById = new Map(tracks.map((track) => [track.sequence.id, track]));
	const sortKeysById = new Map<string, string>();
	const getSortKey = (track: EditorLayer): string => {
		const cached = sortKeysById.get(track.sequence.id);
		if (cached !== undefined) {
			return cached;
		}

		const rank = sequenceRanks.get(track.sequence.id) ?? 0;
		const id = String(rank).padStart(6, '0');
		const parent =
			track.sequence.parent !== null
				? tracksById.get(track.sequence.parent)
				: null;
		const key = parent ? `${getSortKey(parent)}-${id}` : id;
		sortKeysById.set(track.sequence.id, key);
		return key;
	};

	const sortedTracks: EditorLayer[] = tracks
		.map((track) => ({track, sortKey: getSortKey(track)}))
		.sort((a, b) => a.sortKey.localeCompare(b.sortKey))
		.map(({track}) => track);

	const nodePathIndexCounters = new Map<string, number>();

	let currentTracks = sortedTracks
		.map((track): EditorLayer => {
			if (track.nodePathInfo === null) {
				return track;
			}

			const key = timelineSequenceNodePathToKey(
				track.nodePathInfo.sequenceSubscriptionKey,
			);
			const index = nodePathIndexCounters.get(key) ?? 0;
			nodePathIndexCounters.set(key, index + 1);
			return {
				...track,
				nodePathInfo: {
					sequenceSubscriptionKey: track.nodePathInfo.sequenceSubscriptionKey,
					auxiliaryKeys: track.nodePathInfo.auxiliaryKeys,
					index,
					numberOfSequencesWithThisNodePath: 0,
					supportsEffects: track.nodePathInfo.supportsEffects,
				},
			};
		})
		.map((track) => {
			if (track.nodePathInfo === null) {
				return track;
			}

			const key = timelineSequenceNodePathToKey(
				track.nodePathInfo.sequenceSubscriptionKey,
			);

			return {
				...track,
				nodePathInfo: {
					sequenceSubscriptionKey: track.nodePathInfo.sequenceSubscriptionKey,
					auxiliaryKeys: track.nodePathInfo.auxiliaryKeys,
					index: track.nodePathInfo.index,
					numberOfSequencesWithThisNodePath:
						nodePathIndexCounters.get(key) ?? 0,
					supportsEffects: track.nodePathInfo.supportsEffects,
				},
			};
		});

	if (
		previous !== null &&
		previous.input.overrideIdsToNodePaths === overrideIdsToNodePaths &&
		(previous.input.compositions ?? EMPTY_COMPOSITIONS) === compositions
	) {
		const {result: previousResult} = previous;
		const previousSequencesById = new Map(
			previous.input.sequences.map((sequence) => [sequence.id, sequence]),
		);
		// Rebuilding the hierarchy does not invalidate unchanged track snapshots.
		// Keep this ownership here so every consumer receives the same identities.
		currentTracks = currentTracks.map((track) => {
			const previousIndex = previousResult.structure.trackIndexById.get(
				track.sequence.id,
			);
			if (previousIndex === undefined) {
				return track;
			}

			const oldTrack = previousResult.tracks[previousIndex];
			// Matching source and mapping references also preserve controls, path
			// details and video config; only the path's index and count can change.
			const oldNodePath = oldTrack.nodePathInfo;
			const nodePath = track.nodePathInfo;
			const oldLoop = oldTrack.sequence.loopDisplay;
			const loop = track.sequence.loopDisplay;
			if (
				sequencesById.get(track.sequence.id) !==
					previousSequencesById.get(track.sequence.id) ||
				oldTrack.depth !== track.depth ||
				oldTrack.cascadedStart !== track.cascadedStart ||
				oldTrack.localStart !== track.localStart ||
				oldTrack.parentVisibleStart !== track.parentVisibleStart ||
				oldTrack.parentVisibleEnd !== track.parentVisibleEnd ||
				oldTrack.keyframeDisplayOffset !== track.keyframeDisplayOffset ||
				oldTrack.keyframePlaybackRate !== track.keyframePlaybackRate ||
				oldTrack.sequenceFrameOffset !== track.sequenceFrameOffset ||
				oldTrack.sequence.from !== track.sequence.from ||
				oldTrack.sequence.duration !== track.sequence.duration ||
				oldTrack.sequence.sequencePlaybackRate !==
					track.sequence.sequencePlaybackRate ||
				oldTrack.sequence.premountDisplay !== track.sequence.premountDisplay ||
				oldTrack.sequence.postmountDisplay !==
					track.sequence.postmountDisplay ||
				(oldNodePath === null) !== (nodePath === null) ||
				oldNodePath?.index !== nodePath?.index ||
				oldNodePath?.numberOfSequencesWithThisNodePath !==
					nodePath?.numberOfSequencesWithThisNodePath ||
				(oldLoop === undefined) !== (loop === undefined) ||
				(oldLoop !== undefined &&
					loop !== undefined &&
					(oldLoop.sourceDurationInFrames !== loop.sourceDurationInFrames ||
						oldLoop.durationInFrames !== loop.durationInFrames ||
						oldLoop.numberOfTimes !== loop.numberOfTimes ||
						oldLoop.startOffset !== loop.startOffset ||
						oldLoop.phaseOffsetInFrames !== loop.phaseOffsetInFrames ||
						oldLoop.mediaOffsetInFrames !== loop.mediaOffsetInFrames))
			) {
				return track;
			}

			// A nested loop can change the callback clock without changing the clip's visible geometry.
			if (
				track.sequence.timelineClock ||
				oldTrack.sequence.timelineClock ||
				track.sequence.type === 'audio' ||
				track.sequence.type === 'video'
			) {
				let parentId = track.sequence.parent;
				while (parentId !== null) {
					const parent = sequencesById.get(parentId)!;
					if (previousSequencesById.get(parentId) !== parent) return track;
					parentId = parent.parent;
				}
			}

			return oldTrack;
		});
	}

	const trackIndexById = new Map(
		currentTracks.map((track, index) => [track.sequence.id, index]),
	);
	const structure = {trackIndexById};
	let currentSequences = sequences;
	const update = (
		input: TimelineCalculationInput,
	): TimelineCalculation | null => {
		if (
			input.overrideIdsToNodePaths !== overrideIdsToNodePaths ||
			(input.compositions ?? EMPTY_COMPOSITIONS) !== compositions ||
			(input.showConnectedCompositionChildren ?? false) !==
				showConnectedCompositionChildren
		) {
			return null;
		}

		if (
			input.sequences.length !== currentSequences.length ||
			sequencesById.size !== currentSequences.length
		) {
			return null;
		}

		const changed: TSequence[] = [];
		for (let i = 0; i < input.sequences.length; i++) {
			const sequence = input.sequences[i];
			const previousSequence = currentSequences[i];
			if (sequence === previousSequence) {
				continue;
			}

			// Retain ordering and node-path indexes only for ordinary media leaves.
			// Changes to registrations, controls or hierarchy need a full rebuild.
			if (
				sequence.id !== previousSequence.id ||
				(sequence.type !== 'audio' && sequence.type !== 'video') ||
				sequence.frozenMediaFrame !== null ||
				sequence.autoDuration ||
				sequence.isInsideSeries ||
				sequence.timelineTrack !== undefined ||
				childrenByParentId.has(sequence.id) ||
				!trackIndexById.has(sequence.id)
			) {
				return null;
			}

			const keys = Object.keys(sequence);
			if (keys.length !== Object.keys(previousSequence).length) {
				return null;
			}

			for (const key of keys) {
				if (!Object.hasOwn(previousSequence, key)) {
					return null;
				}

				if (
					key === 'from' ||
					key === 'duration' ||
					key === 'trimBefore' ||
					key === 'startMediaFrom' ||
					key === 'mediaFrameAtSequenceZero'
				) {
					continue;
				}

				if (
					sequence[key as keyof TSequence] !==
					previousSequence[key as keyof TSequence]
				) {
					return null;
				}
			}

			const timing = timingsById.get(sequence.id)!;
			if (timing.loopOwner !== null || timing.isFrozen) {
				return null;
			}

			// Only an immediate child's duration contributes to an inferred bar.
			// A fixed Series.Sequence insulates its Series from a nested media trim.
			if (
				sequence.parent !== null &&
				sequencesById.get(sequence.parent)!.autoDuration
			) {
				return null;
			}

			changed.push(sequence);
		}

		if (changed.length > 0) {
			const nextTracks = currentTracks.slice();
			for (const sequence of changed) {
				const index = trackIndexById.get(sequence.id)!;
				const previousTrack = currentTracks[index];
				sequencesById.set(sequence.id, sequence);
				timingsById.delete(sequence.id);
				const track = getTrack(sequence);
				if (
					track.sequence.duration > 0 !==
					previousTrack.sequence.duration > 0
				) {
					return null;
				}

				nextTracks[index] = {
					...track,
					nodePathInfo: previousTrack.nodePathInfo,
				};
			}

			currentTracks = nextTracks;
		}

		currentSequences = input.sequences;
		return {
			tracks: currentTracks,
			structure,
		};
	};

	return {
		result: {tracks: currentTracks, structure},
		update,
	};
};

// One instance belongs to one timeline. Compatible commits reuse the
// hierarchy, timing cache, sort order and node-path indexes from its last rebuild.
export const createTimelineCalculator = () => {
	let state: ReturnType<typeof calculateTimelineState> | null = null;
	let previous: TimelineCalculationSnapshot | null = null;
	return (input: TimelineCalculationInput): TimelineCalculation => {
		if (
			previous !== null &&
			input.sequences === previous.input.sequences &&
			input.overrideIdsToNodePaths === previous.input.overrideIdsToNodePaths &&
			(input.compositions ?? EMPTY_COMPOSITIONS) ===
				(previous.input.compositions ?? EMPTY_COMPOSITIONS) &&
			(input.showConnectedCompositionChildren ?? false) ===
				(previous.input.showConnectedCompositionChildren ?? false)
		) {
			return previous.result;
		}

		const updated = state?.update(input) ?? null;
		if (updated !== null) {
			previous = {input, result: updated};
			return updated;
		}

		state = calculateTimelineState(input, previous);
		previous = {input, result: state.result};
		return state.result;
	};
};
