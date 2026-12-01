import {callApi} from '../components/call-api';
import {getBrowserStudioOperations} from './browser-studio-operations';
import {getPreviewServerConnectionState} from './preview-server-events';
import {getSequencePropsSourceSession} from './sequence-props-source-version';
import {runAfterSourceMutations} from './source-mutation-queue';

let retryForSession: string | null = null;

export const discardSourceRedoHistory = () => {
	const browserStudio = getBrowserStudioOperations();
	const session = getSequencePropsSourceSession();
	if (
		browserStudio === null &&
		getPreviewServerConnectionState().type !== 'connected'
	) {
		retryForSession = session;
		return;
	}

	const discard =
		browserStudio === null
			? () => callApi('/api/discard-redo-history', {})
			: browserStudio.discardRedoHistory;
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
