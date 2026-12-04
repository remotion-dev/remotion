export type MediaErrorEvent = {
	error: Error;
};

export type MediaErrorAction = 'fallback' | 'fail' | 'handled';
export type MediaOnError = (error: Error) => MediaErrorAction | undefined;

export const callOnErrorAndResolve = ({
	onError,
	error,
	disallowFallback,
	isRendering,
	isClientSideRendering,
	clientSideError,
}: {
	onError: MediaOnError | undefined;
	error: Error;
	clientSideError: Error;
	disallowFallback: boolean;
	isRendering: boolean;
	isClientSideRendering: boolean;
}): [MediaErrorAction, Error] => {
	const result = onError?.(error);

	if (isClientSideRendering) {
		return ['fail', clientSideError];
	}

	if (result === 'handled') {
		return isRendering ? ['fail', error] : ['handled', error];
	}

	if (result === 'fail' || result === 'fallback') {
		return [result, error];
	}

	if (disallowFallback) {
		return ['fail', error];
	}

	return ['fallback', error];
};
