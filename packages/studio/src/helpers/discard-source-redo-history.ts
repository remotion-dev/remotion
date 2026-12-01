import {callApi} from '../components/call-api';
import {getBrowserStudioOperations} from './browser-studio-operations';
import {getPreviewServerConnectionState} from './preview-server-events';
import {getSequencePropsSourceSession} from './sequence-props-source-version';
import {runAfterSourceMutations} from './source-mutation-queue';

let retryForSession: string | null = null;

export const discardSourceRedoHistory = () => {
	const browserStudio = getBrowserStudioOperations();
	const session = getSequencePropsSourceSession();
	if (browserStudio && !browserStudio.discardRedoHistory) return;
	if (
		!browserStudio &&
		getPreviewServerConnectionState().type !== 'connected'
	) {
		retryForSession = session;
		return;
	}

	const discard =
		browserStudio?.discardRedoHistory ??
		(() => callApi('/api/discard-redo-history', {}));
	runAfterSourceMutations(discard).then(
		() => {
			retryForSession = null;
		},
		() => {
			retryForSession = session;
		},
	);
};

export const retrySourceRedoDiscard = (
	session: string | null,
	hasRedo: boolean,
) => {
	if (retryForSession !== null && retryForSession === session && hasRedo)
		discardSourceRedoHistory();
	else retryForSession = null;
};
