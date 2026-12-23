import {getActiveStudioDialog} from '../state/studio-dialog';

const copyWithExecCommand = ({
	text,
	html,
}: {
	text: string;
	html: string | null;
}): void => {
	const previouslyFocused = document.activeElement;
	const textarea = document.createElement('textarea');
	textarea.value = text;
	textarea.setAttribute('readonly', '');
	textarea.style.position = 'fixed';
	textarea.style.top = '0';
	textarea.style.left = '0';
	textarea.style.opacity = '0';
	(getActiveStudioDialog() ?? document.body).appendChild(textarea);
	textarea.focus({preventScroll: true});
	textarea.select();
	// iOS Safari does not select the content of a readonly textarea on select()
	textarea.setSelectionRange(0, text.length);

	// WebKit only fires the copy event when something is selected, so the
	// textarea is selected even when the event sets the clipboard data.
	const onCopy = (e: ClipboardEvent) => {
		if (html === null || !e.clipboardData) {
			return;
		}

		e.preventDefault();
		e.clipboardData.setData('text/plain', text);
		e.clipboardData.setData('text/html', html);
	};

	document.addEventListener('copy', onCopy);
	let copied = false;
	try {
		copied = document.execCommand('copy');
	} finally {
		document.removeEventListener('copy', onCopy);
		textarea.remove();
		if (previouslyFocused instanceof HTMLElement) {
			previouslyFocused.focus({preventScroll: true});
		}
	}

	if (!copied) {
		throw new Error('The browser did not allow copying to the clipboard');
	}
};

// Async so that any failure, including a synchronous one, reaches the
// callers' .catch(). Everything before the first await still runs
// synchronously within the user gesture.
export const copyText = async (
	text: string | Promise<string>,
): Promise<void> => {
	const {clipboard} = navigator;

	if (clipboard) {
		if (typeof text === 'string') {
			return clipboard.writeText(text);
		}

		// Safari rejects clipboard writes that happen after an async boundary, so
		// pending text is handed to the clipboard synchronously within the gesture.
		return clipboard.write([
			new ClipboardItem({
				'text/plain': text.then(
					(resolved) => new Blob([resolved], {type: 'text/plain'}),
				),
			}),
		]);
	}

	// `navigator.clipboard` only exists in secure contexts, so it is missing when
	// the Studio is opened over plain HTTP on a LAN address. `execCommand('copy')`
	// still works there, as long as it runs within the user gesture.
	if (typeof text === 'string') {
		copyWithExecCommand({text, html: null});
		return;
	}

	copyWithExecCommand({text: await text, html: null});
};

export const copyTextAndHtml = async ({
	text,
	html,
}: {
	text: string;
	html: string;
}): Promise<void> => {
	if (navigator.clipboard) {
		await navigator.clipboard.write([
			new ClipboardItem({
				'text/html': new Blob([html], {type: 'text/html'}),
				'text/plain': new Blob([text], {type: 'text/plain'}),
			}),
		]);
		return;
	}

	copyWithExecCommand({text, html});
};

export const copyContextForAgents = (
	context: string | null | Promise<string | null>,
) =>
	copyText(
		typeof context === 'string'
			? context
			: Promise.resolve(context).then((resolved) => {
					if (!resolved) throw new Error('No source location found');
					return resolved;
				}),
	);
