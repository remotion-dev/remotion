import {expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import path from 'node:path';

const layersMdxPath = path.resolve(
	import.meta.dir,
	'../../docs/sdk/layers.mdx',
);
const layersMdx = readFileSync(layersMdxPath, 'utf8');

type TimelineTrackMeta = {
	readonly id: string;
	readonly name: string;
	readonly role: 'track' | 'clip' | 'transition' | 'overlay';
	readonly seriesOffset: number | null;
};

type StubLayer = {
	readonly depth: number;
	readonly cascadedStart: number;
	readonly localStart: number;
	readonly keyframePlaybackRate: number;
	readonly nodePathInfo: {
		readonly sequenceSubscriptionKey: {
			readonly absolutePath: string;
			readonly nodePath: readonly number[];
		};
	} | null;
	readonly sequence: {
		readonly id: string;
		readonly parent: string | null;
		readonly showInTimeline: boolean;
		readonly duration: number;
		readonly from: number;
		readonly trimBefore: number | null;
		readonly sequencePlaybackRate: number;
		readonly displayName: string;
		readonly timelineTrack?: TimelineTrackMeta;
		readonly loopDisplay?: {
			readonly durationInFrames: number;
			readonly numberOfTimes: number;
			readonly startOffset: number;
		};
		readonly frozenFrame: number | null;
	};
};

type TimelineRow =
	| {
			readonly kind: 'layer';
			readonly layer: StubLayer;
			readonly depth: number;
	  }
	| {
			readonly kind: 'track';
			readonly container: StubLayer;
			readonly clips: readonly StubLayer[];
			readonly transitions: readonly StubLayer[];
			readonly overlays: readonly StubLayer[];
			readonly depth: number;
	  };

type MoveTiming = {
	readonly from: number;
	readonly durationInFrames: number;
	readonly playbackRate: number;
	readonly trimBefore: number;
	readonly name: string;
};

type ReorderCall = {
	readonly position: string;
	readonly timings: readonly MoveTiming[];
};

const extractFence = (title: string): string => {
	const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const match = layersMdx.match(
		new RegExp('```ts twoslash title="' + escaped + '"\\r?\\n([\\s\\S]*?)```'),
	);
	if (!match) {
		throw new Error(`Could not find code block "${title}" in layers.mdx`);
	}

	return match[1];
};

const makeLayer = ({
	id,
	parent = null,
	depth = 0,
	from = 0,
	duration = 60,
	cascadedStart = from,
	localStart = from,
	keyframePlaybackRate = 1,
	sequencePlaybackRate = 1,
	trimBefore = null,
	showInTimeline = true,
	timelineTrack,
	loopDisplay,
	frozenFrame = null,
	nodePath = [0],
}: {
	readonly id: string;
	readonly parent?: string | null;
	readonly depth?: number;
	readonly from?: number;
	readonly duration?: number;
	readonly cascadedStart?: number;
	readonly localStart?: number;
	readonly keyframePlaybackRate?: number;
	readonly sequencePlaybackRate?: number;
	readonly trimBefore?: number | null;
	readonly showInTimeline?: boolean;
	readonly timelineTrack?: TimelineTrackMeta;
	readonly loopDisplay?: StubLayer['sequence']['loopDisplay'];
	readonly frozenFrame?: number | null;
	readonly nodePath?: readonly number[];
}): StubLayer => ({
	depth,
	cascadedStart,
	localStart,
	keyframePlaybackRate,
	nodePathInfo: {
		sequenceSubscriptionKey: {
			absolutePath: '/src/Video.tsx',
			nodePath,
		},
	},
	sequence: {
		id,
		parent,
		showInTimeline,
		duration,
		from,
		trimBefore,
		sequencePlaybackRate,
		displayName: id,
		timelineTrack,
		loopDisplay,
		frozenFrame,
	},
});

const loadBuildTimelineRows = async () => {
	const raw = extractFence('build-timeline-rows.ts');
	const stripped = raw
		.replace(/import type \{EditorLayer\} from '@remotion\/sdk';/, '')
		.replace(/export type TimelineRow =[\s\S]*?;\r?\n\r?\n/, '')
		.replace(/export const buildTimelineRows/, 'const buildTimelineRows');
	const transpiler = new Bun.Transpiler({loader: 'ts'});
	const js = transpiler.transformSync(
		`${stripped}\nexport {buildTimelineRows};`,
	);
	const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
	const mod = (await import(url)) as {
		buildTimelineRows: (layers: readonly StubLayer[]) => TimelineRow[];
	};
	return mod.buildTimelineRows;
};

const loadMoveLayerIntoTrack = async (
	onReorder: (call: ReorderCall) => void,
) => {
	const raw = extractFence('move-to-track.ts');
	const afterCut = raw.split('// ---cut---')[1];
	if (!afterCut) {
		throw new Error('Expected // ---cut--- marker in move-to-track.ts');
	}

	const stripped = afterCut
		.replace(
			/import \{applyCodemodChanges, reorderNodes\} from '@remotion\/codemods';/,
			'',
		)
		.replace(/export const moveLayerIntoTrack/, 'const moveLayerIntoTrack');
	const transpiler = new Bun.Transpiler({loader: 'ts'});
	const js = transpiler.transformSync(
		`export const makeMove = ({controller, getProject, commit, applyCodemodChanges, reorderNodes}) => {\n${stripped}\nreturn moveLayerIntoTrack;\n};`,
	);
	const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
	const mod = (await import(url)) as {
		makeMove: (deps: {
			controller: {queueSequenceNodePathRemappings: () => void};
			getProject: () => Record<string, unknown>;
			commit: () => Promise<void>;
			applyCodemodChanges: () => Record<string, unknown>;
			reorderNodes: (options: ReorderCall) => {
				changes: unknown[];
				nodePathRemappings: unknown[];
			};
		}) => (
			layer: StubLayer,
			targetTrack: StubLayer,
			targetFrom: number,
		) => Promise<void>;
	};
	return mod.makeMove({
		controller: {queueSequenceNodePathRemappings: () => {}},
		getProject: () => ({}),
		commit: async () => {},
		applyCodemodChanges: () => ({}),
		reorderNodes: (options) => {
			onReorder(options);
			return {changes: [], nodePathRemappings: []};
		},
	});
};

test('buildTimelineRows groups tracks, nested layers, hidden/looped/frozen tracks, and TransitionSeries', async () => {
	const buildTimelineRows = await loadBuildTimelineRows();
	const layers: StubLayer[] = [
		makeLayer({
			id: 'scenes',
			timelineTrack: {
				id: 't1',
				name: 'Scenes',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'clip-1',
			parent: 'scenes',
			depth: 1,
			timelineTrack: {
				id: 't1',
				name: 'Scenes',
				role: 'clip',
				seriesOffset: null,
			},
		}),
		makeLayer({id: 'nested-title', parent: 'clip-1', depth: 2}),
		makeLayer({
			id: 'clip-2',
			parent: 'scenes',
			depth: 1,
			from: 60,
			timelineTrack: {
				id: 't1',
				name: 'Scenes',
				role: 'clip',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'empty-track',
			timelineTrack: {
				id: 't2',
				name: 'Audio',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'hidden-track',
			showInTimeline: false,
			timelineTrack: {
				id: 't3',
				name: 'Hidden',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'hidden-clip',
			parent: 'hidden-track',
			depth: 1,
			timelineTrack: {
				id: 't3',
				name: 'Hidden',
				role: 'clip',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'looped-track',
			loopDisplay: {durationInFrames: 30, numberOfTimes: 2, startOffset: 0},
			timelineTrack: {
				id: 't4',
				name: 'Loop',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'looped-clip',
			parent: 'looped-track',
			depth: 1,
			timelineTrack: {id: 't4', name: 'Loop', role: 'clip', seriesOffset: null},
		}),
		makeLayer({
			id: 'frozen-track',
			frozenFrame: 12,
			timelineTrack: {
				id: 't5',
				name: 'Frozen',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'frozen-clip',
			parent: 'frozen-track',
			depth: 1,
			timelineTrack: {
				id: 't5',
				name: 'Frozen',
				role: 'clip',
				seriesOffset: null,
			},
		}),
		makeLayer({id: 'standalone'}),
		makeLayer({id: 'marker', showInTimeline: false}),
		makeLayer({id: 'zero-duration', duration: 0}),
		makeLayer({
			id: 'ts',
			timelineTrack: {
				id: 't6',
				name: '<TransitionSeries>',
				role: 'track',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'ts-enter',
			parent: 'ts',
			depth: 1,
			duration: 15,
			timelineTrack: {
				id: 't6',
				name: '<TransitionSeries>',
				role: 'transition',
				seriesOffset: null,
			},
		}),
		makeLayer({
			id: 'ts-clip-1',
			parent: 'ts',
			depth: 1,
			timelineTrack: {
				id: 't6',
				name: '<TransitionSeries>',
				role: 'clip',
				seriesOffset: 0,
			},
		}),
		makeLayer({
			id: 'ts-overlay',
			parent: 'ts',
			depth: 1,
			duration: 20,
			timelineTrack: {
				id: 't6',
				name: '<TransitionSeries>',
				role: 'overlay',
				seriesOffset: null,
			},
		}),
	];

	const rows = buildTimelineRows(layers);
	expect(
		rows.map((row) =>
			row.kind === 'layer'
				? {kind: 'layer', id: row.layer.sequence.id, depth: row.depth}
				: {
						kind: 'track',
						id: row.container.sequence.id,
						depth: row.depth,
						clips: row.clips.map((c) => c.sequence.id),
						transitions: row.transitions.map((t) => t.sequence.id),
						overlays: row.overlays.map((o) => o.sequence.id),
					},
		),
	).toEqual([
		{
			kind: 'track',
			id: 'scenes',
			depth: 0,
			clips: ['clip-1', 'clip-2'],
			transitions: [],
			overlays: [],
		},
		{kind: 'layer', id: 'nested-title', depth: 1},
		{
			kind: 'track',
			id: 'empty-track',
			depth: 0,
			clips: [],
			transitions: [],
			overlays: [],
		},
		{kind: 'layer', id: 'looped-track', depth: 0},
		{kind: 'layer', id: 'frozen-track', depth: 0},
		{kind: 'layer', id: 'standalone', depth: 0},
		{
			kind: 'track',
			id: 'ts',
			depth: 0,
			clips: ['ts-clip-1'],
			transitions: ['ts-enter'],
			overlays: ['ts-overlay'],
		},
	]);
});

test('moveLayerIntoTrack preserves composition duration across playback rates', async () => {
	const calls: ReorderCall[] = [];
	const moveLayerIntoTrack = await loadMoveLayerIntoTrack((call) => {
		calls.push(call);
	});

	const cases = [
		{
			label: '2x parent to 1x track',
			clipDuration: 30,
			sourceParentRate: 2,
			targetTrackRate: 1,
			targetFrom: 40,
			targetCascadedStart: 10,
			targetTrimBefore: 0,
		},
		{
			label: '1x parent to 2x track',
			clipDuration: 30,
			sourceParentRate: 1,
			targetTrackRate: 2,
			targetFrom: 20,
			targetCascadedStart: 5,
			targetTrimBefore: 4,
		},
		{
			label: '3x parent to 2x track',
			clipDuration: 20,
			sourceParentRate: 3,
			targetTrackRate: 2,
			targetFrom: 50,
			targetCascadedStart: 0,
			targetTrimBefore: 0,
		},
	];

	for (const c of cases) {
		calls.length = 0;
		const layer = makeLayer({
			id: c.label,
			duration: c.clipDuration,
			keyframePlaybackRate: c.sourceParentRate,
			localStart: 12,
			nodePath: [0, 1],
		});
		const targetTrack = makeLayer({
			id: 'dest-track',
			from: c.targetCascadedStart,
			duration: 100,
			cascadedStart: c.targetCascadedStart,
			trimBefore: c.targetTrimBefore,
			sequencePlaybackRate: c.targetTrackRate,
			timelineTrack: {
				id: 'dest',
				name: 'Dest',
				role: 'track',
				seriesOffset: null,
			},
			nodePath: [0, 2],
		});

		await moveLayerIntoTrack(layer, targetTrack, c.targetFrom);
		expect(calls).toHaveLength(1);
		const timing = calls[0].timings[0];

		// Sequence.durationInFrames is in the wrapper's child clock; dividing by
		// wrapper.playbackRate gives its length in the destination track clock,
		// and dividing by targetTrackRate gives its visible composition duration.
		const parentDuration = timing.durationInFrames / timing.playbackRate;
		const compositionStart =
			c.targetCascadedStart +
			(timing.from - c.targetTrimBefore) / c.targetTrackRate;
		const compositionDuration = parentDuration / c.targetTrackRate;
		const compositionEnd = compositionStart + compositionDuration;
		const adjacentClipStart = c.targetFrom + c.clipDuration;
		const trackEnd = targetTrack.sequence.from + targetTrack.sequence.duration;

		expect(compositionStart).toBeCloseTo(c.targetFrom, 10);
		expect(compositionStart).toBeGreaterThanOrEqual(targetTrack.sequence.from);
		expect(compositionDuration).toBeCloseTo(c.clipDuration, 10);
		expect(compositionEnd).toBeLessThanOrEqual(trackEnd);
		// Scaling durationInFrames by targetTrackRate instead of sourceParentRate
		// would double the wrapper's length for 1x -> 2x and overlap adjacent clips.
		expect(compositionEnd).toBeCloseTo(adjacentClipStart, 10);
		expect(timing.durationInFrames).toBeCloseTo(
			c.clipDuration * c.sourceParentRate,
			10,
		);
		expect(timing.playbackRate).toBeCloseTo(
			c.sourceParentRate / c.targetTrackRate,
			10,
		);
		expect(timing.from).toBeCloseTo(
			(c.targetFrom - c.targetCascadedStart) * c.targetTrackRate +
				c.targetTrimBefore,
			10,
		);
	}
});
