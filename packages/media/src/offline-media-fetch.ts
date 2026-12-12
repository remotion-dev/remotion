const FETCH_PROGRESS_STALL_MS = 5000;

const isRemoteHttpUrl = (
	url: Parameters<typeof fetch>[0],
	responseUrl?: string,
): boolean => {
	if (responseUrl) {
		return /^https?:/i.test(responseUrl);
	}

	const rawUrl =
		typeof url === 'string'
			? url
			: url instanceof URL
				? url.href
				: typeof Request !== 'undefined' && url instanceof Request
					? url.url
					: null;

	if (!rawUrl) {
		return false;
	}

	if (/^https?:/i.test(rawUrl)) {
		return true;
	}

	if (typeof location !== 'undefined' && location.href) {
		try {
			const resolved = new URL(rawUrl, location.href);
			return resolved.protocol === 'http:' || resolved.protocol === 'https:';
		} catch {
			return false;
		}
	}

	return false;
};

const trackResponseProgress = (
	response: Response,
	onWaitChanged: ((waiting: boolean) => void) | null,
	lifetimeSignal: AbortSignal,
): Response => {
	if (!onWaitChanged || !response.ok || !response.body) {
		return response;
	}

	const reader = response.body.getReader();
	let active = false;
	let stallTimer: ReturnType<typeof setTimeout> | null = null;

	const markIdle = () => {
		if (stallTimer !== null) {
			clearTimeout(stallTimer);
			stallTimer = null;
		}

		if (active) {
			active = false;
			onWaitChanged(false);
		}
	};

	const markActive = () => {
		if (lifetimeSignal.aborted) {
			return;
		}

		if (!active) {
			active = true;
			onWaitChanged(true);
		}

		if (stallTimer !== null) {
			clearTimeout(stallTimer);
		}

		stallTimer = setTimeout(markIdle, FETCH_PROGRESS_STALL_MS);
	};

	const onDispose = () => markIdle();
	lifetimeSignal.addEventListener('abort', onDispose, {once: true});

	const finish = () => {
		lifetimeSignal.removeEventListener('abort', onDispose);
		markIdle();
	};

	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const {done, value} = await reader.read();
				if (done) {
					finish();
					controller.close();
					return;
				}

				if (value && value.byteLength > 0) {
					markActive();
				}

				controller.enqueue(value);
			} catch (error) {
				finish();
				controller.error(error);
			}
		},
		cancel(reason) {
			finish();
			return reader.cancel(reason);
		},
	});

	const wrapped = new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers,
	});
	if (response.url) {
		Object.defineProperty(wrapped, 'url', {
			value: response.url,
			configurable: true,
		});
	}

	if (response.redirected) {
		Object.defineProperty(wrapped, 'redirected', {
			value: response.redirected,
			configurable: true,
		});
	}

	return wrapped;
};

export const makeOfflineMediaFetch = (
	onWaitChanged: ((waiting: boolean) => void) | null,
) => {
	const lifetime = new AbortController();
	const fetchFn = Object.assign(
		async (
			url: Parameters<typeof fetch>[0],
			init?: Parameters<typeof fetch>[1],
		): Promise<Response> => {
			const request = new AbortController();
			const {signal} = request;
			const onRequestAbort = () => request.abort(init?.signal?.reason);
			const onDispose = () => request.abort(lifetime.signal.reason);
			init?.signal?.addEventListener('abort', onRequestAbort, {
				once: true,
				signal,
			});
			lifetime.signal.addEventListener('abort', onDispose, {
				once: true,
				signal,
			});
			if (init?.signal?.aborted) {
				onRequestAbort();
			} else if (lifetime.signal.aborted) {
				onDispose();
			}

			try {
				for (;;) {
					if (signal.aborted) {
						throw (
							signal.reason ??
							new DOMException('The operation was aborted.', 'AbortError')
						);
					}

					try {
						const response = await fetch(url, {...init, signal});
						return isRemoteHttpUrl(url, response.url)
							? trackResponseProgress(response, onWaitChanged, lifetime.signal)
							: response;
					} catch (error) {
						if (
							!(error instanceof TypeError) ||
							typeof window === 'undefined' ||
							navigator.onLine !== false ||
							signal.aborted
						) {
							throw error;
						}

						try {
							onWaitChanged?.(true);
							await new Promise<void>((resolve, reject) => {
								const listeners = new AbortController();
								const onOnline = () => {
									listeners.abort();
									resolve();
								};

								const onAbort = () => {
									listeners.abort();
									reject(
										signal.reason ??
											new DOMException(
												'The operation was aborted.',
												'AbortError',
											),
									);
								};

								window.addEventListener('online', onOnline, {
									signal: listeners.signal,
								});
								signal.addEventListener('abort', onAbort, {
									once: true,
									signal: listeners.signal,
								});
								if (signal.aborted) {
									onAbort();
								} else if (navigator.onLine !== false) {
									onOnline();
								}
							});
						} finally {
							onWaitChanged?.(false);
						}
					}
				}
			} catch (error) {
				init?.signal?.removeEventListener('abort', onRequestAbort);
				throw error;
			} finally {
				// After headers, keep the caller's abort forwarding for response-body reads.
				// Input.dispose() owns those reads; this lifetime owns pending fetch/reconnect waits.
				lifetime.signal.removeEventListener('abort', onDispose);
			}
		},
		typeof fetch === 'undefined' ? ({} as typeof fetch) : fetch,
	);
	return {fetchFn, dispose: () => lifetime.abort()};
};
