import {useContext, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {ElementLibraryNavigation} from '../components/ElementLibraryFrame';
import {EditorPanelContext, type EditorTab} from '../state/editor-panels';

type LibraryHistory = {
	readonly entries: string[];
	readonly index: number;
};

// Switching tabs unmounts the iframe. Keep its history only as long as the tab
// exists, without saving the library's visited URLs in the project or browser.
const histories = new WeakMap<EditorTab, LibraryHistory>();

const recordUrl = (
	previous: LibraryHistory | null,
	next: string,
	requestedIndex: number | null,
): LibraryHistory => {
	if (previous === null) {
		return {entries: [next], index: 0};
	}

	const {entries, index} = previous;
	if (requestedIndex !== null && entries[requestedIndex] === next) {
		return {entries, index: requestedIndex};
	}

	if (next === entries[index]) {
		return previous;
	}

	return {entries: [...entries.slice(0, index + 1), next], index: index + 1};
};

export const useElementLibraryNavigation = (libraryUrl: string) => {
	const {selected} = useContext(EditorPanelContext)!;
	const [history, setHistory] = useState(() =>
		selected ? (histories.get(selected) ?? null) : null,
	);
	const currentUrl = history?.entries[history.index] ?? libraryUrl;
	const [frame, setFrame] = useState({url: currentUrl, key: 0});
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const [port, setPort] = useState<MessagePort | null>(null);
	const requestedIndex = useRef<number | null>(null);

	useLayoutEffect(() => {
		if (selected && history) {
			histories.set(selected, history);
		}
	}, [history, selected]);

	useLayoutEffect(() => {
		if (!port) {
			return;
		}

		port.onmessage = (event) => {
			if (event.data === null) {
				setPort((current) => (current === port ? null : current));
			}
		};

		return () => port.close();
	}, [port]);

	const connection = useMemo<ElementLibraryNavigation>(
		() => ({
			iframeRef,
			onMessage: (message) => {
				if (message.type === 'register-back-handler') {
					setPort(message.port);
					return;
				}

				const {url} = message;
				if (url.searchParams.has('remotion-studio')) {
					url.searchParams.delete('remotion-studio');
					url.searchParams.delete('docusaurus-theme');
				}

				const requested = requestedIndex.current;
				requestedIndex.current = null;
				setHistory((previous) => recordUrl(previous, url.href, requested));
			},
		}),
		[],
	);

	const go = (offset: -1 | 1) => {
		if (!history || !port) {
			return;
		}

		const index = history.index + offset;
		requestedIndex.current = index;
		port.postMessage(history.entries[index]);
	};

	const load = (url: string) => {
		requestedIndex.current = null;
		setPort(null);
		setHistory((previous) =>
			previous ? recordUrl(previous, url, null) : null,
		);
		setFrame((current) => ({url, key: current.key + 1}));
	};

	return {
		frame,
		connection,
		currentUrl,
		canReloadCurrentPage:
			history !== null || new URL(libraryUrl).origin === window.location.origin,
		home: () => load(libraryUrl),
		reload: () => {
			const doc = iframeRef.current?.contentDocument;
			if (doc && doc.URL !== 'about:blank') {
				doc.location.reload();
			} else {
				load(currentUrl);
			}
		},
		hasHandler: port !== null,
		back: history && history.index > 0 ? () => go(-1) : null,
		forward:
			history && history.index < history.entries.length - 1
				? () => go(1)
				: null,
	};
};
