import type {EditorKeyframeChange} from '@remotion/sdk';
import type {SequencePropsSubscriptionKey} from 'remotion';
import {Internals} from 'remotion';

type KeyframeOperation = Extract<
	EditorKeyframeChange['operation'],
	{readonly frame: number}
>;

export const getKeyframeRequests = <Operation extends KeyframeOperation>(
	keyframes: readonly {
		readonly fileName: string;
		readonly nodePath: SequencePropsSubscriptionKey;
		readonly change: EditorKeyframeChange<Operation>;
	}[],
) => {
	const uniqueKeyframes = new Map(
		keyframes.map((keyframe) => [
			JSON.stringify([
				Internals.makeSequencePropsSubscriptionKey(keyframe.nodePath),
				keyframe.change.effectIndex,
				keyframe.change.key,
				keyframe.change.operation.frame,
			]),
			keyframe,
		]),
	);
	const requests = [...uniqueKeyframes.values()].map(
		({fileName, nodePath, change}) => {
			const {type: _, frame, ...operation} = change.operation;
			return {
				effectIndex: change.effectIndex,
				keyframe: {
					...operation,
					fileName,
					nodePath,
					fieldKey: change.key,
					sourceFrame: frame,
					schema: change.schema,
				},
			};
		},
	);
	return {
		sequenceKeyframes: requests.flatMap(({effectIndex, keyframe}) =>
			effectIndex === null ? [keyframe] : [],
		),
		effectKeyframes: requests.flatMap(({effectIndex, keyframe}) =>
			effectIndex === null ? [] : [{...keyframe, effectIndex}],
		),
	};
};
