import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from 'react';
import type {_InternalTypes, CanvasContent} from 'remotion';
import {
	CURRENT_COLOR,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_06,
} from '../../helpers/colors';
import type {AssetFileType} from '../../helpers/get-preview-file-type';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {isMac} from '../../helpers/is-mac';
import {noop} from '../../helpers/noop';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../../helpers/use-keybinding';
import {ExpandedFolderIcon} from '../../icons/folder';
import {SplitPanelIcon} from '../../icons/split-panel';
import {StillIcon} from '../../icons/still';
import {UploadIcon} from '../../icons/upload';
import {FilmIcon} from '../../icons/video';
import {SetSelectedModalContext} from '../../state/modals';
import {ActionTooltip} from '../ActionTooltip';
import {AssetFileIcon} from '../AssetFileIcon';
import {getCompositionContextMenuItems} from '../composition-menu-items';
import {ContextMenu} from '../ContextMenu';
import {InlineAction} from '../InlineAction';
import {Spacing} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {usePanelActions} from '../panel-menu-items';
import {useResolvedStack} from '../Timeline/use-resolved-stack';
import {useOpenInMenuApps} from '../use-open-in-menu-apps';
import {
	QUICK_SWITCHER_RESULT_LABEL_FONT_SIZE,
	useScrollIntoViewOnSelected,
} from './shared';

type QuickSwitcherResultDetail =
	| {
			type: 'asset';
			fileType: AssetFileType;
	  }
	| {
			type: 'composition';
			composition: _InternalTypes['AnyComposition'];
			compositionType: 'composition' | 'still';
			level: number;
	  }
	| {
			type: 'menu-item';
	  }
	| {
			type: 'select-file';
	  }
	| {
			type: 'search-result';
			titleLine: string;
			subtitleLine: string;
	  };

export type TQuickSwitcherResult =
	| ({
			title: string;
			id: string;
			onSelected: () => void;
	  } & QuickSwitcherResultDetail)
	| {
			title: string;
			id: string;
			type: 'folder';
			level: number;
	  };

export const isQuickSwitcherResultSelectable = (
	result: TQuickSwitcherResult,
): result is Exclude<TQuickSwitcherResult, {type: 'folder'}> => {
	return result.type !== 'folder';
};

const container: React.CSSProperties = {
	paddingLeft: 16,
	paddingRight: 16,

	display: 'flex',
	flexDirection: 'row',
	alignItems: 'center',
	cursor: 'default',
	marginBottom: 1,
	marginLeft: 4,
	marginRight: 4,
	borderRadius: 4,
};

const label: React.CSSProperties = {
	whiteSpace: 'nowrap',
	textOverflow: 'ellipsis',
};

const searchLabel: React.CSSProperties = {
	...label,
	lineHeight: 1.25,
};

const iconStyle: React.CSSProperties = {
	width: 18,
	height: 18,
	flexShrink: 0,
};

const selectFileIconStyle: React.CSSProperties = {
	...iconStyle,
	width: 20,
	height: 20,
};

const labelContainer: React.CSSProperties = {
	overflow: 'hidden',
	flex: 1,
	paddingTop: 5,
	paddingBottom: 5,
};

