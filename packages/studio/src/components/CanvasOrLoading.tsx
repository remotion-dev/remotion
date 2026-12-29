import type {Size} from '@remotion/player';
import React, {useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import type {OnRetry} from '../error-overlay/remotion-overlay/ErrorDisplay';
import {ErrorLoader} from '../error-overlay/remotion-overlay/ErrorLoader';
import {BACKGROUND, WHITE} from '../helpers/colors';
import {getRoute} from '../helpers/url-state';
import {CompositionListContext} from '../state/composition-list';
import {ActivePanelContext} from '../state/editor-panels';
import {Canvas} from './Canvas';
import {FramePersistor} from './FramePersistor';
import {VERTICAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import {RefreshCompositionOverlay} from './RefreshCompositionOverlay';
import {RenderErrorContext} from './RenderErrorContext';
import {
	RunningCalculateMetadata,
	loaderLabel,
} from './RunningCalculateMetadata';
import {useTimelineRefs} from './Timeline/timeline-refs';
import {WelcomeActions} from './WelcomeActions';
import {ZoomPersistor} from './ZoomPersistor';

const container: React.CSSProperties = {
	color: WHITE,
	flex: 1,
	justifyContent: 'center',
	alignItems: 'center',
	display: 'flex',
	backgroundColor: BACKGROUND,
	flexDirection: 'column',
};

export const CanvasOrLoading: React.FC<{
	readonly size: Size;
}> = ({size}) => {
	const active = useContext(ActivePanelContext);
	const {ensureFrameIsInViewport, getCurrentFrame} = useTimelineRefs();

	const resolved = Internals.useResolvedVideoConfig(null);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const {compositionListState} = useContext(CompositionListContext);
	const {error: renderError} = useContext(RenderErrorContext);

	useEffect(() => {
		if (
			resolved?.type !== 'success' &&
			resolved?.type !== 'success-and-refreshing'
		) {
			return;
		}

		const c = resolved.result;

		setTimeout(() => {
			ensureFrameIsInViewport({
				direction: 'center',
				frame: getCurrentFrame(),
				durationInFrames: c.durationInFrames,
			});
		});
	}, [resolved, ensureFrameIsInViewport, getCurrentFrame]);

	if (renderError) {
		return (
			<ErrorLoading
				error={renderError}
				calculateMetadataContext={false}
				onRetry={null}
			/>
		);
	}

	if (!canvasContent) {
		if (compositionListState !== 'ready') {
			return null;
		}

		const route = getRoute();
		if (!active || route === '' || route === '/') {
			return <WelcomeActions />;
		}

		return (
			<div style={container} className="css-reset">
				<div style={loaderLabel}>
					Composition with ID {decodeURIComponent(route.substring(1))} not
					found.
				</div>
			</div>
		);
	}

	const content = (
		<>
			{resolved?.type === 'success' ||
			resolved?.type === 'success-and-refreshing' ? (
				<FramePersistor />
			) : null}
			<ZoomPersistor />
			<Canvas size={size} canvasContent={canvasContent} />
			{resolved?.type === 'success-and-refreshing' ? (
				<RefreshCompositionOverlay />
			) : null}
		</>
	);
	if (canvasContent.type !== 'composition') {
		return content;
	}

	if (!resolved) {
		return null;
	}

	if (resolved.type === 'loading') {
		return (
			<div style={container} className="css-reset">
				<RunningCalculateMetadata />
			</div>
		);
	}

	if (resolved.type === 'error') {
		return (
			<ErrorLoading
				error={resolved.error}
				calculateMetadataContext
				onRetry={() =>
					Internals.resolveCompositionsRef.current?.reloadCurrentlySelectedComposition()
				}
			/>
		);
	}

	return content;
};

const loaderContainer: React.CSSProperties = {
	marginLeft: 'auto',
	marginRight: 'auto',
	width: '100%',
	position: 'absolute',
	height: '100%',
	overflowY: 'auto',
};

const ErrorLoading: React.FC<{
	readonly error: Error;
	readonly calculateMetadataContext: boolean;
	readonly onRetry: OnRetry;
}> = ({error, calculateMetadataContext, onRetry}) => {
	return (
		<div style={loaderContainer} className={VERTICAL_SCROLLBAR_CLASSNAME}>
			<ErrorLoader
				key={error.stack}
				canHaveDismissButton={false}
				keyboardShortcuts
				error={error}
				onRetry={onRetry}
				calculateMetadata={calculateMetadataContext}
			/>
		</div>
	);
};
