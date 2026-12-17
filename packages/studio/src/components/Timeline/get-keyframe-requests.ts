import type {EditorKeyframeChange} from '@remotion/sdk';
import type {SequencePropsSubscriptionKey} from 'remotion';

type KeyframeOperation = Extract<
	EditorKeyframeChange['operation'],
	{readonly frame: number}
>;

/** Converts changes of the SDK to the format of the Studio Server. */
export const getKeyframeRequests = <Operation extends KeyframeOperation>(
	keyframes: readonly {
		readonly fileName: string;
		readonly nodePath: SequencePropsSubscriptionKey;
		readonly change: EditorKeyframeChange<Operation>;
	}[],
) => {
	const requests = keyframes.map(({fileName, nodePath, change}) => {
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
	});
	return {
		sequenceKeyframes: requests.flatMap(({effectIndex, keyframe}) =>
			effectIndex === null ? [keyframe] : [],
		),
		effectKeyframes: requests.flatMap(({effectIndex, keyframe}) =>
			effectIndex === null ? [] : [{...keyframe, effectIndex}],
		),
	};
};