export const QuickSwitcherResult: React.FC<{
	readonly result: TQuickSwitcherResult;
	readonly selected: boolean;
	readonly allowOpenBeside: boolean;
}> = ({result, selected, allowOpenBeside}) => {
	const ref = useRef<HTMLDivElement>(null);
	const keybindings = useKeybinding();
	const onSelected = result.type === 'folder' ? null : result.onSelected;
	const composition = result.type === 'composition' ? result.composition : null;
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {connectionStatus, openInApps} = useOpenInMenuApps();
	const resolvedLocation = useResolvedStack(composition?.stack ?? null);
	const {openItem, openBeside, destination} = usePanelActions();
	const content = useMemo((): CanvasContent | null => {
		if (!allowOpenBeside) {
			return null;
		}

		if (result.type === 'composition') {
			return {type: 'composition', compositionId: result.composition.id};
		}

		if (result.type === 'asset') {
			return {type: 'asset', asset: result.title};
		}

		return null;
	}, [allowOpenBeside, result]);
	const onActivate = useCallback(
		(event: React.MouseEvent | KeyboardEvent) => {
			if (event.altKey && content) {
				openBeside(content);
			} else {
				onSelected?.();
			}
		},
		[content, openBeside, onSelected],
	);
	const getContextMenuItems = useCallback((): ComboboxValue[] => {
		if (composition === null) {
			return content ? [openItem(content)] : [];
		}

		return [
			...(content ? [openItem(content)] : []),
			...getCompositionContextMenuItems({
				closeMenu: noop,
				composition,
				connectionStatus,
				includeCompositionManagementItems: true,
				openInApps,
				resolvedLocation,
				setSelectedModal,
				readOnlyStudio: window.remotion_isReadOnlyStudio,
			}),
		];
	}, [
		composition,
		connectionStatus,
		openInApps,
		resolvedLocation,
		setSelectedModal,
		content,
		openItem,
	]);

	useEffect(() => {
		if (!selected || onSelected === null) {
			return;
		}

		const binding = keybindings.registerKeybinding({
			key: 'Enter',
			callback: onActivate,
			commandCtrlKey: false,
			event: 'keydown',
			preventDefault: true,
			// Input will be focused while selection
			triggerIfInputFieldFocused: true,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			binding.unregister();
		};
	}, [keybindings, onSelected, selected, onActivate]);

	useScrollIntoViewOnSelected(ref, selected);

	const style = useMemo(() => {
		return {
			...container,
			paddingLeft:
				result.type === 'folder' || result.type === 'composition'
					? 16 + result.level * 8
					: container.paddingLeft,
			...hoverableStyle({
				idleBackground:
					result.type !== 'folder' && selected ? WHITE_ALPHA_06 : TRANSPARENT,
				hoverBackground:
					result.type === 'folder' ? TRANSPARENT : WHITE_ALPHA_06,
				idleColor:
					selected &&
					result.type !== 'folder' &&
					result.type !== 'search-result'
						? WHITE
						: LIGHT_TEXT,
				hoverColor:
					result.type === 'folder' || result.type === 'search-result'
						? LIGHT_TEXT
						: WHITE,
			}),
		};
	}, [result, selected]);

	const labelStyle = useMemo(() => {
		return {
			...(result.type === 'search-result' ? searchLabel : label),
			fontSize: QUICK_SWITCHER_RESULT_LABEL_FONT_SIZE,
		};
	}, [result.type]);

	const shortcutsDisabled = areKeyboardShortcutsDisabled();
	const row = (
		<div
			key={result.id}
			ref={ref}
			data-annotation-composition-id={composition?.id}
			style={style}
			className={HOVERABLE_CLASS_NAME}
			onClick={onSelected ? onActivate : undefined}
		>
			{result.type === 'composition' ? (
				result.compositionType === 'still' ? (
					<StillIcon color={CURRENT_COLOR} style={iconStyle} />
				) : (
					<FilmIcon color={CURRENT_COLOR} style={iconStyle} />
				)
			) : result.type === 'folder' ? (
				<ExpandedFolderIcon color={CURRENT_COLOR} style={iconStyle} />
			) : result.type === 'asset' ? (
				<AssetFileIcon
					fileType={result.fileType}
					color={CURRENT_COLOR}
					style={iconStyle}
				/>
			) : result.type === 'select-file' ? (
				<UploadIcon color={CURRENT_COLOR} style={selectFileIconStyle} />
			) : null}
			<Spacing x={1} />
			<div style={labelContainer}>
				{result.type === 'search-result' ? (
					<>
						<div
							// eslint-disable-next-line react/no-danger
							dangerouslySetInnerHTML={{
								__html: result.titleLine,
							}}
							style={labelStyle}
						/>
						<div
							// eslint-disable-next-line react/no-danger
							dangerouslySetInnerHTML={{
								__html: result.subtitleLine,
							}}
							style={labelStyle}
						/>
					</>
				) : (
					<div style={labelStyle}>{result.title}</div>
				)}
			</div>
			{content && selected ? (
				<ActionTooltip
					label={`Open in ${destination} panel`}
					shortcut={shortcutsDisabled ? null : isMac ? '⌥Enter' : 'Alt+Enter'}
					delay={500}
					dismissOnClick
				>
					<InlineAction
						variant={null}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						aria-label={`Open in ${destination} panel`}
						aria-keyshortcuts={shortcutsDisabled ? undefined : 'Alt+Enter'}
						onClick={(event) => {
							event.stopPropagation();
							openBeside(content);
						}}
						renderAction={(color) => (
							<SplitPanelIcon
								color={color}
								side={destination === 'left' ? 'left' : 'right'}
							/>
						)}
					/>
				</ActionTooltip>
			) : null}
		</div>
	);

	if (composition === null && !content) {
		return row;
	}

	return <ContextMenu getItems={getContextMenuItems}>{row}</ContextMenu>;
};
