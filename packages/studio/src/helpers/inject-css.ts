import {Internals} from 'remotion';
import {DEFAULT_PROPS_PATH_ACTIVE_CLASSNAME} from '../components/RenderModal/SchemaEditor/scroll-to-default-props-path';
import {
	BACKGROUND,
	BLACK,
	BLUE,
	BLUE_HOVERED,
	FOCUS_BOX_SHADOW,
	LIGHT_TEXT,
	SPLITTER_COLOR,
	TEXT_SELECTION_BACKGROUND,
	TIMELINE_BACKGROUND_COLOR,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_15,
	WHITE_ALPHA_25,
	WHITE_ALPHA_35,
	WHITE_ALPHA_50,
} from './colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME, makeHoverableCSS} from './hoverable';
import {prismVscDarkPlus} from './prism-vsc-dark-plus';
import {getStudioExperimentalNewLayout} from './studio-runtime-config';

const inspectorSectionTransitionDuration = 120;
const inspectorSectionTransition = `${inspectorSectionTransitionDuration}ms cubic-bezier(0.16, 1, 0.3, 1)`;
const easingGraphBackground = 'rgba(21, 21, 25, 0.32)';

const makeDefaultGlobalCSS = () => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const dragAreaFactor = experimentalLayout ? 8 : 6;
	const fromMiddle = 50 / dragAreaFactor;
	const darkScrollbarSurfaces =
		':where(#remotion-explorer-panel, .__remotion-settings-navigation, .__remotion-canvas-tabs, .__remotion-timeline-viewport)';

	return `
	  html {
	    overscroll-behavior: none;
	    ${experimentalLayout ? `--remotion-studio-divider-color: ${TIMELINE_BACKGROUND_COLOR};` : ''}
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

  .__remotion-inspector-section-title {
    --remotion-disclosure-transition: transform ${inspectorSectionTransition};
  }

  .__remotion-inspector-viewport .__remotion-easing-graph {
    anchor-name: --remotion-easing-graph;
    background-color: ${easingGraphBackground};
  }

  @supports (height: anchor-size(height)) {
    .__remotion-inspector-viewport:has(.__remotion-easing-graph) {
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
        position-anchor: --remotion-easing-graph;
        position-visibility: anchors-visible;
        top: anchor(top);
        left: anchor(right);
        right: 0;
        height: anchor-size(height);
        background-color: ${easingGraphBackground};
        pointer-events: none;
        z-index: -1;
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

  html .remotion-splitter {
    user-select: none;
    -webkit-user-select: none;
    background-image: linear-gradient(
      var(--remotion-splitter-direction),
      ${TRANSPARENT} ${50 - fromMiddle}%,
      ${SPLITTER_COLOR} ${50 - fromMiddle}%,
      ${SPLITTER_COLOR} ${50 + fromMiddle}%,
      ${TRANSPARENT} ${50 + fromMiddle}%
    );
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

  .__remotion-horizontal-scrollbar.__remotion-canvas-tabs::-webkit-scrollbar {
    height: 0;
  }

  .__remotion-horizontal-scrollbar.__remotion-canvas-tabs:hover::-webkit-scrollbar {
    height: ${experimentalLayout ? 5 : 6}px;
  }

  .__remotion-horizontal-scrollbar.__remotion-canvas-tabs::-webkit-scrollbar-track {
    background-color: var(--remotion-scrollbar-track, ${BACKGROUND});
  }

  @-moz-document url-prefix() {
    .__remotion-horizontal-scrollbar.__remotion-canvas-tabs {
      scrollbar-width: none;
    }

    .__remotion-horizontal-scrollbar.__remotion-canvas-tabs:hover {
      scrollbar-width: thin;
      scrollbar-color: var(--remotion-scrollbar-thumb-hover, ${BLACK}) var(--remotion-scrollbar-track, ${BACKGROUND});
    }
  }

  ${
		experimentalLayout
			? `
    html:not([data-remotion-high-contrast]) {
      --remotion-studio-splitter-color: ${TRANSPARENT};
      --remotion-studio-timeline-track-separator: ${TIMELINE_BACKGROUND_COLOR};
    }

    .remotion-preview-toolbar {
      --remotion-preview-toolbar-line-color: ${TRANSPARENT};
    }

    .remotion-splitter {
      z-index: 1;
      touch-action: none;
    }

    .remotion-splitter:focus-visible,
    .remotion-splitter[data-dragging] {
      --remotion-studio-splitter-color: ${BLUE};
      box-shadow: none;
    }

    @media (hover: hover) {
      .remotion-splitter:hover {
        --remotion-studio-splitter-color: ${BLUE};
      }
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

    ${darkScrollbarSurfaces} {
      --remotion-scrollbar-track: ${TRANSPARENT};
      --remotion-scrollbar-thumb: ${WHITE_ALPHA_25};
      --remotion-scrollbar-thumb-hover: ${WHITE_ALPHA_35};
      --remotion-scrollbar-thumb-highlight: ${WHITE_ALPHA_50};
    }

    :where(#remotion-explorer-panel, .__remotion-canvas-tabs) {
      --remotion-scrollbar-thumb: ${WHITE_ALPHA_15};
      --remotion-scrollbar-thumb-hover: ${WHITE_ALPHA_25};
      --remotion-scrollbar-thumb-highlight: ${WHITE_ALPHA_35};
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

    #remotion-explorer-panel .__remotion-vertical-scrollbar::-webkit-scrollbar {
      width: 5px;
    }

    ${darkScrollbarSurfaces} :is(.__remotion-vertical-scrollbar, .__remotion-horizontal-scrollbar)::-webkit-scrollbar-track {
      background-color: var(--remotion-scrollbar-track);
    }

    ${darkScrollbarSurfaces}::-webkit-scrollbar-thumb,
    ${darkScrollbarSurfaces} :is(.__remotion-vertical-scrollbar, .__remotion-horizontal-scrollbar)::-webkit-scrollbar-thumb {
      border-radius: 3px;
    }

    html[data-remotion-high-contrast] ${darkScrollbarSurfaces} {
      --remotion-scrollbar-thumb: ${LIGHT_TEXT};
      --remotion-scrollbar-thumb-hover: ${WHITE};
      --remotion-scrollbar-thumb-highlight: ${WHITE};
    }

    #remotion-explorer-panel {
      --remotion-scrollbar-thumb: ${TRANSPARENT};
      --remotion-scrollbar-thumb-highlight: var(--remotion-scrollbar-thumb-hover);
    }

    #remotion-explorer-panel:hover {
      --remotion-scrollbar-thumb: var(--remotion-scrollbar-thumb-hover);
    }
  `
			: `
    .remotion-preview-toolbar-splitter {
      opacity: 0;
    }

    html[data-remotion-high-contrast] .remotion-preview-toolbar {
      --remotion-preview-toolbar-line-color: ${SPLITTER_COLOR};
    }
  `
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
