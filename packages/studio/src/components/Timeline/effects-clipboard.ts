import type {TimelineCut} from '@remotion/sdk';
import {copyTextAndHtml} from '../../helpers/copy-text';
import {subscribeToExternalSourceChanges} from '../../helpers/external-source-changes';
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
	let editedOutsideStudio = false;
	const unsubscribe = subscribeToExternalSourceChanges(() => {
		editedOutsideStudio = true;
	});
	writingCut = copyTextAndHtml(clipboard)
		.then(() => {
			// Another edit can move the effects, and they are deleted by index.
			if (revision === getSourceMutationRevision() && !editedOutsideStudio) {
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
			unsubscribe();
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
