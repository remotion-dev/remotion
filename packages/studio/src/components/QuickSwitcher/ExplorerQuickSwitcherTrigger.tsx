import React, {useCallback, useContext} from 'react';
import {
	DIVIDER_BORDER,
	LIGHT_TEXT,
	WHITE,
	WHITE_ALPHA_06,
} from '../../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {areKeyboardShortcutsDisabled} from '../../helpers/use-keybinding';
import {useKeyboardShortcutLabel} from '../../helpers/use-keyboard-shortcut-label';
import {EllipsisIcon} from '../../icons/ellipsis';
import {SearchIcon} from '../../icons/search';
import {SetSelectedModalContext} from '../../state/modals';
import {ActionTooltip} from '../ActionTooltip';
import type {ExplorerSidebarPanel} from '../ExplorerPanelRef';
import {InlineAction, type RenderInlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import {staticSectionTitle} from '../InspectorPanel/styles';
import {INSPECTOR_PANEL_HORIZONTAL_PADDING} from '../InspectorPanelLayout';
import {KeyboardShortcutLabel} from '../KeyboardShortcutLabel';
import type {ComboboxValue} from '../NewComposition/ComboBox';

const quickSwitcherArea: React.CSSProperties = {
	padding: '4px 4px 4px 8px',
	borderBottom: DIVIDER_BORDER,
	display: 'flex',
	alignItems: 'center',
	gap: 4,
};

const sectionHeaderArea: React.CSSProperties = {
	...quickSwitcherArea,
	paddingLeft: INSPECTOR_PANEL_HORIZONTAL_PADDING,
};

const quickSwitcherTrigger: React.CSSProperties = {
	borderRadius: 4,
	padding: '4px 10px 4px 12px',
	fontSize: 12,
	cursor: 'default',
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'space-between',
	border: 'none',
	flex: 1,
	appearance: 'none',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	...hoverableStyle({
		idleBackground: WHITE_ALPHA_06,
		hoverBackground: WHITE_ALPHA_06,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
};

const shortcutLabel: React.CSSProperties = {
	fontSize: 11,
	opacity: 'var(--remotion-studio-explorer-shortcut-opacity)',
};

const ellipsisSvgProps: React.SVGProps<SVGSVGElement> = {
	style: {
		height: 12,
	},
};

export const ExplorerQuickSwitcherTrigger: React.FC<{
	readonly mode: ExplorerSidebarPanel;
	readonly tabIndex: number;
	readonly getActions: () => ComboboxValue[];
}> = ({mode, tabIndex, getActions}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const {setSelectedModal} = useContext(SetSelectedModalContext);

	const openQuickSwitcher = useCallback(() => {
		setSelectedModal({
			type: 'quick-switcher',
			mode,
			invocationTimestamp: Date.now(),
			assetSelection: null,
			compositionSelection: null,
		});
	}, [mode, setSelectedModal]);
	const renderMoreActions: RenderInlineAction = useCallback((color) => {
		return <EllipsisIcon svgProps={ellipsisSvgProps} fill={color} />;
	}, []);
	const moreActionsTitle =
		mode === 'assets' ? 'More asset actions' : 'More composition actions';
	const searchLabel = `Search ${mode}`;
	const quickSwitcherShortcut = useKeyboardShortcutLabel('quickSwitcher');
	const shortcut = areKeyboardShortcutsDisabled()
		? null
		: quickSwitcherShortcut;

	return (
		<div style={experimentalLayout ? sectionHeaderArea : quickSwitcherArea}>
			{experimentalLayout ? (
				<>
					<h2 style={staticSectionTitle}>
						{mode === 'assets' ? 'Assets' : 'Compositions'}
					</h2>
					<ActionTooltip
						label={searchLabel}
						shortcut={shortcut}
						delay={800}
						dismissOnClick
					>
						<InlineAction
							variant={null}
							aria-label={searchLabel}
							onClick={openQuickSwitcher}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							renderAction={(color) => (
								<SearchIcon color={color} width={16} height={16} />
							)}
						/>
					</ActionTooltip>
				</>
			) : (
				<button
					type="button"
					style={quickSwitcherTrigger}
					onClick={openQuickSwitcher}
					tabIndex={tabIndex}
					className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
				>
					Search...
					{shortcut ? (
						<KeyboardShortcutLabel shortcut={shortcut} style={shortcutLabel} />
					) : null}
				</button>
			)}
			<ActionTooltip
				label="More actions"
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<InlineDropdown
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
