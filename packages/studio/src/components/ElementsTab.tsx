import type {StudioElementLibrary} from '@remotion/studio-shared';
import React, {useCallback, useContext, useRef, useState} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	BACKGROUND,
	INPUT_BACKGROUND,
	LIGHT_TEXT,
	TIMELINE_BLUE,
	WHITE,
	WHITE_ALPHA_05,
	WHITE_ALPHA_10,
	WHITE_ALPHA_40,
} from '../helpers/colors';
import {curatedElementLibraries} from '../helpers/element-libraries';
import {useElementLibraryImages} from '../helpers/element-library-images';
import {getElementLibraryLabel} from '../helpers/get-element-library-label';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';
import {canEditStudioConfig} from '../helpers/settings-tab-availability';
import {EllipsisIcon} from '../icons/ellipsis';
import {Plus} from '../icons/plus';
import {StarIcon} from '../icons/star';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {ActionTooltip} from './ActionTooltip';
import {Button} from './Button';
import {ContextMenu} from './ContextMenu';
import {ElementLibraryDialog} from './ElementLibraryDialog';
import {LibraryFavicon} from './ElementLibraryIcon';
import {InlineAction} from './InlineAction';
import {InlineDropdown} from './InlineDropdown';
import {VERTICAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {useSettings} from './SettingsContext';

const container: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	flex: 1,
	minHeight: 0,
	overflowY: 'auto',
	padding: '24px clamp(12px, 4%, 32px)',
};

const directory: React.CSSProperties = {
	maxWidth: 760,
	margin: '0 auto',
};

const heading: React.CSSProperties = {
	color: WHITE,
	fontSize: 16,
	fontWeight: 600,
	lineHeight: '24px',
	margin: 0,
};

const savedHeader: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'space-between',
};

const libraryGrid: React.CSSProperties = {
	display: 'grid',
	gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 210px), 1fr))',
	alignItems: 'start',
	gap: 14,
	marginTop: 10,
};

const libraryButton: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: WHITE_ALPHA_05,
		hoverBackground: WHITE_ALPHA_10,
		idleColor: WHITE,
		hoverColor: WHITE,
	}),
	border: 'none',
	borderRadius: 7,
	cursor: 'default',
	display: 'block',
	overflow: 'hidden',
	padding: 0,
	textAlign: 'left',
	width: '100%',
};

const label: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 9,
	padding: '0 12px',
	minHeight: 44,
};

const nameStyle: React.CSSProperties = {
	fontSize: 13,
	fontWeight: 500,
	minWidth: 0,
	overflow: 'hidden',
	whiteSpace: 'nowrap',
	textOverflow: 'ellipsis',
};

const preview: React.CSSProperties = {
	display: 'grid',
	placeItems: 'center',
	aspectRatio: '1200 / 630',
	backgroundColor: INPUT_BACKGROUND,
	overflow: 'hidden',
};

const banner: React.CSSProperties = {
	display: 'block',
	minHeight: 0,
	height: '100%',
	objectFit: 'cover',
	width: '100%',
};

const action: React.CSSProperties = {
	display: 'flex',
	position: 'absolute',
	right: 9,
	bottom: 10,
};

const libraryItem: React.CSSProperties = {
	minWidth: 0,
	position: 'relative',
};

const reorderLine: React.CSSProperties = {
	backgroundColor: TIMELINE_BLUE,
	pointerEvents: 'none',
	position: 'absolute',
	zIndex: 1,
};

const libraryReorderMimeType = 'application/remotion-element-library-reorder';

const LibraryCard: React.FC<{
	readonly library: StudioElementLibrary;
	readonly curatedBannerUrl: string | null;
	readonly draggable: boolean;
	readonly canManageLibraries: boolean;
}> = ({library, curatedBannerUrl, draggable, canManageLibraries}) => {
	const {dispatch} = useContext(EditorPanelsContext);
	const {id: panelId} = useContext(EditorPanelContext)!;
	const images = useElementLibraryImages(library.url);
	const bannerUrl = curatedBannerUrl ?? images?.ogImage ?? null;
	const [failedBanner, setFailedBanner] = useState<string | null>(null);
	const name = getElementLibraryLabel(library);
	return (
		<button
			type="button"
			className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
			style={libraryButton}
			aria-label={name}
			title={library.url}
			draggable={draggable}
			onClick={() =>
				dispatch({
					type: 'open',
					panelId,
					content: {type: 'element-library', libraryUrl: library.url},
					index: null,
				})
			}
		>
			<span style={preview}>
				{bannerUrl && bannerUrl !== failedBanner ? (
					<img
						style={banner}
						alt=""
						src={bannerUrl}
						draggable={false}
						crossOrigin={curatedBannerUrl ? 'anonymous' : undefined}
						referrerPolicy="no-referrer"
						loading="lazy"
						onError={() => setFailedBanner(bannerUrl)}
					/>
				) : (
					<LibraryFavicon
						candidates={images?.favicons ?? []}
						color={LIGHT_TEXT}
						size={44}
					/>
				)}
			</span>
			<span style={{...label, paddingRight: canManageLibraries ? 40 : 12}}>
				{draggable ? (
					<svg
						aria-hidden
						width="8"
						height="14"
						viewBox="0 0 8 14"
						fill={WHITE_ALPHA_40}
						style={{flexShrink: 0, cursor: 'grab'}}
					>
						<circle cx="1.5" cy="2" r="1.25" />
						<circle cx="6.5" cy="2" r="1.25" />
						<circle cx="1.5" cy="7" r="1.25" />
						<circle cx="6.5" cy="7" r="1.25" />
						<circle cx="1.5" cy="12" r="1.25" />
						<circle cx="6.5" cy="12" r="1.25" />
					</svg>
				) : null}
				<LibraryFavicon
					candidates={images?.favicons ?? []}
					color={LIGHT_TEXT}
					size={18}
				/>
				<span style={nameStyle}>{name}</span>
			</span>
		</button>
	);
};

