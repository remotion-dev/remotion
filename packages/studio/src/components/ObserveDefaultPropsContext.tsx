import type {CanUpdateDefaultPropsResponse} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	getDefaultPropsSaveCount,
	updateSavedDefaultPropsFromFile,
} from '../api/helpers/calc-new-props';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {resolvedStackToSymbolicated} from '../helpers/resolved-stack-to-symbolicated';
import {
	subscribeToDefaultProps,
	unsubscribeFromDefaultProps,
} from './default-props-api';
import {
	getCachedResolvedStack,
	hasResolvedStack,
	useResolvedStack,
} from './Timeline/use-resolved-stack';

export const ObserveDefaultPropsContext = React.createContext<string | null>(
	null,
);

export const ObserveDefaultProps: React.FC<{
	readonly compositionId: string | null;
	readonly readOnlyStudio: boolean;
	readonly children: React.ReactNode;
}> = ({compositionId, readOnlyStudio, children}) => {
	const {previewServerState, subscribeToEvent} = useContext(
		StudioServerConnectionCtx,
	);
	const {updateProps} = useContext(Internals.EditorPropsContext);
	const {compositions} = useContext(Internals.CompositionManager);
	const stack = compositions.find((c) => c.id === compositionId)?.stack ?? null;
	// Re-renders once the stack is resolved, including when it resolves to null.
	// The location is read from the shared cache, so it always belongs to the
	// current composition, not the previously selected one.
	useResolvedStack(stack);
	const resolvedLocation = getCachedResolvedStack(stack);
	const symbolicatedStack = useMemo(
		() => resolvedStackToSymbolicated(resolvedLocation),
		[resolvedLocation],
	);
	// Wait for the registration location so the server checks the right file
	const stackResolved = hasResolvedStack(stack);

	const [reasonById, setReasonById] = useState(
		() => new Map<string, string | null>(),
	);
	const reason =
		compositionId === null ? null : (reasonById.get(compositionId) ?? null);

	const clientId =
		previewServerState.type === 'connected'
			? previewServerState.clientId
			: null;

	const lastAppliedDefaultProps = useRef<Record<string, string>>({});

	const applyResult = useCallback(
		(
			compId: string,
			result: CanUpdateDefaultPropsResponse,
			saveCountWhenRequested: number,
		) => {
			setReasonById((prev) =>
				new Map(prev).set(compId, result.canUpdate ? null : result.reason),
			);
			if (result.canUpdate) {
				const serialized = JSON.stringify(result.currentDefaultProps);
				// Resolve `remotion-file:` and `remotion-date:` tokens that the
				// server emits for staticFile() and new Date() values
				const deserialized = NoReactInternals.deserializeJSONWithSpecialTypes<
					Record<string, unknown>
				>(serialized, true);
				updateSavedDefaultPropsFromFile(
					compId,
					deserialized,
					saveCountWhenRequested,
				);

				// Fast Refresh resubscribes and gets the same file contents again.
				// Applying them again would discard edits made since the last change.
				if (lastAppliedDefaultProps.current[compId] === serialized) {
					return;
				}

				lastAppliedDefaultProps.current[compId] = serialized;
				updateProps({
					id: compId,
					defaultProps: deserialized,
					newProps: deserialized,
				});
			}
		},
		[updateProps],
	);

	useEffect(() => {
		if (
			(readOnlyStudio && !getBrowserStudioOperations()) ||
			!clientId ||
			compositionId === null ||
			!stackResolved
		) {
			return;
		}

		const saveCountWhenRequested = getDefaultPropsSaveCount();
		subscribeToDefaultProps({compositionId, clientId, symbolicatedStack})
			.then((can) => {
				applyResult(compositionId, can, saveCountWhenRequested);
			})
			.catch((err) => {
				applyResult(
					compositionId,
					{
						canUpdate: false,
						reason: (err as Error).message,
					},
					saveCountWhenRequested,
				);
			});

		return () => {
			unsubscribeFromDefaultProps({
				compositionId,
				clientId,
			}).catch(() => {
				// Ignore errors during cleanup
			});
		};
	}, [
		readOnlyStudio,
		clientId,
		compositionId,
		applyResult,
		stackResolved,
		symbolicatedStack,
	]);

	useEffect(() => {
		const unsub = subscribeToEvent('default-props-updatable-changed', (e) => {
			if (e.type !== 'default-props-updatable-changed') {
				return;
			}

			if (e.compositionId !== compositionId) {
				return;
			}

			applyResult(e.compositionId, e.result, getDefaultPropsSaveCount());
		});

		return () => {
			unsub();
		};
	}, [subscribeToEvent, compositionId, applyResult]);

	return (
		<ObserveDefaultPropsContext.Provider value={reason}>
			{children}
		</ObserveDefaultPropsContext.Provider>
	);
};
