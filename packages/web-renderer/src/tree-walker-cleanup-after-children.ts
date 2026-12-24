type CleanupAfterChildrenFn = {
	element: Node;
	cleanupFn: () => void;
	wholeGroup: boolean;
};

export const createTreeWalkerCleanupAfterChildren = (
	treeWalker: TreeWalker,
) => {
	const cleanupAfterChildren: CleanupAfterChildrenFn[] = [];

	const checkCleanUpAtBeginningOfIteration = () => {
		for (let i = 0; i < cleanupAfterChildren.length; ) {
			const cleanup = cleanupAfterChildren[i];
			if (
				!(
					cleanup.element === treeWalker.currentNode ||
					cleanup.element.contains(treeWalker.currentNode)
				)
			) {
				cleanup.cleanupFn();
				cleanupAfterChildren.splice(i, 1);
			} else {
				i++;
			}
		}
	};

	// Moving to the next plane releases the previous plane's clips, but
	// the blend surface must survive until traversal leaves its group.
	const cleanUpWithin = (root: Node) => {
		for (let i = 0; i < cleanupAfterChildren.length; ) {
			const cleanup = cleanupAfterChildren[i];
			if (
				root.contains(cleanup.element) &&
				!(cleanup.wholeGroup && root === cleanup.element)
			) {
				cleanup.cleanupFn();
				cleanupAfterChildren.splice(i, 1);
			} else {
				i++;
			}
		}
	};

	const register = (
		element: Node,
		cleanupFn: () => void,
		wholeGroup: boolean,
	) => {
		// Last registered must be cleaned up first

		cleanupAfterChildren.unshift({
			element,
			cleanupFn,
			wholeGroup,
		});
	};

	const cleanupInTheEndOfTheIteration = () => {
		for (const cleanup of cleanupAfterChildren) {
			cleanup.cleanupFn();
		}
	};

	return {
		checkCleanUpAtBeginningOfIteration,
		cleanUpWithin,
		addCleanup: (element: Node, cleanupFn: () => void) =>
			register(element, cleanupFn, false),
		addGroupCleanup: (element: Node, cleanupFn: () => void) =>
			register(element, cleanupFn, true),
		[Symbol.dispose]: cleanupInTheEndOfTheIteration,
	};
};
