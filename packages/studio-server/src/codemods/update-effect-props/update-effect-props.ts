import {
	CodemodsInternals,
	updateEffectProps as updateEffectPropsInProject,
	type EffectArrayElement,
	type EffectPropUpdate,
	type PropDelta,
	type UpdateEffectPropsResult,
} from '@remotion/codemods';
import type {InteractivitySchema, SequenceNodePath} from 'remotion';

export type {
	EffectArrayElement,
	EffectPropUpdate,
	PropDelta,
	UpdateEffectPropsResult,
};

export const {enumerateEffectArrayElements}: typeof CodemodsInternals =
	CodemodsInternals;

export const updateEffectProps = ({
	input,
	sequenceNodePath,
	effectIndex,
	update,
	schema,
}: {
	input: string;
	sequenceNodePath: SequenceNodePath;
	effectIndex: number;
	update: EffectPropUpdate;
	schema: InteractivitySchema;
}) => {
	const result = updateEffectPropsInProject({
		project: {files: {'source.tsx': input}, rootDir: '/'},
		effect: {filePath: 'source.tsx', nodePath: sequenceNodePath, effectIndex},
		updates: [update],
		schema,
	});
	return {
		...result.results[0],
		nodePathRemappings: result.nodePathRemappings.map(
			({filePath: _filePath, ...remapping}) => remapping,
		),
		updatedNodePath: result.updatedEffect.nodePath,
		output: result.changes[0]?.nextContents ?? input,
	};
};
