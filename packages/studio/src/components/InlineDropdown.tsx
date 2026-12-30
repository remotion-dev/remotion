import {PlayerInternals} from '@remotion/player';
import {useCallback, useMemo, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {WHITE} from '../helpers/colors';
import {useMobileLayout} from '../helpers/mobile-layout';
import {noop} from '../helpers/noop';
import {HigherZIndex, useZIndex} from '../state/z-index';
import {InlineAction, type InlineActionProps} from './InlineAction';
import {
	getNextMenuTreeId,
	useDismissMenuOnOutsidePointerDown,
	MenuTreeContext,
} from './Menu/menu-tree-context';
import {
	MAX_MENU_WIDTH,
	MAX_MOBILE_MENU_WIDTH,
	fullScreenOverlay,
	menuContainerTowardsBottom,
	menuContainerTowardsTop,
	outerPortal,
} from './Menu/styles';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {MenuContent} from './NewComposition/MenuContent';

// Some duplicate state with ContextMenu.tsx

type DropdownPlacement = 'cursor' | 'top-left' | 'top-right' | 'bottom-right';

type OpenState =
	| {
			type: 'not-open';
	  }
	| {
			type: 'open';
			left: number;
			top: number;
			values: ComboboxValue[] | null;
	  };

const container: React.CSSProperties = {
	display: 'flex',
	height: 24,
};

const InlineDropdownMenu = ({
	triggerRef,
	placement,
	opened,
	values,
	menuTreeId,
	onHide,
}: {
	readonly triggerRef: React.RefObject<HTMLDivElement | null>;
	readonly placement: DropdownPlacement;
	readonly opened: Extract<OpenState, {type: 'open'}>;
	readonly values: ComboboxValue[];
	readonly menuTreeId: number;
	readonly onHide: () => void;
}) => {
	const {getPortal} = useZIndex();
	const size = PlayerInternals.useElementSize(triggerRef, {
		triggerOnWindowResize: true,
		shouldApplyCssTransforms: true,
	});

	const isMobileLayout = useMobileLayout();

	const spaceToBottom = useMemo(() => {
		if (size) {
			return size.windowSize.height - opened.top;
		}

		return 0;
	}, [opened, size]);

	const spaceToTop = useMemo(() => {
		if (size) {
			return opened.top;
		}

		return 0;
	}, [opened, size]);

	const portalStyle = useMemo(() => {
		if (!size) {
			return;
		}

		if (placement === 'bottom-right') {
			const rightEdge = Math.max(MAX_MOBILE_MENU_WIDTH, size.left + size.width);
			return {
				...menuContainerTowardsBottom,
				top: size.top + size.height + 4,
				right: Math.max(0, size.windowSize.width - rightEdge),
			};
		}

		if (placement !== 'cursor') {
			return {
				...menuContainerTowardsTop,
				bottom: size.windowSize.height - size.top + 4,
				...(placement === 'top-left'
					? {left: size.left}
					: {right: size.windowSize.width - size.left - size.width}),
			};
		}

		const spaceToRight = size.windowSize.width - size.left;
		const spaceToLeft = size.left + size.width;

		const minSpaceRequired = isMobileLayout
			? MAX_MOBILE_MENU_WIDTH
			: MAX_MENU_WIDTH;

		const verticalLayout = spaceToTop > spaceToBottom ? 'bottom' : 'top';
		const canOpenOnLeft = spaceToLeft >= minSpaceRequired;
		const canOpenOnRight = spaceToRight >= minSpaceRequired;
		const horizontalLayout = canOpenOnRight ? 'left' : 'right';

		return {
			...menuContainerTowardsTop,
			...(verticalLayout === 'top'
				? {
						top: opened.top,
					}
				: {
						bottom: size.windowSize.height - opened.top,
					}),
			...(horizontalLayout === 'left'
				? {
						left: opened.left,
					}
				: {
						right: canOpenOnLeft ? size.windowSize.width - opened.left : 0,
					}),
		};
	}, [opened, placement, size, isMobileLayout, spaceToTop, spaceToBottom]);

	if (!portalStyle) {
		return null;
	}

	return ReactDOM.createPortal(
		<div style={fullScreenOverlay}>
			<div style={outerPortal} className="css-reset">
				<HigherZIndex onOutsideClick={onHide} onEscape={onHide}>
					<div
						data-remotion-menu-tree-id={menuTreeId}
						style={portalStyle}
						onPointerDown={(event) => event.stopPropagation()}
					>
						<MenuTreeContext.Provider value={menuTreeId}>
							<MenuContent
								menuTrigger={
									triggerRef.current?.querySelector('button') ?? null
								}
								onPreviousMenu={noop}
								values={values}
								onHide={onHide}
								leaveLeftSpace
								preselectIndex={false}
								topItemCanBeUnselected={false}
								fixedHeight={null}
							/>
						</MenuTreeContext.Provider>
					</div>
				</HigherZIndex>
			</div>
		</div>,
		getPortal(),
	);
};

export const InlineDropdown = ({
	placement,
	values,
	getItems,
	onOpenChange,
	unhoveredColor,
	...props
}: Omit<InlineActionProps, 'onClick'> & {
	readonly placement: DropdownPlacement;
	readonly values?: ComboboxValue[];
	readonly getItems?: () => ComboboxValue[] | Promise<ComboboxValue[]>;
	readonly onOpenChange?: (open: boolean) => void;
}) => {
	const ref = useRef<HTMLDivElement>(null);
	const [menuTreeId] = useState(getNextMenuTreeId);
	const [opened, setOpened] = useState<OpenState>({type: 'not-open'});

	const onClick: React.MouseEventHandler<HTMLButtonElement> = useCallback(
		async (e) => {
			e.preventDefault();
			e.stopPropagation();
			const keyboardBounds =
				e.detail === 0 ? e.currentTarget.getBoundingClientRect() : null;
			const items = getItems?.() ?? values ?? [];
			const invocationValues = items instanceof Promise ? await items : items;
			if (invocationValues.length === 0) {
				return;
			}

			setOpened({
				type: 'open',
				left: keyboardBounds
					? keyboardBounds.left + keyboardBounds.width / 2
					: e.clientX,
				top: keyboardBounds
					? keyboardBounds.top + keyboardBounds.height / 2
					: e.clientY,
				values: invocationValues,
			});
			onOpenChange?.(true);
		},
		[getItems, onOpenChange, values],
	);

	const onHide = useCallback(() => {
		setOpened({type: 'not-open'});
		onOpenChange?.(false);
	}, [onOpenChange]);

	useDismissMenuOnOutsidePointerDown({
		enabled: opened.type === 'open',
		menuTreeId,
		onHide,
	});

	return (
		<>
			<div ref={ref} style={container}>
				<InlineAction
					onClick={onClick}
					unhoveredColor={opened.type === 'open' ? WHITE : unhoveredColor}
					{...props}
					aria-expanded={opened.type === 'open'}
				/>
			</div>
			{opened.type === 'open' ? (
				<InlineDropdownMenu
					triggerRef={ref}
					placement={placement}
					opened={opened}
					values={opened.values ?? values ?? []}
					menuTreeId={menuTreeId}
					onHide={onHide}
				/>
			) : null}
		</>
	);
};
