const MIN_RANGE_SIZE = 512 * 1024;
const MAX_RANGE_SIZE = 8 * 1024 * 1024;
const ABORT_DELAY_IN_MS = 1000;

type RequestedRange = {
	start: number;
	end: number;
	// Bytes that were read in a row before this range.
	bytesBefore: number;
};

type RemoteFile = {
	// `null` until the first response.
	canBoundRanges: boolean | null;
	latestRanges: RequestedRange[];
};

// Mediabunny requests a file from a position to its end, and cancels the
// request once it has read enough. CDNs close the connection, including all
// other requests on it, if too many HTTP/2 requests are cancelled.
// Ask for the amount that Mediabunny reads instead, so requests can finish.
// If it needs more, it continues with another request.
export const makeBoundedRangeFetch = (): typeof fetch => {
	// The segments of an HLS playlist share the function.
	const files = new Map<string, RemoteFile>();

	const boundedFetch = async (
		url: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1],
	): Promise<Response> => {
		const key = url instanceof Request ? url.url : String(url);
		const file = files.get(key) ?? {canBoundRanges: null, latestRanges: []};
		files.set(key, file);

		const headers = new Headers(init?.headers);
		const openRange = /^bytes=(\d+)-$/.exec(headers.get('range') ?? '');
		if (!openRange || file.canBoundRanges === false) {
			return fetch(url, init);
		}

		// Mediabunny reads at least 512 KiB, and doubles the amount while reading
		// sequentially, until it reads 8 MiB at once. It can do so at two positions
		// of the file at the same time.
		const start = Number(openRange[1]);
		const previousRange = file.latestRanges.find(
			(range) => range.start <= start && start <= range.end,
		);
		const bytesBefore = previousRange
			? previousRange.bytesBefore + start - previousRange.start
			: 0;
		const end =
			start + Math.min(MAX_RANGE_SIZE, Math.max(MIN_RANGE_SIZE, bytesBefore));
		file.latestRanges = [
			...file.latestRanges.filter((range) => range !== previousRange).slice(-1),
			{start, end, bytesBefore},
		];
		headers.set('range', `bytes=${start}-${end - 1}`);

		// Mediabunny aborts as soon as it has the last byte it needs, even if the
		// response is complete or almost complete. Give it time to finish.
		const controller = new AbortController();
		init?.signal?.addEventListener(
			'abort',
			() => {
				setTimeout(() => controller.abort(), ABORT_DELAY_IN_MS);
			},
			{once: true},
		);
		const response = await fetch(url, {
			...init,
			headers,
			signal: controller.signal,
		});

		// Fall back to the original request if the server rejects ranges that end
		// after the file, or if Mediabunny cannot read the file size from the
		// Content-Range header. It then uses the length of a response until the end.
		if (
			response.status === 416 ||
			(response.status === 206 &&
				file.canBoundRanges === null &&
				(!response.headers.has('content-range') ||
					response.headers.has('content-encoding')))
		) {
			controller.abort();
			const unboundedResponse = await fetch(url, init);
			// Once Mediabunny knows the file size, requests can be bounded.
			file.canBoundRanges =
				response.status === 206 &&
				unboundedResponse.status === 206 &&
				unboundedResponse.headers.has('content-length') &&
				!unboundedResponse.headers.has('content-encoding');
			return unboundedResponse;
		}

		if (response.status === 206) {
			file.canBoundRanges ??= true;
		} else if (response.ok) {
			// Without support for ranges, Mediabunny reads the file in one go.
			file.canBoundRanges = false;
		}

		return response;
	};

	return Object.assign(boundedFetch, fetch);
};
