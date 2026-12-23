import type {TimelineCut} from '@remotion/sdk';
import {getSourceMutationRevision} from '../../helpers/source-mutation-queue';
import {showNotification} from '../Notifications/NotificationCenter';
import {getClipboardErrorText} from './clipboard-texts';
import type {TimelineSelection} from './TimelineSelection';

type ClipboardContent = {text: string; html: string};

/** The cut that is being written to the clipboard. `null` once it failed. */
let writingCut: Promise<{
	selectedItems: readonly TimelineSelection[];
	clipboard: ClipboardContent;
} | null> | null = null;

export const isWritingCut = () => writingCut !== null;

const writeToClipboard = async ({text, html}: ClipboardContent) => {
	if (navigator.clipboard) {
		await navigator.clipboard.write([
			new ClipboardItem({
				'text/html': new Blob([html], {type: 'text/html'}),
				'text/plain': new Blob([text], {type: 'text/plain'}),
			}),
		]);
		return;
	}

	// `navigator.clipboard` only exists in secure contexts, so it is missing when
	// the Studio is opened over plain HTTP on a LAN address. `execCommand('copy')`
	// still works there, as long as it runs within the user gesture.
	const onCopy = (e: ClipboardEvent) => {
		e.preventDefault();
		e.clipboardData?.setData('text/plain', text);
		e.clipboardData?.setData('text/html', html);
	};

	document.addEventListener('copy', onCopy);
	try {
		if (!document.execCommand('copy')) {
			throw new Error('The browser did not allow copying to the clipboard');
		}
	} finally {
		document.removeEventListener('copy', onCopy);
	}
};

export const cutToClipboard = ({
	cut,
	selectedItems,
	deleteItems,
}: {
	cut: Extract<TimelineCut, {canCut: true}>;
	selectedItems: readonly TimelineSelection[];
	deleteItems: () => Promise<unknown> | null;
}) => {
	// Effects are deleted by index, so a second cut would delete the next effect.
	if (writingCut !== null) {
		return;
	}

	const clipboard = {text: cut.text, html: cut.html};
	const revision = getSourceMutationRevision();
	writingCut = writeToClipboard(clipboard)
		.then(() => {
			// Another edit can move the effects, and they are deleted by index.
			if (revision === getSourceMutationRevision()) {
				deleteItems()?.catch((err) => {
					showNotification(getClipboardErrorText('cut', err), 2000);
				});
			} else {
				showNotification(
					'The project changed during the cut. The effects are in the clipboard.',
					3000,
				);
			}

			return {selectedItems, clipboard};
		})
		.catch((err) => {
			showNotification(getClipboardErrorText('cut', err), 2000);
			return null;
		})
		.finally(() => {
			writingCut = null;
		});
};

// The paste event still has the clipboard from before a pending cut, and the
// cut deletes by index. Paste the cut instead, after it deleted the effects.
export const waitForPendingCut = async ({
	clipboard,
	selectedItems,
	getSelectedItems,
}: {
	clipboard: ClipboardContent;
	selectedItems: readonly TimelineSelection[];
	getSelectedItems: () => readonly TimelineSelection[];
}): Promise<{
	clipboard: ClipboardContent;
	selectedItems: readonly TimelineSelection[];
}> => {
	const cut = writingCut === null ? null : await writingCut;
	if (cut === null) {
		return {clipboard, selectedItems};
	}

	return {
		clipboard: cut.clipboard,
		// The delete of the cut updated the selection that the cut was made on.
		selectedItems:
			cut.selectedItems === selectedItems ? getSelectedItems() : selectedItems,
	};
};
