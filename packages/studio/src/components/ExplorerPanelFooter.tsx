import React from 'react';
import {WHITE_ALPHA_08} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {CaretDown} from '../icons/caret';
import type {CompositionSortOrder} from '../state/folders';
import {ActionTooltip} from './ActionTooltip';
import {EXPLORER_ROW_HORIZONTAL_MARGIN} from './explorer-row-style';
import {InlineAction} from './InlineAction';
import {InlineDropdown} from './InlineDropdown';
import type {getRootCompositionMenuItems} from './root-composition-menu-items';

const footer: React.CSSProperties = {
	display: 'flex',
	justifyContent: 'space-between',
	alignItems: 'center',
	flexShrink: 0,
	height: 36,
	padding: `0 ${EXPLORER_ROW_HORIZONTAL_MARGIN}px`,
	borderTop: `1px solid ${WHITE_ALPHA_08}`,
};

const labeledButton: React.CSSProperties = {
	width: 'auto',
	padding: '0 7px',
	gap: 6,
	fontSize: 13,
	whiteSpace: 'nowrap',
};

const FooterPlus: React.FC<{readonly color: string}> = ({color}) => (
	<svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
		<path d="M1 7.5h13M7.5 1v13" stroke={color} strokeLinecap="round" />
	</svg>
);

export const CompositionPanelFooter: React.FC<{
	readonly menuItems: ReturnType<typeof getRootCompositionMenuItems>;
	readonly sortOrder: CompositionSortOrder;
}> = ({menuItems, sortOrder}) => {
	const sortDescription =
		sortOrder === 'registration'
			? 'Sorted as registered'
			: 'Sorted alphabetically';

	return (
		<div style={footer}>
			<InlineDropdown
				placement="top-left"
				variant={null}
				aria-haspopup="menu"
				aria-label="New composition or folder"
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={labeledButton}
				disabled={menuItems.creationDisabled}
				values={menuItems.creationItems}
				renderAction={(color) => (
					<>
						<FooterPlus color={color} />
						<CaretDown color={color} />
					</>
				)}
			/>
			<ActionTooltip
				label={sortDescription}
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<InlineDropdown
					placement="top-right"
					variant={null}
					aria-haspopup="menu"
					aria-label="Sort compositions"
					aria-description={sortDescription}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
					values={menuItems.sortItems}
					renderAction={(color) => (
						<svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
							<path
								d="M1.5 3.5h13M3.5 8h9M5.5 12.5h5"
								stroke={color}
								strokeLinecap="round"
								strokeWidth={1.4}
							/>
						</svg>
					)}
				/>
			</ActionTooltip>
		</div>
	);
};

export const AssetPanelFooter: React.FC<{
	readonly onUpload: () => void;
	readonly disabled: boolean;
}> = ({onUpload, disabled}) => {
	return (
		<div style={footer}>
			<InlineAction
				variant={null}
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={labeledButton}
				disabled={disabled}
				onClick={onUpload}
				renderAction={(color) => (
					<>
						<FooterPlus color={color} />
						Add media
					</>
				)}
			/>
		</div>
	);
};
