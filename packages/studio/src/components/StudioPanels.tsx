import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useState,
	useRef,
	useEffect,
} from 'react';
import {isSpecialTab} from '../helpers/is-special-tab';
import {noop} from '../helpers/noop';
import {EditorPanelsContext} from '../state/editor-panels';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {HigherZIndex, ZIndexContext} from '../state/z-index';
import {ActivePanelProvider, WithActivePanel} from './ActivePanel';
import {EditorPanel} from './EditorPanel';
import {ElementLibraryModal} from './ElementLibraryModal';
import {ExplorerSplitter} from './ExplorerSplitter';
import {ForceSpecificCursor} from './ForceSpecificCursor';
import {MenuBuildIndicator} from './MenuBuildIndicator';
import MobilePanel from './MobilePanel';
import {NotificationCenter} from './Notifications/NotificationCenter';
import {SplitterContainer} from './Splitter/SplitterContainer';
import {SplitterElement} from './Splitter/SplitterElement';
import {SplitterHandle} from './Splitter/SplitterHandle';
import {SplitterImperativeProvider} from './Splitter/SplitterImperativeContext';
import {WebMcpProvider} from './WebMcp';

const content: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minHeight: 0,
};

const panelScroller: React.CSSProperties = {
	display: 'flex',
	flex: 1,
	minHeight: 0,
	overflowX: 'auto',
	overflowY: 'hidden',
};
const minimumPanelWidth = 360;

const chrome: React.CSSProperties = {display: 'contents'};
export const StudioPanels: React.FC<{
	readonly Root: React.FC;
	readonly readOnlyStudio: boolean;
}> = ({Root, readOnlyStudio}) => {
	const {panels, activeId} = useContext(EditorPanelsContext);
	const scroller = useRef<HTMLDivElement>(null);
	const activeIndex = panels.findIndex((panel) => panel.id === activeId);
	useLayoutEffect(() => {
		const container = scroller.current;
		if (!container || panels.length < 2) {
			return;
		}

		const reveal = () => {
			container.scrollLeft =
				activeIndex === 0 ? 0 : container.scrollWidth - container.clientWidth;
		};

		const observer = new ResizeObserver(reveal);
		observer.observe(container);
		reveal();
		return () => observer.disconnect();
	}, [activeIndex, panels.length]);
	const canvasContent =
		panels.find((panel) => panel.id === activeId)?.selected ?? null;
	const editorZIndex = useContext(ZIndexContext);
	const selectedModal = useContext(SelectedModalContext);
	const {
		leftSidebarOverlayOpen,
		leftSidebarOverlayPreview,
		setLeftSidebarOverlayOpen,
	} = useContext(SidebarContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const library =
		selectedModal?.type === 'element-library'
			? selectedModal
			: selectedModal?.type === 'element-install' ||
				  selectedModal?.type === 'confirmation-dialog'
				? selectedModal.library
				: null;
	const dismiss = useCallback(() => {
		setSelectedModal(null);
	}, [setSelectedModal]);
	const closeLeftSidebarOverlay = useCallback(() => {
		setLeftSidebarOverlayOpen(false);
	}, [setLeftSidebarOverlayOpen]);
	useEffect(() => {
		if (selectedModal !== null || isSpecialTab(canvasContent)) {
			closeLeftSidebarOverlay();
		}
	}, [closeLeftSidebarOverlay, selectedModal, canvasContent]);

	const [draggingElement, setDraggingElement] = useState(false);
	const hideEditor = library !== null && !draggingElement;
	const libraryPanel = library ? (
		<ElementLibraryModal
			dragging={draggingElement}
			onDragChange={setDraggingElement}
			name={library.name}
			url={library.url}
			installState={
				selectedModal?.type === 'element-install' ? selectedModal : null
			}
			confirmationState={
				selectedModal?.type === 'confirmation-dialog' ? selectedModal : null
			}
		/>
	) : null;

	return (
		<ActivePanelProvider>
			<SplitterImperativeProvider>
				<WebMcpProvider>
					<ForceSpecificCursor />
					<div
						style={{...content, visibility: hideEditor ? 'hidden' : undefined}}
						inert={hideEditor}
						aria-hidden={hideEditor}
					>
						<HigherZIndex
							disabled={!leftSidebarOverlayOpen}
							containerStyle={chrome}
							onEscape={closeLeftSidebarOverlay}
							onOutsideClick={null}
						>
							{leftSidebarOverlayOpen && selectedModal === null ? (
								<WithActivePanel>
									<MobilePanel
										preview={leftSidebarOverlayPreview}
										readOnlyStudio={readOnlyStudio}
										onClose={closeLeftSidebarOverlay}
									/>
								</WithActivePanel>
							) : null}
							<ExplorerSplitter
								readOnlyStudio={readOnlyStudio}
								hideSidebar={hideEditor}
							>
								<ZIndexContext.Provider value={editorZIndex}>
									<div ref={scroller} style={panelScroller}>
										<div
											style={{
												display: 'flex',
												flex: 1,
												minWidth:
													panels.length > 1
														? panels.length * minimumPanelWidth + 1
														: 0,
											}}
										>
											<SplitterContainer
												header={null}
												orientation="vertical"
												width={null}
												id="editor-panels"
												maxFlex={0.72}
												minFlex={0.28}
												defaultFlex={0.5}
												maxFlexerSize={null}
												minFlexerSize={
													panels.length > 1 ? minimumPanelWidth : null
												}
												maxAntiFlexerSize={null}
												minAntiFlexerSize={
													panels.length > 1 ? minimumPanelWidth : null
												}
											>
												{panels.map((panel, index) => (
													<React.Fragment key={panel.id}>
														{index > 0 ? (
															<SplitterHandle
																label="Panel width"
																allowToCollapse="none"
																onCollapse={noop}
																onCollapseDuringDrag={null}
															/>
														) : null}
														<SplitterElement
															type={index === 0 ? 'flexer' : 'anti-flexer'}
															sticky={null}
														>
															<EditorPanel
																panel={panel}
																Root={Root}
																readOnlyStudio={readOnlyStudio}
															/>
														</SplitterElement>
													</React.Fragment>
												))}
											</SplitterContainer>
										</div>
									</div>
								</ZIndexContext.Provider>
							</ExplorerSplitter>
						</HigherZIndex>
					</div>
					{libraryPanel === null ? null : (
						<HigherZIndex
							onEscape={dismiss}
							onOutsideClick={null}
							containerStyle={chrome}
						>
							<WithActivePanel>{libraryPanel}</WithActivePanel>
						</HigherZIndex>
					)}
					<MenuBuildIndicator />
					<NotificationCenter />
				</WebMcpProvider>
			</SplitterImperativeProvider>
		</ActivePanelProvider>
	);
};
