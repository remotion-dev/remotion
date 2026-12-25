type CleanupAfterChildrenFn = {
	element: Node;
	cleanupFn: () => void;
};

export const createTreeWalkerCleanupAfterChildren = (
	treeWalker: TreeWalker,
	beforeChild: Map<Node, () => void>,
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

		// The previous sibling's overflow and transform must be unwound before
		// painting a decoration that belongs between siblings.
		if (beforeChild.size) beforeChild.get(treeWalker.currentNode)?.();
	};

	const cleanUpWithin = (root: Node) => {
		for (let i = 0; i < cleanupAfterChildren.length; ) {
			const cleanup = cleanupAfterChildren[i];
			if (root.contains(cleanup.element)) {
				cleanup.cleanupFn();
				cleanupAfterChildren.splice(i, 1);
			} else {
				i++;
			}
		}
	};

	const addCleanup = (element: Node, cleanupFn: () => void) => {
		// Last registered must be cleaned up first

		cleanupAfterChildren.unshift({
			element,
			cleanupFn,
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
		addCleanup,
		[Symbol.dispose]: cleanupInTheEndOfTheIteration,
	};
};
