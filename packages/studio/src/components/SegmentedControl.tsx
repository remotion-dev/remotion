import React, {useCallback, useMemo} from 'react';
import {
	BLACK_ALPHA_40,
	BLACK_ALPHA_60,
	INPUT_BACKGROUND,
	LIGHT_TEXT,
	SELECTED_BACKGROUND,
	TRANSPARENT,
	WHITE,
} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';
import {useZIndex} from '../state/z-index';
import {WORKSPACE_CORNER_RADIUS} from './layout';

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	overflow: 'hidden',
	border: '1px solid ' + BLACK_ALPHA_60,
	flexWrap: 'wrap',
	maxWidth: 350,
	justifyContent: 'flex-end',
};

const item: React.CSSProperties = {
	display: 'flex',
	fontSize: 15,
	padding: '4px 12px',
	appearance: 'none',
	cursor: 'default',
	border: 'none',
	flex: 1,
	justifyContent: 'center',
	whiteSpace: 'nowrap',
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

const compactItem: React.CSSProperties = {
	...item,
	fontSize: 11,
	fontWeight: 400,
	padding: '2px 7px',
};

const mediumItem: React.CSSProperties = {
	...item,
	fontSize: 13,
	fontWeight: 400,
	padding: '3px 10px',
};

const sidebarContainer: React.CSSProperties = {
	display: 'flex',
	backgroundColor: BLACK_ALPHA_40,
	borderRadius: WORKSPACE_CORNER_RADIUS,
};

const sidebarItem: React.CSSProperties = {
	...mediumItem,
	containerType: 'inline-size',
	minWidth: 0,
	padding: '2px 0',
	borderRadius: WORKSPACE_CORNER_RADIUS,
};

export type SegmentedControlItem = Pick<
	React.ButtonHTMLAttributes<HTMLButtonElement>,
	'onDragEnter' | 'onDragLeave' | 'onDrop' | 'aria-description' | 'aria-label'
> & {
	label: React.ReactNode;
	onClick: (() => void) | null;
	key: string;
	selected: boolean;
};

type SegmentedControlSize = 'default' | 'medium' | 'compact';

export const SidebarSegmentedControl: React.FC<{
	readonly items: SegmentedControlItem[];
}> = ({items}) => (
	<SegmentedControlBase
		items={items}
		style={sidebarContainer}
		itemStyle={sidebarItem}
		selectedBackground={SELECTED_BACKGROUND}
	/>
);

export const SegmentedControl: React.FC<{
	readonly items: SegmentedControlItem[];
	readonly needsWrapping: boolean;
	readonly size?: SegmentedControlSize;
}> = ({items, needsWrapping, size = 'default'}) => {
	const controlStyle: React.CSSProperties = useMemo(() => {
		if (needsWrapping) {
			return {
				...container,
				flexWrap: 'wrap',
				maxWidth: '248px',
				justifyContent: 'flex-end',
				marginBottom: '8px',
			};
		}

		return {
			...container,
		};
	}, [needsWrapping]);

	return (
		<SegmentedControlBase
			items={items}
			style={controlStyle}
			selectedBackground={INPUT_BACKGROUND}
			itemStyle={
				size === 'compact' ? compactItem : size === 'medium' ? mediumItem : item
			}
		/>
	);
};

const SegmentedControlBase: React.FC<{
	readonly items: SegmentedControlItem[];
	readonly style: React.CSSProperties;
	readonly itemStyle: React.CSSProperties;
	readonly selectedBackground: string;
}> = ({items, style, itemStyle, selectedBackground}) => {
	const onKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (
				!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
			) {
				return;
			}

			const buttons = Array.from(
				event.currentTarget.querySelectorAll<HTMLButtonElement>(
					'button:not(:disabled)',
				),
			);
			const index = buttons.indexOf(event.target as HTMLButtonElement);
			if (index === -1) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			const direction =
				event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
			const next =
				buttons[(index + direction + buttons.length) % buttons.length];
			next.click();
			requestAnimationFrame(() => next.focus());
		},
		[],
	);

	return (
		<div style={style} onKeyDown={onKeyDown}>
			{items.map((segment) => (
				<Item
					key={segment.key}
					segment={segment}
					style={itemStyle}
					background={segment.selected ? selectedBackground : TRANSPARENT}
				/>
			))}
		</div>
	);
};

const Item: React.FC<{
	readonly segment: SegmentedControlItem;
	readonly style: React.CSSProperties;
	readonly background: string;
}> = ({segment, style, background}) => {
	const {selected, onClick} = segment;
	const {tabIndex} = useZIndex();

	const itemStyle: React.CSSProperties = useMemo(() => {
		return {
			...style,
			opacity: onClick === null ? 0.5 : 1,
			...hoverableStyle({
				idleBackground: background,
				hoverBackground: background,
				idleColor: selected ? WHITE : LIGHT_TEXT,
				hoverColor: onClick === null ? LIGHT_TEXT : WHITE,
			}),
		};
	}, [background, onClick, selected, style]);

	return (
		<button
			type="button"
			aria-pressed={selected}
			aria-label={segment['aria-label']}
			aria-description={segment['aria-description']}
			disabled={onClick === null}
			className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
			style={itemStyle}
			tabIndex={tabIndex}
			onClick={onClick ?? undefined}
			onDragEnter={segment.onDragEnter}
			onDragLeave={segment.onDragLeave}
			onDrop={segment.onDrop}
		>
			{segment.label}
		</button>
	);
};
