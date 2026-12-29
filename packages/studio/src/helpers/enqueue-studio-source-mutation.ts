import {
	studioOperations,
	type ApiRoutes,
	type BrowserStudioOperations,
	type DeleteNodesRequest,
	type SaveSequencePropsRequest,
	type SequenceNodePathMutation,
	type SourceMutationGuard,
	type StudioOperationPolicy,
} from '@remotion/studio-shared';
import {Internals} from 'remotion';
import {clearPendingMarkers} from '../components/Timeline/pending-markers';
import {
	clearPendingSequenceSplits,
	supersedePendingSequenceSplits,
} from '../components/Timeline/pending-sequence-splits';
import {
	finishSequencePropsEffectEdit,
	getSequencePropsForEffectEdit,
	receiveSequencePropsFromEffectEdit,
} from '../components/Timeline/sequence-props-subscription-store';
import {invalidateDuplicatedElementSelection} from './duplicated-element-selection';
import {
	captureExternalSourceRevision,
	sourceEditCancelledMessage,
	subscribeToExternalSourceChanges,
} from './external-source-changes';
import {installRequiredPackages} from './install-required-package';
import {loadGoogleFontForPreview} from './load-google-font-for-preview';
import {captureOptimisticEffectMutation} from './optimistic-effect-mutations';
import {
	captureSourceRequest,
	getSourceRequestFiles,
	markSourceRequestPaths,
	normalizeSourceFileName,
	rebaseSourceRequest,
} from './rebase-source-request';
import {
	getPendingSequenceNodePathMutations,
	queuePendingSequenceDeletionRemappings,
	queueSequenceNodePathMutationFromApiResponse,
	subscribeToSequenceNodePathMutations,
} from './sequence-node-path-mutations';
import {
	reserveSourceHistory,
	settleSourceHistory,
	type StudioSourceOperation,
} from './source-history';
import {
	cancelActiveSourceMutation,
	enqueueSourceMutation,
	runAfterSourceMutations,
	type SourceMutationOperation,
} from './source-mutation-queue';

export type StudioSourceRoutes = ApiRoutes & {
	'/api/write-static-file': {
		Request: Parameters<BrowserStudioOperations['writeStaticFile']>[0];
	};
};

export const queuedStudioOperations: {
	[Endpoint in StudioSourceOperation]: {
		sourceAction: StudioOperationPolicy<
			StudioSourceRoutes[Endpoint]['Request']
		>;
	};
} = {
	...studioOperations,
	'/api/write-static-file': {sourceAction: 'edit'},
	'/api/rename-static-file': {sourceAction: 'edit'},
	'/api/delete-static-file': {sourceAction: 'edit'},
	'/api/download-remote-asset': {sourceAction: 'edit'},
};

export const enqueueStudioSourceMutation = <
	Endpoint extends StudioSourceOperation,
	T,