export const ElementsTab: React.FC = () => {
	const [libraryDialog, setLibraryDialog] = useState<{
		library: StudioElementLibrary | null;
	} | null>(null);
	const closeLibraryDialog = useCallback(() => setLibraryDialog(null), []);
	const draggedLibrary = useRef<string | null>(null);
	const [dropTarget, setDropTarget] = useState<{
		url: string;
		before: boolean;
		sideBySide: boolean;
	} | null>(null);
	const {
		studioRuntimeConfig,
		addElementLibrary,
		removeElementLibrary,
		reorderElementLibraries,
	} = useSettings();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const canManageLibraries = canEditStudioConfig({
		isBrowserStudio: getBrowserStudioOperations() !== null,
		previewServerConnected: previewServerState.type === 'connected',
		readOnlyStudio: window.remotion_isReadOnlyStudio,
	});
	const libraries = studioRuntimeConfig?.elementLibraries ?? [];
	const explore = curatedElementLibraries.filter(
		(entry) => !libraries.some((library) => library.url === entry.url),
	);
	const canReorder = canManageLibraries && libraries.length > 1;

	const moveLibrary = (fromUrl: string, toIndex: number) => {
		const urls = libraries.map((library) => library.url);
		const fromIndex = urls.indexOf(fromUrl);
		if (
			fromIndex === -1 ||
			fromIndex === toIndex ||
			toIndex < 0 ||
			toIndex >= urls.length
		)
			return;
		urls.splice(fromIndex, 1);
		urls.splice(toIndex, 0, fromUrl);
		reorderElementLibraries(urls);
	};

	const getDropTarget = (
		event: React.DragEvent<HTMLDivElement>,
		index: number,
	) => {
		if (
			!canManageLibraries ||
			!Array.from(event.dataTransfer.types).includes(libraryReorderMimeType)
		)
			return null;
		const draggedUrl =
			draggedLibrary.current ??
			event.dataTransfer.getData(libraryReorderMimeType);
		const fromIndex = libraries.findIndex(
			(library) => library.url === draggedUrl,
		);
		if (fromIndex === -1) return null;
		const rect = event.currentTarget.getBoundingClientRect();
		const sideBySide =
			event.currentTarget.offsetWidth * 2 <=
			event.currentTarget.parentElement!.clientWidth;
		const before = sideBySide
			? event.clientX < rect.left + rect.width / 2
			: event.clientY < rect.top + rect.height / 2;
		const insertionIndex = before ? index : index + 1;
		const toIndex =
			insertionIndex > fromIndex ? insertionIndex - 1 : insertionIndex;
		return toIndex === fromIndex ? null : {before, toIndex, sideBySide};
	};

	return (
		<div
			className={`css-reset ${VERTICAL_SCROLLBAR_CLASSNAME}`}
			role="region"
			aria-label="Elements"
			style={container}
		>
			<div style={directory}>
				<div style={savedHeader}>
					<h2 style={heading}>Saved</h2>
					{canManageLibraries ? (
						<Button
							size="compact"
							buttonContainerStyle={{
								display: 'flex',
								alignItems: 'center',
								gap: 6,
							}}
							onClick={() => setLibraryDialog({library: null})}
						>
							<Plus width={12} height={12} color="currentColor" />
							Add library…
						</Button>
					) : null}
				</div>
				<div
					style={libraryGrid}
					onDragLeave={(event) => {
						if (
							event.relatedTarget instanceof Node &&
							event.currentTarget.contains(event.relatedTarget)
						)
							return;
						setDropTarget(null);
					}}
				>
					{libraries.length === 0 ? (
						<div
							style={{color: LIGHT_TEXT, fontSize: 13, gridColumn: '1 / -1'}}
						>
							No saved libraries yet.
						</div>
					) : null}
					{libraries.map((library, index) => {
						const getItems = (): ComboboxValue[] => {
							if (!canManageLibraries) return [];
							return [
								{
									type: 'item',
									id: 'edit-library',
									value: 'edit-library',
									label: 'Edit…',
									keyHint: null,
									leftItem: null,
									subMenu: null,
									quickSwitcherLabel: null,
									onClick: () => setLibraryDialog({library}),
								},
								{type: 'divider', id: 'remove-library-divider'},
								{
									type: 'item',
									id: 'remove-library',
									value: 'remove-library',
									label: 'Remove from Saved',
									leftItem: null,
									keyHint: null,
									quickSwitcherLabel: null,
									subMenu: null,
									onClick: () => removeElementLibrary(library.url),
								},
							];
						};

						return (
							<div
								key={library.url}
								style={libraryItem}
								onDragStart={(event) => {
									draggedLibrary.current = library.url;
									event.dataTransfer.effectAllowed = 'move';
									event.dataTransfer.setData(
										libraryReorderMimeType,
										library.url,
									);
									event.stopPropagation();
								}}
								onDragEnd={() => {
									draggedLibrary.current = null;
									setDropTarget(null);
								}}
								onDragOver={(event) => {
									const target = getDropTarget(event, index);
									if (target === null) {
										setDropTarget(null);
										return;
									}

									event.preventDefault();
									event.stopPropagation();
									event.dataTransfer.dropEffect = 'move';
									setDropTarget((current) =>
										current?.url === library.url &&
										current.before === target.before &&
										current.sideBySide === target.sideBySide
											? current
											: {
													url: library.url,
													before: target.before,
													sideBySide: target.sideBySide,
												},
									);
								}}
								onDrop={(event) => {
									const target = getDropTarget(event, index);
									const fromUrl =
										draggedLibrary.current ??
										event.dataTransfer.getData(libraryReorderMimeType);
									draggedLibrary.current = null;
									setDropTarget(null);
									if (target === null || fromUrl === null) return;
									event.preventDefault();
									event.stopPropagation();
									moveLibrary(fromUrl, target.toIndex);
								}}
								onKeyDown={(event) => {
									if (
										!canManageLibraries ||
										!event.altKey ||
										!['ArrowUp', 'ArrowDown'].includes(event.key)
									)
										return;
									event.preventDefault();
									event.stopPropagation();
									moveLibrary(
										library.url,
										index + (event.key === 'ArrowUp' ? -1 : 1),
									);
								}}
							>
								{dropTarget?.url === library.url ? (
									<div
										style={{
											...reorderLine,
											...(dropTarget.sideBySide
												? {
														top: 0,
														bottom: 0,
														width: 2,
														[dropTarget.before ? 'left' : 'right']: -8,
													}
												: {
														left: 0,
														right: 0,
														height: 2,
														[dropTarget.before ? 'top' : 'bottom']: -8,
													}),
										}}
									/>
								) : null}
								<ContextMenu getItems={getItems}>
									<LibraryCard
										library={library}
										curatedBannerUrl={
											curatedElementLibraries.find(
												(entry) => entry.url === library.url,
											)?.bannerUrl ?? null
										}
										canManageLibraries={canManageLibraries}
										draggable={canReorder}
									/>
									{canManageLibraries ? (
										<div style={action}>
											<InlineDropdown
												placement="bottom-right"
												variant={null}
												aria-label={`Manage ${getElementLibraryLabel(library)}`}
												getItems={getItems}
												renderAction={(color) => (
													<EllipsisIcon
														fill={color}
														svgProps={{width: 16, height: 16}}
													/>
												)}
											/>
										</div>
									) : null}
								</ContextMenu>
							</div>
						);
					})}
				</div>
				{explore.length > 0 ? (
					<>
						<h2 style={{...heading, marginTop: 26}}>Explore</h2>
						<div style={libraryGrid}>
							{explore.map(({bannerUrl, ...library}) => (
								<div key={library.url} style={libraryItem}>
									<LibraryCard
										library={library}
										curatedBannerUrl={bannerUrl}
										canManageLibraries={canManageLibraries}
										draggable={false}
									/>
									{canManageLibraries ? (
										<div style={action}>
											<ActionTooltip
												label="Save library"
												shortcut={null}
												delay={500}
												dismissOnClick
											>
												<InlineAction
													aria-label={`Save ${library.displayName}`}
													variant={null}
													renderAction={(color) => (
														<StarIcon
															aria-hidden
															color={color}
															width={16}
															height={16}
														/>
													)}
													onClick={() => addElementLibrary(library)}
												/>
											</ActionTooltip>
										</div>
									) : null}
								</div>
							))}
						</div>
					</>
				) : null}
			</div>
			{libraryDialog === null ? null : (
				<ElementLibraryDialog
					library={libraryDialog.library}
					onClose={closeLibraryDialog}
				/>
			)}
		</div>
	);
};
