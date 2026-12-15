import type {SequencePropsSubscriptionKey} from 'remotion';

export const areEditorSequenceNodesJsxSiblings = ({
	source,
	target,
}: {
	readonly source: Pick<
		SequencePropsSubscriptionKey,
		'absolutePath' | 'nodePath'
	>;
	readonly target: Pick<
		SequencePropsSubscriptionKey,
		'absolutePath' | 'nodePath'
	>;
}): boolean => {
	const sourcePath = source.nodePath;
	const targetPath = target.nodePath;
	return (
		source.absolutePath === target.absolutePath &&
		sourcePath.length === targetPath.length &&
		sourcePath.at(-1) === 'openingElement' &&
		targetPath.at(-1) === 'openingElement' &&
		sourcePath.at(-3) === 'children' &&
		typeof sourcePath.at(-2) === 'number' &&
		typeof targetPath.at(-2) === 'number' &&
		sourcePath
			.slice(0, -2)
			.every((segment, index) => segment === targetPath[index])
	);
};
