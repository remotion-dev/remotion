import React, {useEffect, useState} from 'react';
import {BACKGROUND, LIGHT_TEXT, WHITE_ALPHA_05} from '../helpers/colors';
import {getElementLibrary} from '../helpers/element-libraries';
import {getElementLibraryLabel} from '../helpers/get-element-library-label';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {useBrowseElements} from '../helpers/use-browse-elements';
import {useElementLibraryNavigation} from '../helpers/use-element-library-navigation';
import {StarIcon} from '../icons/star';
import {ActionTooltip} from './ActionTooltip';
import {Button} from './Button';
import {ElementLibraryFrame} from './ElementLibraryFrame';
import {InlineAction} from './InlineAction';
import {useSettings} from './SettingsContext';

const content: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	display: 'flex',
	flex: 1,
	flexDirection: 'column',
	minHeight: 0,
	minWidth: 0,
};

const toolbar: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flexShrink: 0,
	gap: 2,
	padding: '5px 6px',
};

const urlBar: React.CSSProperties = {
	backgroundColor: WHITE_ALPHA_05,
	borderRadius: 4,
	display: 'flex',
	flex: 1,
	height: 22,
	margin: '0 4px',
	minWidth: 0,
	padding: '0 8px',
};

const urlText: React.CSSProperties = {
	backgroundColor: 'transparent',
	border: 'none',
	color: LIGHT_TEXT,
	cursor: 'default',
	fontFamily: 'inherit',
	fontSize: 12,
	height: '100%',
	maskImage:
		'linear-gradient(to right, black calc(100% - 16px), transparent calc(100% - 6px))',
	minWidth: 0,
	padding: 0,
	textOverflow: 'clip',
	WebkitMaskImage:
		'linear-gradient(to right, black calc(100% - 16px), transparent calc(100% - 6px))',
	width: '100%',
};

const LibraryAction: React.FC<{
	readonly label: string;
	readonly tooltip: string;
	readonly path: string;
	readonly onClick: (() => void) | null;
}> = ({label, tooltip, path, onClick}) => (
	<ActionTooltip label={tooltip} shortcut={null} delay={500} dismissOnClick>
		<InlineAction
			aria-label={label}
			variant={null}
			disabled={onClick === null}
			onClick={() => onClick?.()}
			renderAction={(color) => (
				<svg
					aria-hidden
					width={16}
					height={16}
					viewBox="0 0 16 16"
					fill="none"
					stroke={color}
					strokeWidth={1.25}
					strokeLinecap="round"
					strokeLinejoin="round"
				>
					<path d={path} />
				</svg>
			)}
		/>
	</ActionTooltip>
);

export const ElementLibraryTab: React.FC<{
	readonly libraryUrl: string;
}> = ({libraryUrl}) => {
	const {
		studioRuntimeConfig,
		canEditConfig,
		addElementLibrary,
		removeElementLibrary,
	} = useSettings();
	const browseElements = useBrowseElements();
	const navigation = useElementLibraryNavigation(libraryUrl);
	const libraries = studioRuntimeConfig?.elementLibraries ?? [];
	const currentLibrary = getElementLibrary(libraryUrl, libraries);
	// A custom library disappears from the settings when it is unstarred.
	const [lastLibrary, setLastLibrary] = useState(currentLibrary);
	useEffect(() => {
		if (currentLibrary) {
			setLastLibrary(currentLibrary);
		}
	}, [currentLibrary]);

	const library = currentLibrary ?? lastLibrary;
	const isSaved = libraries.some((entry) => entry.url === libraryUrl);
	const starLabel = isSaved ? 'Remove from Saved' : 'Save library';

	if (!library) {
		return (
			<div
				className="css-reset"
				style={{
					...content,
					alignItems: 'center',
					justifyContent: 'center',
					color: LIGHT_TEXT,
					gap: 8,
				}}
			>
				{studioRuntimeConfig === null ? null : (
					<>
						This library is no longer available.
						<Button onClick={() => browseElements(null)}>
							Browse Elements
						</Button>
					</>
				)}
			</div>
		);
	}

	return (
		<div style={content} className="css-reset">
			<div style={toolbar} role="group" aria-label="Library navigation">
				{navigation.hasHistory ? (
					<>
						<LibraryAction
							label="Back"
							tooltip="Back"
							path="M7 3 2 8l5 5 M2 8h12"
							onClick={navigation.back}
						/>
						<LibraryAction
							label="Forward"
							tooltip="Forward"
							path="M9 3l5 5-5 5 M14 8H2"
							onClick={navigation.forward}
						/>
					</>
				) : null}
				<LibraryAction
					label="Home"
					tooltip="Library home"
					path="M1.5 7 8 1.5 14.5 7 M3 6v8h3.5V9.5h3V14H13V6"
					onClick={navigation.home}
				/>
				{navigation.canReloadCurrentPage ? (
					<LibraryAction
						label="Reload"
						tooltip="Reload"
						path="M13.5 6A5.8 5.8 0 1 0 13.5 10 M13.5 2v4h-4"
						onClick={navigation.reload}
					/>
				) : null}
				<div style={urlBar}>
					<input
						aria-label="Element library URL"
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						readOnly
						title={navigation.reported ? 'URL' : 'Library starting URL'}
						style={urlText}
						type="text"
						value={navigation.currentUrl}
					/>
				</div>
				{canEditConfig ? (
					<ActionTooltip
						label={starLabel}
						shortcut={null}
						delay={500}
						dismissOnClick
					>
						<InlineAction
							aria-label={starLabel}
							variant={null}
							onClick={() => {
								if (isSaved) {
									removeElementLibrary(libraryUrl);
								} else {
									addElementLibrary(library);
								}
							}}
							renderAction={(color) => (
								<StarIcon
									aria-hidden
									color={color}
									width={16}
									height={16}
									style={{fill: isSaved ? color : 'none'}}
								/>
							)}
						/>
					</ActionTooltip>
				) : null}
				<LibraryAction
					label="Open in new tab"
					tooltip="Open in new tab"
					path="M7 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V9 M9 2h5v5 M14 2 7 9"
					onClick={() =>
						window.open(navigation.currentUrl, '_blank', 'noopener,noreferrer')
					}
				/>
			</div>
			<ElementLibraryFrame
				key={navigation.frame.key}
				name={getElementLibraryLabel(library)}
				url={navigation.frame.url}
				context={null}
				captionStyleSelection={null}
				navigation={navigation.connection}
			/>
		</div>
	);
};
