import {
	studioOperations,
	type ApiRoutes,
	type SubscribeToSequencePropsBatchRequest,
	type UpdateSequencePropsSubscriptionBatchRequest,
	type SourceMutationGuard,
} from '@remotion/studio-shared';
import {enqueueStudioSourceMutation} from '../helpers/enqueue-studio-source-mutation';
import {withSequenceSourceRead} from '../helpers/sequence-node-path-mutations';
import {getActiveSourceMutationRevision} from '../helpers/source-mutation-queue';
import {sourceHistoryClientId} from '../helpers/studio-history';

const callApiImmediately = <Endpoint extends keyof ApiRoutes>(
	endpoint: Endpoint,
	body: ApiRoutes[Endpoint]['Request'],
	mutation: {
		guard: SourceMutationGuard | null;
		onNoHistoryEntry: () => void;
	} | null,
	signal?: AbortSignal,
): Promise<ApiRoutes[Endpoint]['Response']> => {
	const revision = mutation === null ? null : getActiveSourceMutationRevision();
	const guard = mutation?.guard ?? null;
	const run = () =>
		new Promise<ApiRoutes[Endpoint]['Response']>((resolve, reject) => {
			fetch(endpoint as string, {
				method: 'post',
				headers: {
					'content-type': 'application/json',
					...((mutation !== null ||
						endpoint === '/api/discard-redo-history') && {
						'x-remotion-history-client':
							revision === null
								? sourceHistoryClientId
								: `${sourceHistoryClientId}/${revision}`,
					}),
					...(guard === null
						? {}
						: {'x-remotion-source-revision': JSON.stringify(guard)}),
				},
				signal,
				body: JSON.stringify(body),
			})
				.then((res) => res.json())
				.then(
					(
						data:
							| {
									success: true;
									data: ApiRoutes[Endpoint]['Response'];
									didChangeHistory?: boolean;
							  }
							| {success: false; error: string},
					) => {
						if (data.success) {
							if (data.didChangeHistory === false) mutation?.onNoHistoryEntry();
							resolve(data.data);
						} else {
							reject(new Error(data.error));
						}
					},
				)
				.catch((err) => {
					reject(err);
				});
		});
	return endpoint === '/api/subscribe-to-sequence-props'
		? withSequenceSourceRead(
				(body as SubscribeToSequencePropsBatchRequest).requests.map(
					(request) => request.fileName,
				),
				run,
			)
		: endpoint === '/api/update-sequence-props-subscription'
			? withSequenceSourceRead(
					(body as UpdateSequencePropsSubscriptionBatchRequest).requests.map(
						(request) => request.subscription.fileName,
					),
					run,
				)
			: run();
};

export const callApi = <Endpoint extends keyof ApiRoutes>(
	endpoint: Endpoint,
	body: ApiRoutes[Endpoint]['Request'],
	signal?: AbortSignal,
): Promise<ApiRoutes[Endpoint]['Response']> => {
	if (!studioOperations[endpoint].mutatesSource) {
		return callApiImmediately(endpoint, body, null, signal);
	}

	return enqueueStudioSourceMutation(
		endpoint,
		body,
		(rebasedBody, guard, onNoHistoryEntry) =>
			callApiImmediately(
				endpoint,
				rebasedBody as ApiRoutes[Endpoint]['Request'],
				{guard, onNoHistoryEntry},
				signal,
			),
	);
};
