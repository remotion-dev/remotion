import Link from '@docusaurus/Link';
import {isActiveSidebarItem} from '@docusaurus/plugin-content-docs/client';
import {Collapsible, useCollapsible} from '@docusaurus/theme-common';
import {isSamePath} from '@docusaurus/theme-common/internal';
import {StudioInternals} from '@remotion/studio';
import DocSidebarItem from '@theme-original/DocSidebarItem';
import type {Props} from '@theme/DocSidebarItem';
import DocSidebarItems from '@theme/DocSidebarItems';
import clsx from 'clsx';
import React, {
	createContext,
	useContext,
	useEffect,
	useState,
	type ReactNode,
	type SVGProps,
} from 'react';

const ActiveCatalogCategoryContext = createContext<string | null>(null);

const lineIconProps = {
	xmlns: 'http://www.w3.org/2000/svg',
	viewBox: '0 0 24 24',
	fill: 'none',
	stroke: 'currentColor',
	strokeWidth: 1.5,
	strokeLinecap: 'round',
	strokeLinejoin: 'round',
} as const;

const catalogRootIcons: Record<
	string,
	React.FC<SVGProps<SVGSVGElement> & {readonly color: string}> | undefined
> = {
	elements: StudioInternals.BrowseElementsIcon,
	effects: StudioInternals.EffectsIcon,
	transitions: (props) => (
		<svg {...lineIconProps} {...props}>
			<path d="M3.5 5.5 20.5 18.5v-13l-17 13Z" />
		</svg>
	),
	templates: (props) => (
		<svg {...lineIconProps} {...props}>
			<rect x="3.5" y="5" width="17" height="14" rx="2" />
			<path d="M3.5 9.5h17M9.5 9.5V19" />
		</svg>
	),
	sfx: (props) => (
		<svg {...lineIconProps} {...props}>
			<path d="M4 10.5v3M8 7.5v9M12 4.5v15M16 7.5v9M20 10.5v3" />
		</svg>
	),
	luts: (props) => (
		<svg {...lineIconProps} {...props}>
			<circle cx="9" cy="9.5" r="5" />
			<circle cx="15" cy="9.5" r="5" />
			<circle cx="12" cy="14.5" r="5" />
		</svg>
	),
};

const CatalogSidebarRoot: React.FC<
	Props & {
		readonly item: Exclude<Props['item'], {type: 'html'}>;
		readonly catalogPath: string;
		readonly Icon: NonNullable<(typeof catalogRootIcons)[string]>;
	}
> = ({item, catalogPath, Icon, activePath, onItemClick, level, tabIndex}) => {
	const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
	const isCatalog = isSamePath(catalogPath, activePath);
	const isActive = isActiveSidebarItem(item, activePath);
	const {collapsed, toggleCollapsed} = useCollapsible({
		initialState: !isActive,
	});

	useEffect(() => {
		if (!isCatalog || item.type !== 'category') {
			return;
		}

		const catalogContent = document.querySelector('.theme-doc-markdown');
		if (!catalogContent) {
			return;
		}

		let animationFrame: number | null = null;

		const updateActiveCategory = () => {
			animationFrame = null;
			const scrollOffset =
				Number.parseFloat(
					getComputedStyle(document.documentElement).scrollPaddingTop,
				) || 0;
			// Highlight approaching sections before their titles reach the sticky navbar.
			const activationOffset =
				scrollOffset + Math.min(120, window.innerHeight * 0.2);
			let activeId: string | null = null;
			for (const heading of catalogContent.querySelectorAll<HTMLElement>(
				'h2[data-catalog-category]',
			)) {
				if (heading.getBoundingClientRect().top <= activationOffset + 1) {
					activeId = heading.id;
				}
			}

			setActiveHeadingId(activeId);
		};

		const scheduleUpdate = () => {
			if (animationFrame === null) {
				animationFrame = requestAnimationFrame(updateActiveCategory);
			}
		};

		// Search replaces category sections without necessarily causing a scroll event.
		const observer = new MutationObserver(scheduleUpdate);
		observer.observe(catalogContent, {childList: true, subtree: true});

		updateActiveCategory();
		window.addEventListener('scroll', scheduleUpdate, {passive: true});
		window.addEventListener('resize', scheduleUpdate);
		return () => {
			observer.disconnect();
			window.removeEventListener('scroll', scheduleUpdate);
			window.removeEventListener('resize', scheduleUpdate);
			if (animationFrame !== null) {
				cancelAnimationFrame(animationFrame);
			}
		};
	}, [isCatalog, item.type]);

	return (
		<li
			className={clsx('menu__list-item', item.className, {
				'menu__list-item--collapsed': item.type === 'category' && collapsed,
			})}
		>
			<div
				className={clsx('menu__list-item-collapsible', {
					'menu__list-item-collapsible--active': isActive,
				})}
			>
				<Link
					to={catalogPath}
					className={clsx('menu__link', {'menu__link--active': isActive})}
					aria-current={isCatalog ? 'page' : undefined}
					tabIndex={tabIndex}
					onClick={() => onItemClick?.(item)}
				>
					<Icon
						aria-hidden="true"
						focusable="false"
						color="currentColor"
						width={22}
						height={22}
					/>
					{item.label}
				</Link>
				{item.type === 'category' ? (
					<button
						type="button"
						className="clean-btn menu__caret"
						aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${item.label}`}
						aria-expanded={!collapsed}
						tabIndex={tabIndex}
						onClick={toggleCollapsed}
					/>
				) : null}
			</div>
			{item.type === 'category' ? (
				<ActiveCatalogCategoryContext.Provider value={activeHeadingId}>
					<Collapsible
						lazy
						as="ul"
						className="menu__list"
						collapsed={collapsed}
					>
						<DocSidebarItems
							items={item.items}
							level={level + 1}
							activePath={activePath}
							onItemClick={onItemClick}
							tabIndex={collapsed ? -1 : tabIndex}
						/>
					</Collapsible>
				</ActiveCatalogCategoryContext.Provider>
			) : null}
		</li>
	);
};

export default function DocSidebarItemWrapper(props: Props): ReactNode {
	const {item, activePath, onItemClick} = props;
	const activeHeadingId = useContext(ActiveCatalogCategoryContext);
	const catalogHref = item.customProps?.catalogHref;

	const catalogRoot = item.customProps?.catalogRoot;
	const RootIcon =
		typeof catalogRoot === 'string' ? catalogRootIcons[catalogRoot] : undefined;

	if (item.type !== 'html' && item.href && RootIcon) {
		return (
			<CatalogSidebarRoot
				{...props}
				item={item}
				catalogPath={item.href}
				Icon={RootIcon}
			/>
		);
	}

	if (item.type !== 'category' || typeof catalogHref !== 'string') {
		return <DocSidebarItem {...props} />;
	}

	const [catalogPath, headingId] = catalogHref.split('#');
	const isCatalog = isSamePath(catalogPath, activePath);
	const isActive = isCatalog
		? activeHeadingId === headingId
		: isActiveSidebarItem(item, activePath);

	return (
		<li className={clsx('menu__list-item', item.className)}>
			<Link
				to={catalogHref}
				className={clsx('menu__link', {
					'menu__link--active': isActive,
				})}
				aria-current={isCatalog && isActive ? 'location' : undefined}
				tabIndex={props.tabIndex}
				onClick={() => onItemClick?.({...item, href: catalogHref})}
			>
				{item.label}
			</Link>
		</li>
	);
}