>(
	endpoint: Endpoint,
	body: StudioSourceRoutes[Endpoint]['Request'],
	run: (
		rebasedBody: StudioSourceRoutes[Endpoint]['Request'],
		guard: SourceMutationGuard | null,
		operationId: string | null,
	) => Promise<T>,
): Promise<T> => {
	if (endpoint === '/api/invalidate-bundle') {
		return enqueueSourceMutation((operation) => run(body, null, operation.id));
	}

	const {sourceAction} = queuedStudioOperations[endpoint];
	const action =
		typeof sourceAction === 'function' ? sourceAction(body) : sourceAction;
	if (action === 'immediate') return run(body, null, null);
	if (typeof action === 'object') {
		invalidateDuplicatedElementSelection();
		clearPendingSequenceSplits();
		clearPendingMarkers();
	}

	const nodes =
		endpoint === '/api/delete-nodes'
			? (body as DeleteNodesRequest).nodes.map((node) => ({
					absolutePath: node.fileName,
					nodePath: node.nodePath,
				}))
			: [];
	const initialMutations = getPendingSequenceNodePathMutations();
	const mutations: SequenceNodePathMutation[] = [];
	const root = typeof window === 'undefined' ? '' : (window.remotion_cwd ?? '');
	let rebasedBody = body;
	let capturedBody = body;
	let rebaseError: unknown = null;
	let unsubscribeFromMutations = () => {};
	let unsubscribeFromExternalChanges = () => {};
	let sourceGuard: SourceMutationGuard | null = null;
	let effectMutation: ReturnType<
		typeof captureOptimisticEffectMutation
	> | null = null;

	const dispatch = async (operation: SourceMutationOperation | null) => {
		let awaitedSequenceProps: ReturnType<
			typeof getSequencePropsForEffectEdit
		> | null = null;
		try {
			if (rebaseError !== null) {
				throw rebaseError;
			}

			if (operation === null) {
				unsubscribeFromMutations();
				const checkResult = await run(rebasedBody, sourceGuard, null);
				if (rebaseError !== null) throw rebaseError;
				markSourceRequestPaths(checkResult, mutations, false);
				return checkResult;
			}

			await effectMutation?.prepare();

			// Preparation is part of the queued edit, not a prerequisite for
			// enqueueing it. Undo and other edits must follow user action order.
			if (endpoint === '/api/save-sequence-props') {
				const fonts = (body as SaveSequencePropsRequest).edits.flatMap(
					({sourceEdit}) =>
						sourceEdit?.type === 'google-font' ? [sourceEdit.font] : [],
				);
				if (fonts.length > 0) {
					await Promise.all(
						fonts.map(({fontFamily}) =>
							loadGoogleFontForPreview({fontFamily, document}),
						),
					);
					await installRequiredPackages([
						{name: '@remotion/google-fonts', version: null},
					]);
				}
			}

			unsubscribeFromMutations();
			if (rebaseError !== null) {
				throw rebaseError;
			}

			Internals.OptimisticEffects.startSourceMutation(operation.revision);
			let resolvedBody = effectMutation?.resolve(rebasedBody) ?? rebasedBody;
			if (
				[
					'/api/add-effect',
					'/api/delete-effect',
					'/api/duplicate-effect',
					'/api/reorder-effect',
					'/api/undo',
					'/api/redo',
				].includes(endpoint)
			) {
				const sequenceProps = getSequencePropsForEffectEdit(
					effectMutation?.getEffectMetadata() ?? [],
				);
				awaitedSequenceProps = sequenceProps;
				if (sequenceProps.length > 0) {
					resolvedBody = Array.isArray(resolvedBody)
						? resolvedBody.map((item, index) =>
								index === 0 ? {...item, sequenceProps} : item,
							)
						: {...(resolvedBody as object), sequenceProps};
				}
			}

			if (rebaseError !== null) throw rebaseError;
			const result = await run(
				resolvedBody as StudioSourceRoutes[Endpoint]['Request'],
				sourceGuard,
				operation.id,
			);
			if (rebaseError !== null) throw rebaseError;
			queueSequenceNodePathMutationFromApiResponse(result);
			const ownMutation =
				typeof result === 'object' &&
				result !== null &&
				'nodePathMutation' in result &&
				result.nodePathMutation
					? (result.nodePathMutation as SequenceNodePathMutation)
					: null;
			if (
				ownMutation &&
				typeof result === 'object' &&
				result !== null &&
				'sequenceProps' in result
			) {
				const sequenceProps = result.sequenceProps as Parameters<
					typeof receiveSequencePropsFromEffectEdit
				>[1];
				for (const update of sequenceProps) {
					markSourceRequestPaths(
						update.result,
						[...mutations, ownMutation],
						false,
					);
				}

				receiveSequencePropsFromEffectEdit(
					ownMutation.mutationId,
					sequenceProps,
				);
			}

			markSourceRequestPaths(
				result,
				ownMutation ? [...mutations, ownMutation] : mutations,
				false,
			);
			if (typeof result !== 'object' || result === null) {
				effectMutation?.acknowledge(ownMutation?.mutationId ?? null);
				return result;
			}

			if (
				('success' in result && result.success === false) ||
				('canUpdate' in result && result.canUpdate === false)
			) {
				effectMutation?.rollback();
				Internals.OptimisticSequenceDeletion.rollbackRevision(
					operation.revision,
				);
				return result;
			}

			effectMutation?.acknowledge(ownMutation?.mutationId ?? null);
			if (ownMutation !== null)
				Internals.OptimisticEffects.acknowledgeMutation(ownMutation.mutationId);

			if (
				(endpoint === '/api/undo' || endpoint === '/api/redo') &&
				'nodePathMutation' in result &&
				result.nodePathMutation
			) {
				const mutation = result.nodePathMutation as SequenceNodePathMutation;
				for (const file of mutation.files) {
					for (const remapping of file.remappings) {
						if (
							remapping.oldNodePath === null &&
							remapping.newNodePath !== null
						) {
							Internals.OptimisticSequenceDeletion.restore(
								[
									{
										absolutePath: file.absolutePath,
										nodePath: remapping.newNodePath,
									},
								],
								operation.revision,
								false,
							);
						} else if (
							remapping.newNodePath === null &&
							remapping.oldNodePath !== null
						) {
							Internals.OptimisticSequenceDeletion.restore(
								[
									{
										absolutePath: file.absolutePath,
										nodePath: remapping.oldNodePath,
									},
								],
								operation.revision,
								true,
							);
						}
					}
				}
			}

			// A successful delete only acknowledges persistence. Reapplying its
			// optimistic state here could overwrite a newer undo intent.
			return result;
		} catch (error) {
			if (operation !== null) {
				effectMutation?.rollback();
				Internals.OptimisticSequenceDeletion.rollbackRevision(
					operation.revision,
				);
			}

			throw error;
		} finally {
			if (awaitedSequenceProps !== null)
				finishSequencePropsEffectEdit(awaitedSequenceProps);
			unsubscribeFromExternalChanges();
			unsubscribeFromMutations();
			if (operation !== null) {
				settleSourceHistory(operation.id);
				Internals.OptimisticEffects.finishSourceMutation(operation.revision);
			}
		}
	};

	const prepare = (operation: SourceMutationOperation | null) => {
		try {
			capturedBody = captureSourceRequest(body, initialMutations);
			rebasedBody = capturedBody;
			if (operation !== null) {
				const isReplay = typeof action === 'object';
				reserveSourceHistory(
					operation.id,
					isReplay ? action.direction : 'edit',
					isReplay ? action.expectedEntryId : null,
					'actionLabel' in body ? body.actionLabel : null,
				);
				effectMutation = captureOptimisticEffectMutation(
					endpoint,
					body,
					isReplay ? action.expectedEntryId : operation.id,
				);
			}

			const requestFiles = effectMutation?.files ?? getSourceRequestFiles(body);
			sourceGuard = captureExternalSourceRevision(requestFiles);
			const files = new Set(
				requestFiles.map((file) => normalizeSourceFileName(file, root)),
			);
			unsubscribeFromExternalChanges = subscribeToExternalSourceChanges(
				(file) => {
					if (!files.has(file)) return;
					rebaseError = new Error(sourceEditCancelledMessage);
					if (operation !== null) {
						if (sourceGuard !== null)
							cancelActiveSourceMutation(operation.revision);
						effectMutation?.rollback();
						Internals.OptimisticSequenceDeletion.rollbackRevision(
							operation.revision,
						);
					}
				},
			);
		} catch (error) {
			rebaseError = error;
			return;
		}

		if (endpoint === '/api/save-sequence-props') {
			supersedePendingSequenceSplits(
				(body as SaveSequencePropsRequest).edits
					.filter((edit) =>
						['from', 'durationInFrames', 'trimBefore', 'playbackRate'].includes(
							edit.key,
						),
					)
					.map((edit) => edit.nodePath),
			);
		} else if (nodes.length > 0) {
			supersedePendingSequenceSplits(nodes);
		}

		if (operation !== null && nodes.length > 0) {
			Internals.OptimisticSequenceDeletion.set(nodes, operation.revision, true);
		}

		const applyMutation = (mutation: SequenceNodePathMutation) => {
			mutations.push(mutation);
			if (rebaseError !== null) {
				return;
			}

			try {
				const nextBody = rebaseSourceRequest(
					capturedBody,
					mutations,
					false,
					root,
				);
				if (operation !== null && nodes.length > 0) {
					const previousNodes = (rebasedBody as DeleteNodesRequest).nodes;
					const nextNodes = (nextBody as DeleteNodesRequest).nodes;
					queuePendingSequenceDeletionRemappings(
						mutation.mutationId,
						previousNodes.flatMap((previous, index) => {
							const next = nextNodes[index];
							if (
								JSON.stringify(previous.nodePath) ===
								JSON.stringify(next.nodePath)
							) {
								return [];
							}

							return [
								{
									previousNodePath: {
										absolutePath: previous.fileName,
										nodePath: previous.nodePath,
									},
									nodePath: {
										absolutePath: next.fileName,
										nodePath: next.nodePath,
									},
									revision: operation.revision,
								},
							];
						}),
					);
				}

				rebasedBody = nextBody;
			} catch (error) {
				rebaseError = error;
				// This batch will not be persisted. Retire all of its optimistic
				// deletions before changed source paths can refer to other layers.
				if (operation !== null && nodes.length > 0) {
					queuePendingSequenceDeletionRemappings(
						mutation.mutationId,
						(rebasedBody as DeleteNodesRequest).nodes.map((node) => ({
							previousNodePath: {
								absolutePath: node.fileName,
								nodePath: node.nodePath,
							},
							nodePath: null,
							revision: operation.revision,
						})),
					);
				}
			}
		};

		for (const mutation of initialMutations) {
			applyMutation(mutation);
		}

		unsubscribeFromMutations =
			subscribeToSequenceNodePathMutations(applyMutation);
	};

	if (action === 'check') {
		const result = runAfterSourceMutations(() => dispatch(null));
		prepare(null);
		return result;
	}

	return enqueueSourceMutation(dispatch, prepare);
};
