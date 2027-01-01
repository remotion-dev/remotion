import {useContext, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {ElementLibraryNavigation} from '../components/ElementLibraryFrame';
import {EditorPanelContext, type EditorTab} from '../state/editor-panels';

type LibraryEntry = {
	readonly url: string;
	readonly key: string | null;
};

type LibraryHistory = {
	readonly entries: LibraryEntry[];
	readonly index: number;
};

// Switching tabs unmounts the iframe. Keep its history only as long as the tab
// exists, without saving the library's visited URLs in the project or browser.
const histories = new WeakMap<EditorTab, LibraryHistory>();

const recordUrl = (
	{entries, index}: LibraryHistory,
	next: LibraryEntry,
	navigationType: 'initial' | 'push' | 'replace' | 'traverse',
): LibraryHistory => {
	let target = navigationType === 'replace' ? index : -1;
	if (navigationType === 'initial' || navigationType === 'traverse') {
		if (next.key !== null) {
			target = entries.findIndex((entry) => entry.key === next.key);
		} else if (navigationType === 'traverse') {
			target =
				[index - 1, index + 1].find((i) => entries[i]?.url === next.url) ?? -1;
		}

		if (target === -1 && entries[index]?.url === next.url) {
			target = index;
		}
	}

	if (target >= 0) {
		const updated = entries.slice();
		updated[target] = next;
		return {entries: updated, index: target};
	}

	return {entries: [...entries.slice(0, index + 1), next], index: index + 1};
};

export const useElementLibraryNavigation = (libraryUrl: string) => {
	const {selected} = useContext(EditorPanelContext)!;
	const [history, setHistory] = useState<LibraryHistory>(
		() => (selected && histories.get(selected)) ?? {entries: [], index: -1},
	);
	const {entries, index} = history;
	const [frame, setFrame] = useState({
		url: entries[index]?.url ?? libraryUrl,
		key: 0,
	});
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const restoring = useRef(true);
	const [status, setStatus] = useState<'loading' | 'reported' | 'unreported'>(
		'loading',
	);
	const currentUrl =
		status === 'unreported' ? libraryUrl : (entries[index]?.url ?? libraryUrl);

	useLayoutEffect(() => {
		if (selected) {
			histories.set(selected, history);
		}
	}, [history, selected]);

	const connection = useMemo<ElementLibraryNavigation>(
		() => ({
			iframeRef,
			onLoad: () => setStatus('unreported'),
			onMessage: ({url, key, navigationType}) => {
				if (url.searchParams.has('remotion-studio')) {
					url.searchParams.delete('remotion-studio');
					url.searchParams.delete('docusaurus-theme');
				}

				const restore = restoring.current;
				restoring.current = false;
				setStatus('reported');
				setHistory((previous) =>
					recordUrl(
						previous,
						{url: url.href, key},
						restore ? 'replace' : navigationType,
					),
				);
			},
		}),
		[],
	);

	const load = (next: LibraryHistory) => {
		restoring.current = true;
		setStatus('loading');
		setHistory(next);
		setFrame((current) => ({
			url: next.entries[next.index]?.url ?? libraryUrl,
			key: current.key + 1,
		}));
	};

	const home = () =>
		load(
			index < 0
				? history
				: recordUrl(history, {url: libraryUrl, key: null}, 'initial'),
		);
	const backIndex = status === 'unreported' ? index : index - 1;
	return {
		frame,
		connection,
		currentUrl,
		reported: status === 'reported',
		canReloadCurrentPage:
			status === 'reported' ||
			new URL(libraryUrl).origin === window.location.origin,
		home,
		reload: () => {
			const doc = iframeRef.current?.contentDocument;
			if (doc && doc.URL !== 'about:blank') {
				doc.location.reload();
			} else if (status === 'unreported') {
				home();
			} else {
				load(history);
			}
		},
		hasHistory: entries.length > 0,
		back: backIndex >= 0 ? () => load({entries, index: backIndex}) : null,
		forward:
			status !== 'unreported' && index < entries.length - 1
				? () => load({entries, index: index + 1})
				: null,
	};
};
