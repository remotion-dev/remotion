import React, {useCallback} from 'react';
import {DIVIDER_BORDER} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ActionTooltip} from '../ActionTooltip';
import type {ExplorerSidebarPanel} from '../ExplorerPanelRef';
import type {RenderInlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {QuickSwitcherButton} from './QuickSwitcherButton';

const header: React.CSSProperties = {
	padding: '4px 4px 4px 8px',
	borderBottom: DIVIDER_BORDER,
	display: 'flex',
	alignItems: 'center',
	gap: 4,
};

const ellipsisSvgProps: React.SVGProps<SVGSVGElement> = {
	style: {
		height: 12,
	},
};

export const ExplorerQuickSwitcherTrigger: React.FC<{
	readonly mode: ExplorerSidebarPanel;
	readonly getActions: () => ComboboxValue[];
}> = ({mode, getActions}) => {
	const renderMoreActions: RenderInlineAction = useCallback((color) => {
		return <EllipsisIcon svgProps={ellipsisSvgProps} fill={color} />;
	}, []);
	const moreActionsTitle =
		mode === 'assets' ? 'More asset actions' : 'More composition actions';

	return (
		<div style={header}>
			<QuickSwitcherButton mode={mode} variant="explorer-search" />
			<ActionTooltip
				label="More actions"
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<InlineDropdown
					placement="cursor"
					variant={null}
					aria-label={moreActionsTitle}
					renderAction={renderMoreActions}
					getItems={getActions}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				/>
			</ActionTooltip>
		</div>
	);
};
