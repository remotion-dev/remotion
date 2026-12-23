import type {EventSourceEvent} from '@remotion/studio-shared';
import {useContext, useEffect, useRef, useState} from 'react';
import type {ResolvedStackLocation} from 'remotion';
import {FastRefreshContext} from '../../fast-refresh-context';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {hasResolvedStack, useResolvedStack} from './use-resolved-stack';

// This case: https://github.com/remotion-dev/remotion/issues/7393
// A code change has been made and we cannot re-calculate the stack right away.
// In that case, we wait for fast refresh, wait for the new stack trace, triggering a new event.

const matchesSourceLocation = (
	event: Extract<EventSourceEvent, {type: 'lost-node-path'}>,
	location: ResolvedStackLocation | null,
): boolean => {
	if (!location?.source || !location.line) {
		return false;
	}

	return (
		event.fileName === location.source &&
		event.line === location.line &&
		event.column === (location.column ?? 0)
	);
};

export const useResolveStackAndReactToChange = (
	getStack: () => string | null,
	sequenceIdentity: string,
	// Identifies the build that the stack was rendered from. A caller that
	// follows builds is told about a new one even if the stack stays the same.
	getCompiledSource: (() => string | null) | null,
) => {
	const {subscribeToEvent} = useContext(StudioServerConnectionCtx);
	const fastRefreshes = useContext(FastRefreshContext);
	const [stackState, setStackState] = useState(() => ({
		stack: getStack(),
		compiledSource: getCompiledSource?.() ?? null,
		preferMappedNodePath: true,
	}));
	const resolvedLocationFromStack = useResolvedStack(stackState.stack);
	const stackIsResolved = hasResolvedStack(stackState.stack);
	const lastResolvedLocation = useRef(resolvedLocationFromStack);
	if (stackIsResolved) {
		lastResolvedLocation.current = resolvedLocationFromStack;
	}

	// Keep the inspector mounted while resolving the refreshed stack. Source
	// subscriptions must wait for stackIsResolved before using this location.
	const resolvedLocation = stackIsResolved
		? resolvedLocationFromStack
		: stackState.preferMappedNodePath
			? null
			: lastResolvedLocation.current;
	const resolvedLocationRef = useRef(resolvedLocation);
	resolvedLocationRef.current = resolvedLocation;
	const getStackRef = useRef(getStack);
	getStackRef.current = getStack;
	const getCompiledSourceRef = useRef(getCompiledSource);
	getCompiledSourceRef.current = getCompiledSource;
	const previousSequenceIdentity = useRef(sequenceIdentity);

	useEffect(() => {
		const identityChanged =
			previousSequenceIdentity.current !== sequenceIdentity;
		previousSequenceIdentity.current = sequenceIdentity;
		const newStack = getStack();
		const compiledSource = getCompiledSourceRef.current?.() ?? null;
		setStackState((current) => {
			if (newStack === current.stack) {
				return compiledSource === current.compiledSource
					? current
					: {...current, compiledSource};
			}

			return {
				stack: newStack,
				compiledSource,
				// Registration can publish its new stack after the refresh event.
				// Only a different sequence should retain its existing node path.
				preferMappedNodePath: identityChanged,
			};
		});
	}, [getStack, sequenceIdentity]);

	useEffect(() => {
		if (fastRefreshes === 0) {
			return;
		}

		const newStack = getStackRef.current();
		const compiledSource = getCompiledSourceRef.current?.() ?? null;
		setStackState((current) => {
			if (newStack === current.stack) {
				return compiledSource === current.compiledSource
					? current
					: {...current, compiledSource};
			}

			return {
				stack: newStack,
				compiledSource,
				// Resolve from the post-refresh source location. The previous node path
				// may now belong to a sibling after a structural edit.
				preferMappedNodePath: false,
			};
		});
	}, [fastRefreshes]);

	useEffect(() => {
		let interval: Timer | null = null;

		const handleEvent = (event: EventSourceEvent) => {
			if (event.type !== 'lost-node-path') {
				return;
			}

			if (!matchesSourceLocation(event, resolvedLocationRef.current)) {
				return;
			}

			const initialStack = getStackRef.current();

			if (interval !== null) {
				clearInterval(interval);
			}

			interval = setInterval(() => {
				const newStack = getStackRef.current();
				if (newStack !== initialStack) {
					if (interval !== null) {
						clearInterval(interval);
						interval = null;
					}

					setStackState({
						stack: newStack,
						compiledSource: getCompiledSourceRef.current?.() ?? null,
						// The old override ID may now belong to a sibling. Resolve the
						// node path from the post-refresh source location instead.
						preferMappedNodePath: false,
					});
				}
			}, 10);
		};

		const unsubscribe = subscribeToEvent('lost-node-path', handleEvent);

		return () => {
			unsubscribe();
			if (interval !== null) {
				clearInterval(interval);
			}
		};
	}, [subscribeToEvent]);

	return {
		compiledSource: stackState.compiledSource,
		preferMappedNodePath: stackState.preferMappedNodePath,
		resolvedLocation,
		stackIsResolved,
		stack: stackState.stack,
	};
};
