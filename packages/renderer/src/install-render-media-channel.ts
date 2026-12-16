import type {_InternalTypes} from 'remotion';

// Executed in each Chromium document before the composition bundle loads.
export const installRenderMediaChannel = (
	groupId: string,
	pageIndex: number,
	tabCount: number,
) => {
	window.remotion_broadcastChannel = new BroadcastChannel(groupId);
	if (window !== window.top) {
		return;
	}

	const mediaSources: _InternalTypes['RenderMediaSources'] = {
		cache: null,
		claimSource: () => {},
		onFrameReady: () => mediaSources.cache?.flushMountedSources(),
	};
	window.remotion_renderMediaSources = mediaSources;
	if (tabCount === 1) {
		return;
	}

	const usageChannel = new BroadcastChannel(groupId + '-mounted-sources');
	type UsageMessage =
		| {type: 'request-sources'}
		| {
				type: 'sources';
				pageIndex: number;
				sources: string[];
				released: string[];
		  };
	const sourcesByTab = new Map<number, Set<string>>();
	const pendingReleases = new Set<string>();
	let lastSources: Set<string> | null = null;

	const receiveSources = (
		message: Extract<UsageMessage, {type: 'sources'}>,
	) => {
		const previous = sourcesByTab.get(message.pageIndex);
		const current = new Set(message.sources);
		sourcesByTab.set(message.pageIndex, current);
		for (const src of previous ?? []) {
			if (!current.has(src)) {
				pendingReleases.add(src);
			}
		}

		for (const src of message.released) {
			pendingReleases.add(src);
		}

		for (const src of current) {
			mediaSources.cache?.setSourceMountedByRenderTabs(src, true);
		}

		// A replacement main tab must hear from every worker before evicting.
		if (sourcesByTab.size !== tabCount) {
			return;
		}

		for (const src of pendingReleases) {
			const mounted = Array.from(sourcesByTab.values()).some((sources) =>
				sources.has(src),
			);
			if (!mounted) {
				mediaSources.cache?.setSourceMountedByRenderTabs(src, false);
			}
		}

		pendingReleases.clear();
	};

	const publishSources = (released: string[]) => {
		if (lastSources === null) {
			return;
		}

		const message: UsageMessage = {
			type: 'sources',
			pageIndex,
			sources: Array.from(lastSources),
			released,
		};
		if (pageIndex === 0) {
			receiveSources(message);
		} else {
			usageChannel.postMessage(message);
		}
	};

	usageChannel.onmessage = (event: MessageEvent<UsageMessage>) => {
		const message = event.data;
		if (message.type === 'request-sources' && pageIndex !== 0) {
			publishSources([]);
		} else if (message.type === 'sources' && pageIndex === 0) {
			receiveSources(message);
		}
	};

	if (pageIndex === 0) {
		usageChannel.postMessage({type: 'request-sources'} satisfies UsageMessage);
	} else {
		// Pin new sources before sending extraction requests. Defer releases
		// until frame-ready so adjacent tags can hand off the same source.
		let claimScheduled = false;
		mediaSources.claimSource = (src) => {
			lastSources ??= new Set();
			if (lastSources.has(src)) {
				return;
			}

			lastSources.add(src);
			if (!claimScheduled) {
				claimScheduled = true;
				queueMicrotask(() => {
					claimScheduled = false;
					publishSources([]);
				});
			}
		};
	}

	mediaSources.onFrameReady = () => {
		const snapshot = mediaSources.cache?.takeMountedSources();
		if (!snapshot && lastSources !== null) {
			return;
		}

		const sources = snapshot?.mounted ?? [];
		const released = snapshot?.released ?? [];
		const previous = lastSources;
		if (
			previous &&
			!released.length &&
			sources.length === previous.size &&
			sources.every((src) => previous.has(src))
		) {
			return;
		}

		lastSources = new Set(sources);
		publishSources(released);
	};
};
