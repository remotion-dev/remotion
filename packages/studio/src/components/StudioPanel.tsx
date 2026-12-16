import React, {useCallback, useContext} from 'react';
import {createPortal} from 'react-dom';
import {BACKGROUND, DIVIDER_BORDER, WHITE} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {ArrowLeft} from '../icons/keys';
import {SetSelectedModalContext} from '../state/modals';
import {useZIndex} from '../state/z-index';
import {ActionTooltip} from './ActionTooltip';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';

const panel: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	overflow: 'hidden',
	backgroundColor: BACKGROUND,
	color: WHITE,
};

const fullscreenPanel: React.CSSProperties = {
	...panel,
	position: 'fixed',
	top: 0,
	left: 0,
	right: 0,
	bottom: 0,
};

const workspacePanel: React.CSSProperties = {
	...panel,
	flex: 1,
	minWidth: 0,
	minHeight: 0,
};

const header: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	flexShrink: 0,
	height: MENU_TOOLBAR_HEIGHT,
	paddingRight: 6,
	borderBottom: DIVIDER_BORDER,
};

const headerLeading: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	flexShrink: 0,
	gap: 6,
	minWidth: 0,
	padding: '0 6px',
};

const title: React.CSSProperties = {
	color: WHITE,
	fontSize: 13,
	minWidth: 0,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

const headerContentStyle: React.CSSProperties = {
	display: 'flex',
	flex: 1,
	justifyContent: 'flex-start',
	minWidth: 0,
};

const backButton: React.CSSProperties = {
	cursor: 'default',
};

export const StudioPanel: React.FC<{
	readonly placement: 'workspace' | 'fullscreen';
	readonly className: string | null;
	readonly children: React.ReactNode;
	readonly ariaLabel: string;
	readonly headerContent: React.ReactNode;
	readonly rightAction: React.ReactNode;
	readonly sidebarWidth: number | null;
}> = ({
	placement,
	className,
	children,
	ariaLabel,
	headerContent,
	rightAction,
	sidebarWidth,
}) => {
	const {getPortal} = useZIndex();
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const goBack = useCallback(() => {
		setSelectedModal(null);
	}, [setSelectedModal]);
	const renderBackIcon: RenderInlineAction = useCallback(() => {
		return <ArrowLeft />;
	}, []);
	const onPointerDown = useCallback((event: React.PointerEvent) => {
		event.stopPropagation();
	}, []);

	const content = (
		<div
			className={className ? `css-reset ${className}` : 'css-reset'}
			role="dialog"
			aria-label={ariaLabel}
			style={placement === 'fullscreen' ? fullscreenPanel : workspacePanel}
			onPointerDown={onPointerDown}
		>
			{placement === 'fullscreen' ? (
				<div style={header}>
					<div style={{...headerLeading, width: sidebarWidth ?? undefined}}>
						<ActionTooltip
							label="Back to Studio"
							shortcut={null}
							delay={800}
							dismissOnClick
						>
							<InlineAction
								aria-label="Back to Studio"
								className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
								onClick={goBack}
								renderAction={renderBackIcon}
								style={backButton}
								variant={null}
							/>
						</ActionTooltip>
						{sidebarWidth !== null && sidebarWidth < 100 ? null : (
							<div style={title}>{ariaLabel}</div>
						)}
					</div>
					<div style={headerContentStyle}>{headerContent}</div>
					{rightAction}
				</div>
			) : null}
			{children}
		</div>
	);
	return placement === 'fullscreen'
		? createPortal(content, getPortal())
		: content;
};
