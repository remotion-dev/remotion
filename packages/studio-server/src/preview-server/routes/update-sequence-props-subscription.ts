import type {
	UpdateSequencePropsSubscriptionBatchRequest,
	SubscribeToSequencePropsBatchResponse,
} from '@remotion/studio-shared';
import type {ApiHandler} from '../api-types';
import {JsxElementIdentityMismatchError} from '../jsx-component-identity';
import {JsxElementNotFoundAtLocationError} from '../jsx-element-not-found-at-location-error';
import {updateSequencePropsSubscription} from '../sequence-props-watchers';

export const updateSequencePropsSubscriptions: ApiHandler<
	UpdateSequencePropsSubscriptionBatchRequest,
	SubscribeToSequencePropsBatchResponse
> = ({input, remotionRoot}) => {
	const fileContentsCache = new Map<string, string>();
	return Promise.resolve({
		results: input.requests.map((request) => {
			try {
				return updateSequencePropsSubscription({
					request,
					remotionRoot,
					fileContentsCache,
				});
			} catch (error) {
				// One node that no longer exists must not fail the other nodes of the batch.
				if (
					error instanceof JsxElementNotFoundAtLocationError ||
					error instanceof JsxElementIdentityMismatchError
				) {
					return {
						success: false as const,
						status: {canUpdate: false as const, reason: 'not-found' as const},
					};
				}

				throw error;
			}
		}),
	});
};
