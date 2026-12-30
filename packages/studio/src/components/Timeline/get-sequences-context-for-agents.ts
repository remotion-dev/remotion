import {findEditorLayers, getEditorMarkers} from '@remotion/sdk';
import {NoReactInternals} from 'remotion/no-react';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';

type Selection = {
	readonly nodePathInfos: readonly SequenceNodePathInfo[];
	readonly tracks: readonly EditorLayer[];
};

const getSelectedLayers = ({nodePathInfos, tracks}: Selection) =>
	findEditorLayers({layers: tracks, nodePathInfos}).filter(
		NoReactInternals.truthy,
	);

const getSequenceContextForAgents = async (track: EditorLayer) => {
	const stack = track.sequence.getStack();
	if (!stack) {
		return null;
	}

	const location = await getOriginalLocationFromStack(stack).catch(() => null);
	return formatContextForAgents({
		location,
		name:
			track.sequence.displayName ||
			track.sequence.controls?.componentName ||
			null,
		root: window.remotion_cwd,
	});
};

export const getSequencesContextForAgents = async (selection: Selection) => {
	const contexts = await Promise.all(
		getSelectedLayers(selection).map(getSequenceContextForAgents),
	);
	// Programmatically duplicated sequences share the same source location.
	const uniqueContexts = [...new Set(contexts.filter(NoReactInternals.truthy))];

	return uniqueContexts.length === 0 ? null : uniqueContexts.join('\n');
};

export const getMarkersContextForAgents = async (selection: Selection) => {
	const markers = getEditorMarkers(getSelectedLayers(selection));
	const contexts = await Promise.all(
		markers.map(async (marker) => {
			const start = `${Math.round(marker.from)}f`;
			const frames =
				marker.durationInFrames > 1
					? `${start} – ${Math.round(marker.endFrame)}f`
					: start;
			const comment = marker.children?.trim().replace(/\s+/g, ' ');
			const source = await getSequenceContextForAgents(marker.track);
			return `${source ?? marker.name ?? '<Marker>'}\n  ${frames}${comment ? ' — ' + comment : ''}`;
		}),
	);

	return contexts.join('\n') || null;
};
