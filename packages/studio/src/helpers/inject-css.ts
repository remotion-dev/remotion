import {Internals} from 'remotion';
import {INSPECTOR_CONTROL_PADDING} from '../components/InspectorPanelLayout';
import {DEFAULT_PROPS_PATH_ACTIVE_CLASSNAME} from '../components/RenderModal/SchemaEditor/scroll-to-default-props-path';
import {
	BLUE,
	BLUE_HOVERED,
	FOCUS_BOX_SHADOW,
	DIVIDER_BORDER,
	DIVIDER_COLOR,
	TEXT_SELECTION_BACKGROUND,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_06,
	WHITE_ALPHA_15,
	WHITE_ALPHA_25,
	WHITE_ALPHA_50,
} from './colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME, makeHoverableCSS} from './hoverable';
import {prismVscDarkPlus} from './prism-vsc-dark-plus';

const inspectorSectionTransitionDuration = 120;
const inspectorSectionTransition = `${inspectorSectionTransitionDuration}ms cubic-bezier(0.16, 1, 0.3, 1)`;
const easingGraphBackground = 'rgba(21, 21, 25, 0.32)';

const makeDefaultGlobalCSS = () => {
	const dragAreaFactor = 6;
	const fromMiddle = 50 / dragAreaFactor;
	const scrollbarPanels =
		':is(#remotion-explorer-panel, .__remotion-settings-navigation, .__remotion-canvas-tabs, .__remotion-timeline-viewport, .__remotion-inspector-viewport)';
	const panelScrollbars = `:is(
    ${scrollbarPanels},
    ${scrollbarPanels} :is(.__remotion-vertical-scrollbar, .__remotion-horizontal-scrollbar)
  )`;

	return `
  html {
    overscroll-behavior: none;
  }

  body {
    overscroll-behavior: none;
    /* Override Chakra UI position: relative on body */
    position: static !important;
  }

  dialog.__remotion-modal-dialog[open] {
    display: flex;
  }

  dialog.__remotion-modal-dialog::backdrop {
    background: transparent;
  }

  html.__remotion-slide-forward,
  html.__remotion-slide-backward {
    view-transition-name: none;
    --remotion-slide-distance: 15%;
  }

  html.__remotion-slide-backward {
    --remotion-slide-distance: -15%;
  }

  html.__remotion-slide-forward::view-transition,
  html.__remotion-slide-backward::view-transition {
    pointer-events: none;
  }

  @keyframes remotion-slide-out {
    from { opacity: 1; transform: translateX(0); }
    to { opacity: 0; transform: translateX(calc(-1 * var(--remotion-slide-distance))); }
  }

  @keyframes remotion-slide-in {
    from { opacity: 0; transform: translateX(var(--remotion-slide-distance)); }
    to { opacity: 1; transform: translateX(0); }
  }

  @media (prefers-reduced-motion: no-preference) {
    .__remotion-sidebar-overlay {
      --remotion-slide-distance: -10%;
      animation: remotion-slide-in 160ms cubic-bezier(0.2, 0, 0, 1);
      transition: opacity 120ms ease-out;
    }
  }

  .__remotion-inspector-viewport {
    --remotion-expanded-section-padding-right: ${INSPECTOR_CONTROL_PADDING}px;
  }

  .__remotion-inspector-section-title {
    --remotion-disclosure-transition: transform ${inspectorSectionTransition};
  }

  .__remotion-inspector-viewport .__remotion-easing-graph {
    anchor-name: --remotion-easing-graph;
    background-color: ${easingGraphBackground};
  }

  .__remotion-inspector-viewport .__remotion-active-caption {
    anchor-name: --remotion-active-caption;
    background-color: ${WHITE_ALPHA_06};
  }

  @supports (height: anchor-size(height)) {
    .__remotion-inspector-viewport:has(.__remotion-easing-graph, .__remotion-active-caption) {
      position: relative;
      isolation: isolate;
      overflow: clip;

      > .__remotion-vertical-scrollbar {
        /* Leave the native scrollbar gutter open to the background below. */
        background-attachment: local;
      }

      &::after {
        content: '';
        position: absolute;
        position-visibility: anchors-visible;
        top: anchor(top);
        left: anchor(right);
        right: 0;
        height: anchor-size(height);
        pointer-events: none;
        z-index: -1;
      }

      &:has(.__remotion-easing-graph)::after {
        position-anchor: --remotion-easing-graph;
        background-color: ${easingGraphBackground};
      }

      &:has(.__remotion-active-caption)::after {
        position-anchor: --remotion-active-caption;
        background-color: ${WHITE_ALPHA_06};
        box-sizing: border-box;
        border-bottom: ${DIVIDER_BORDER};
      }
    }
  }

  .__remotion-inspector-section-content {
    transition: grid-template-rows ${inspectorSectionTransition}, opacity ${inspectorSectionTransition}, visibility 0s ${inspectorSectionTransitionDuration}ms;
  }

  .__remotion-inspector-section-clip {
    mask-repeat: no-repeat;
    -webkit-mask-repeat: no-repeat;
    mask-size: 100% 100%;
    -webkit-mask-size: 100% 100%;
    transition: mask-size ${inspectorSectionTransition};
  }

  .__remotion-inspector-section-content[data-animating="true"] > .__remotion-inspector-section-clip {
    mask-image: linear-gradient(to bottom, black calc(100% - 40px), transparent);
    -webkit-mask-image: linear-gradient(to bottom, black calc(100% - 40px), transparent);
  }

  .__remotion-inspector-section-content[data-expanded="true"] > .__remotion-inspector-section-clip {
    mask-size: 100% calc(100% + 40px);
    -webkit-mask-size: 100% calc(100% + 40px);
  }

  .__remotion-inspector-section-content[data-expanded="true"] {
    transition-delay: 0s;
  }

  @media (prefers-reduced-motion: reduce) {
    .__remotion-inspector-section-title {
      --remotion-disclosure-transition: none;
    }

    .__remotion-inspector-section-content,
    .__remotion-inspector-section-clip {
      transition: none;
    }
  }

  .remotion-splitter,
  html[data-remotion-high-contrast] .remotion-splitter {
    user-select: none;
    -webkit-user-select: none;
    background-image: linear-gradient(
      var(--remotion-splitter-direction),
      ${TRANSPARENT} ${50 - fromMiddle}%,
      ${DIVIDER_COLOR} ${50 - fromMiddle}%,
      ${DIVIDER_COLOR} ${50 + fromMiddle}%,
      ${TRANSPARENT} ${50 + fromMiddle}%
    );
  }

  .remotion-preview-toolbar-splitter {
    opacity: 0;
  }

  .remotion-splitter-horizontal {
    --remotion-splitter-direction: to bottom;
    cursor: row-resize;
    transform: scaleY(${dragAreaFactor});
  }

  .remotion-splitter-vertical {
    --remotion-splitter-direction: to right;
    cursor: col-resize;
    transform: scaleX(${dragAreaFactor});
  }

  input::-webkit-outer-spin-button,
  input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  input:focus,
  textarea:focus,
  button:focus:not(.__remotion_input_dragger):not(.__remotion_color_swatch):not(.__remotion-inspector-section-title):not(.${FOCUS_VISIBLE_ONLY_CLASS_NAME}):not(.__remotion-timeline-expand-arrow-button),
  a:focus {
	    outline: none;
	    box-shadow: ${FOCUS_BOX_SHADOW};
	  }

  .__remotion-composition-selector-item:focus,
  .__remotion-inspector-quick-action:focus,
  .__remotion-inspector-section-title:focus,
  .${FOCUS_VISIBLE_ONLY_CLASS_NAME}:focus,
  .__remotion-timeline-expand-arrow-button:focus {
    outline: none;
    box-shadow: none;
  }

  .__remotion-composition-selector-item:focus-visible,
  .__remotion-inspector-quick-action:focus-visible,
  .__remotion-inspector-section-title:focus-visible,
  .${FOCUS_VISIBLE_ONLY_CLASS_NAME}:focus-visible,
  .__remotion-timeline-expand-arrow-button:focus-visible {
    box-shadow: ${FOCUS_BOX_SHADOW};
  }

  .__remotion_color_swatch:focus {
    outline: none;
  }

  .__remotion-selected-marker button[aria-pressed="true"]:focus-visible {
    box-shadow: none;
  }

  .__remotion-marker-comment textarea::placeholder {
    color: ${WHITE_ALPHA_50};
  }

  .__remotion-settings-search:focus-visible {
    --remotion-settings-search-background: ${WHITE_ALPHA_25};
  }

  .__remotion-settings-search::placeholder {
    user-select: none;
    -webkit-user-select: none;
  }

  .__remotion-license-settings :not(.__remotion-settings-navigation, .__remotion-settings-navigation *) {
    font-size: 12px !important;
  }

  @media (prefers-reduced-motion: no-preference) {
    @keyframes remotion-license-pulse {
      50% { opacity: 0.5; }
    }

    .__remotion-license-skeleton {
      animation: remotion-license-pulse 1.6s ease-in-out infinite;
    }
  }

	  .__remotion_input_dragger:focus-visible {
	    outline: none;
	    box-shadow: ${FOCUS_BOX_SHADOW};
	  }

	  .__remotion_thumb,
	  .__remotion_thumb::-webkit-slider-thumb {
	    -webkit-appearance: none;
	    -webkit-tap-highlight-color: ${TRANSPARENT};
	  }

	  .__remotion_thumb {
	    appearance: none;
	    background: ${TRANSPARENT};
	    border: 0;
	    height: 100%;
	    left: 0;
	    margin: 0;
	    outline: none;
	    padding: 0;
	    pointer-events: none;
	    position: absolute;
	    top: 0;
	    width: 100%;
	    z-index: 2;
	  }

	  .__remotion_thumb::-moz-range-track {
	    background: ${TRANSPARENT};
	    border: 0;
	    height: 6px;
	  }

	  .__remotion_thumb::-webkit-slider-runnable-track {
	    background: ${TRANSPARENT};
	    border: 0;
	    height: 6px;
	  }

	  /* For Firefox browsers */
	  .__remotion_thumb::-moz-range-thumb {
	    appearance: none;
	    border: 0;
	    border-radius: 50%;
	    cursor: pointer;
	    height: 14px;
	    width: 14px;
	    pointer-events: all;
	    background-color: ${WHITE};
	    position: relative;
	  }

	  /* For Chrome browsers */
	  .__remotion_thumb::-webkit-slider-thumb {
	    border: 0;
	    border-radius: 50%;
	    cursor: pointer;
	    height: 14px;
	    margin-top: -4px;
	    width: 14px;
	    pointer-events: all;
	    background-color: ${WHITE};
	    position: relative;
	  }

	.__remotion_input_dragger:hover > span:first-child {
    color: ${BLUE_HOVERED} !important;
  }

  .css-reset::selection,
  .css-reset *::selection,
  pre[class*="language-"]::selection,
  code[class*="language-"]::selection,
  pre[class*="language-"] *::selection,
  code[class*="language-"] *::selection {
    background-color: ${TEXT_SELECTION_BACKGROUND};
    color: ${WHITE};
    text-shadow: none;
  }

  .${DEFAULT_PROPS_PATH_ACTIVE_CLASSNAME} span {
    color: ${BLUE} !important;
    transition: color 0.2s ease-in-out;
  }

  .__remotion-build-line {
    position: absolute;
    inset: 0 0 auto;
    height: 2px;
    overflow: hidden;
    pointer-events: none;
    opacity: 0;
    transition: opacity 120ms ease-out;
  }

  .__remotion-build-line[aria-hidden="false"] {
    opacity: 1;
  }

  .__remotion-build-line::before {
    content: "";
    display: block;
    height: 100%;
    background: linear-gradient(90deg, ${TRANSPARENT}, ${BLUE} 45%, ${BLUE_HOVERED} 85%, ${TRANSPARENT});
  }

  @media (prefers-reduced-motion: no-preference) {
    @keyframes remotion-build-sweep {
      from { transform: translateX(-50%); }
      to { transform: translateX(0); }
    }

    .__remotion-build-line::before {
      width: 200%;
      background: linear-gradient(90deg, ${TRANSPARENT}, ${BLUE} 18%, ${BLUE_HOVERED} 34%, ${TRANSPARENT} 40%) 0 0 / 50% 100%;
      animation: remotion-build-sweep 1.3s linear infinite paused;
    }

    .__remotion-build-line[aria-hidden="false"]::before {
      animation-play-state: running;
    }
  }

  ${scrollbarPanels} {
    --remotion-scrollbar-thumb: ${WHITE_ALPHA_15};
    --remotion-scrollbar-thumb-hover: ${WHITE_ALPHA_25};
    --remotion-scrollbar-thumb-highlight: ${WHITE_ALPHA_50};
  }

  ${scrollbarPanels}:hover {
    --remotion-scrollbar-thumb: var(--remotion-scrollbar-thumb-hover);
  }

  ${scrollbarPanels}.__remotion-canvas-tabs:not(:hover) {
    --remotion-scrollbar-thumb: ${TRANSPARENT};
  }

  #remotion-explorer-panel .__remotion-vertical-scrollbar {
    /* Keep the scrollbar above the sidebar resize handle. */
    z-index: 2;
  }

  ${panelScrollbars}.__remotion-vertical-scrollbar {
    scrollbar-gutter: auto;
  }

  ${panelScrollbars}::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }

  ${panelScrollbars}::-webkit-scrollbar-track {
    background-color: ${TRANSPARENT};
  }

  ${panelScrollbars}::-webkit-scrollbar-thumb {
    border-radius: 3px;
  }

  .__remotion-canvas-tab[data-selected="false"] + .__remotion-canvas-tab[data-selected="false"]::before {
    content: "";
    position: absolute;
    left: -1px;
    inset-block: 20%;
    width: 1px;
    background-color: ${WHITE_ALPHA_15};
    pointer-events: none;
  }
  ${makeHoverableCSS()}
  `.trim();
};

let injected = false;

export const injectCSS = () => {
	if (injected) {
		return;
	}

	Internals.CSSUtils.injectCSS(prismVscDarkPlus);
	Internals.CSSUtils.injectCSS(makeDefaultGlobalCSS());
	injected = true;
};
