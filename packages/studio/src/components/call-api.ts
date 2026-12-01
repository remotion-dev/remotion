import {
	studioOperations,
	type ApiRoutes,
	type SubscribeToSequencePropsBatchRequest,
	type UpdateSequencePropsSubscriptionBatchRequest,
	type SourceMutationGuard,
	type SourceHistorySnapshot,
} from '@remotion/studio-shared';
import {enqueueStudioSourceMutation} from '../helpers/enqueue-studio-source-mutation';
import {withSequenceSourceRead} from '../helpers/sequence-node-path-mutations';
import {receiveSourceHistory} from '../helpers/source-history';

const callApiImmediately = <Endpoint extends keyof ApiRoutes>(
	endpoint: Endpoint,
	body: ApiRoutes[Endpoint]['Request'],
	guard: SourceMutationGuard | null,
	operationId: string | null,
	signal?: AbortSignal,
): Promise<ApiRoutes[Endpoint]['Response']> => {
	const run = () =>
		new Promise<ApiRoutes[Endpoint]['Response']>((resolve, reject) => {
			fetch(endpoint as string, {
				method: 'post',
				headers: {
					'content-type': 'application/json',
					...(operationId === null
						? {}
						: {'x-remotion-history-id': operationId}),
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
							| {success: true; data: ApiRoutes[Endpoint]['Response']}
							| {
									success: true;
									data: ApiRoutes[Endpoint]['Response'];
									history: SourceHistorySnapshot;
							  }
							| {success: false; error: string},
					) => {
						if (data.success) {
							if ('history' in data) receiveSourceHistory(data.history);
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
		return callApiImmediately(endpoint, body, null, null, signal);
	}

	return enqueueStudioSourceMutation(
		endpoint,
		body,
		(rebasedBody, guard, operationId) =>
			callApiImmediately(
				endpoint,
				rebasedBody as ApiRoutes[Endpoint]['Request'],
				guard,
				operationId,
				signal,
			),
	);
};
