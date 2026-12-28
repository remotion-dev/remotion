import type React from 'react';
import {
	BLACK_ALPHA_60,
	LIGHT_TEXT,
	SELECTED_BACKGROUND,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_05,
	WHITE_ALPHA_06,
} from './colors';

// Purely visual hover styling must be driven by CSS `:hover` rather than
// React state: When the Studio runs in an <iframe> (like in remotion.new),
// browsers can fail to deliver `pointerleave` when the pointer exits the
// frame, which would leave a state-driven hover background stuck forever.
// CSS `:hover` is maintained by the browser and self-corrects.
// https://github.com/remotion-dev/remotion/issues/9886
// For behavior that needs JavaScript (tooltips and delayed menus),
// use observeHover so missed leave events are reconciled too.

export const HOVERABLE_CLASS_NAME = '__remotion-hoverable';
export const HOVER_GROUP_CLASS_NAME = '__remotion-hover-group';
export const HOVER_GROUP_REVEAL_CLASS_NAME = '__remotion-hover-group-reveal';
export const HOVER_GROUP_REVEAL_KEEP_SPACE_CLASS_NAME =
	'__remotion-hover-group-reveal-keep-space';
export const FOCUS_VISIBLE_ONLY_CLASS_NAME = '__remotion-focus-visible-only';
export const INPUT_HOVER_CLASS_NAME = '__remotion-input-hover';

const BG_VARIABLE = '--remotion-studio-hoverable-bg';
const HOVER_BG_VARIABLE = '--remotion-studio-hoverable-hover-bg';
const COLOR_VARIABLE = '--remotion-studio-hoverable-color';
const HOVER_COLOR_VARIABLE = '--remotion-studio-hoverable-hover-color';

export const NO_HOVER_BACKGROUND_STYLE = {
	[HOVER_BG_VARIABLE]: TRANSPARENT,
} as React.CSSProperties;

// To disable the hover effect (e.g. for a disabled control), pass the idle
// values as the hover values.
export const hoverableStyle = ({
	idleBackground,
	hoverBackground,
	idleColor,
	hoverColor,
}: {
	idleBackground: string;
	hoverBackground: string;
	idleColor: string;
	hoverColor: string;
}): React.CSSProperties => {
	return {
		[BG_VARIABLE]: idleBackground,
		[HOVER_BG_VARIABLE]: hoverBackground,
		[COLOR_VARIABLE]: idleColor,
		[HOVER_COLOR_VARIABLE]: hoverColor,
	} as React.CSSProperties;
};

export const selectableHoverStyle = (selected: boolean) =>
	hoverableStyle({
		idleBackground: selected ? SELECTED_BACKGROUND : TRANSPARENT,
		hoverBackground: selected ? SELECTED_BACKGROUND : WHITE_ALPHA_06,
		idleColor: selected ? WHITE : LIGHT_TEXT,
		hoverColor: WHITE,
	});

// The doubled class names give these rules a higher specificity than the
// `.css-reset, .css-reset *` rule which sets `color` and `background` on
// every descendant - the injection order of the two stylesheets is not
// deterministic.
// The `*` selectors re-establish color inheritance inside the hoverable
// element so that text and `currentColor`-based icons follow the hover state.
const hoverable = `.${HOVERABLE_CLASS_NAME}.${HOVERABLE_CLASS_NAME}`;
const hoverGroup = `.${HOVER_GROUP_CLASS_NAME}`;
const reveal = `.${HOVER_GROUP_REVEAL_CLASS_NAME}.${HOVER_GROUP_REVEAL_CLASS_NAME}`;
const revealKeepSpace = `.${HOVER_GROUP_REVEAL_KEEP_SPACE_CLASS_NAME}.${HOVER_GROUP_REVEAL_KEEP_SPACE_CLASS_NAME}`;
const inputHover = `.${INPUT_HOVER_CLASS_NAME}`;

export const makeHoverableCSS = () => `
  ${hoverable} {
    background-color: var(${BG_VARIABLE}, ${TRANSPARENT});
  }

  ${hoverable},
  ${hoverable} * {
    color: var(${COLOR_VARIABLE}, inherit);
  }

  ${hoverGroup} ${reveal} {
    flex-shrink: 0;
  }

  ${inputHover} {
    --remotion-studio-input-hover-border: ${BLACK_ALPHA_60};
    --remotion-studio-input-hover-icon: var(--remotion-studio-input-idle-icon, ${LIGHT_TEXT});
  }

  @media (hover: hover) {
    ${inputHover}:hover {
      --remotion-studio-input-hover-border: ${WHITE_ALPHA_05};
      --remotion-studio-input-hover-icon: ${WHITE};
    }

    ${hoverable}:hover {
      background-color: var(${HOVER_BG_VARIABLE}, var(${BG_VARIABLE}, ${TRANSPARENT}));
    }

    ${hoverable}:hover,
    ${hoverable}:hover * {
      color: var(${HOVER_COLOR_VARIABLE}, var(${COLOR_VARIABLE}, inherit));
    }

    /* An outer hoverable must not put a nested inline action into its hover
       state. The nested action should only use its hover color when the
       pointer is over the action itself. */
    ${hoverable}:hover ${hoverable}:not(:hover),
    ${hoverable}:hover ${hoverable}:not(:hover) * {
      color: var(${COLOR_VARIABLE}, inherit);
    }

    ${hoverGroup} ${reveal} {
      opacity: 0;
      width: 0;
      overflow: hidden;
    }

    ${hoverGroup}:hover ${reveal},
    ${hoverGroup}:focus-within ${reveal},
    ${hoverGroup}:has([aria-expanded="true"]) ${reveal} {
      opacity: 1;
      width: auto;
      overflow: visible;
    }

    ${hoverGroup} ${revealKeepSpace} {
      opacity: 0;
      pointer-events: none;
    }

    ${hoverGroup}:hover ${revealKeepSpace},
    ${hoverGroup}:focus-within ${revealKeepSpace},
    ${hoverGroup}:has([aria-expanded="true"]) ${revealKeepSpace} {
      opacity: 1;
      pointer-events: auto;
    }
  }
`;
