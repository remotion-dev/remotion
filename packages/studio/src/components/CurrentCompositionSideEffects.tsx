import type React from 'react';
import {useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import {
	setCurrentCanvasContentId,
	setCurrentModal,
	setRenderJobs,
} from '../helpers/document-title';
import {getElementLibrary} from '../helpers/element-libraries';
import {getElementLibraryLabel} from '../helpers/get-element-library-label';
import {SelectedModalContext} from '../state/modals';
import {RenderQueueContext} from './RenderQueue/context';
import {useSettings} from './SettingsContext';

export const TitleUpdater: React.FC = () => {
	const renderQueue = useContext(RenderQueueContext);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const selectedModal = useContext(SelectedModalContext);
	const {jobs} = renderQueue;
	const {studioRuntimeConfig} = useSettings();

	useEffect(() => {
		if (!canvasContent) {
			setCurrentCanvasContentId(null);
			return;
		}

		if (canvasContent.type === 'composition') {
			setCurrentCanvasContentId(canvasContent.compositionId);
			return;
		}

		if (canvasContent.type === 'output') {
			setCurrentCanvasContentId(canvasContent.path);
			return;
		}

		if (canvasContent.type === 'output-blob') {
			setCurrentCanvasContentId(canvasContent.displayName);
			return;
		}

		if (canvasContent.type === 'new') {
			setCurrentCanvasContentId('New tab');
			return;
		}

		if (canvasContent.type === 'element-library') {
			const library = getElementLibrary(
				canvasContent.libraryUrl,
				studioRuntimeConfig?.elementLibraries ?? [],
			);
			setCurrentCanvasContentId(
				library ? getElementLibraryLabel(library) : 'Element Library',
			);
			return;
		}

		if (canvasContent.type === 'elements') {
			setCurrentCanvasContentId('Elements');
			return;
		}

		setCurrentCanvasContentId(
			canvasContent.type === 'settings' ? 'Settings' : canvasContent.asset,
		);
	}, [canvasContent, studioRuntimeConfig?.elementLibraries]);

	useEffect(() => {
		setRenderJobs(jobs);
	}, [jobs]);

	useEffect(() => {
		setCurrentModal(selectedModal);
	}, [selectedModal]);

	return null;
};
