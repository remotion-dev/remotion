// The palette lives in studio-css-variables.ts. Equivalent legacy names share
// one variable so changing a color updates every Studio consumer.
export const BLACK = 'var(--remotion-studio-black)';
export const WHITE = 'var(--remotion-studio-white)';
export const RED = 'var(--remotion-studio-red)';
export const TRANSPARENT = 'var(--remotion-studio-transparent)';
export const CURRENT_COLOR = 'var(--remotion-studio-current-color)';
export const CURRENT_COLOR_LOWERCASE = 'var(--remotion-studio-current-color)';
export const WHITE_HEX = 'var(--remotion-studio-white)';
export const WHITE_FULL_HEX = 'var(--remotion-studio-white)';
export const BLACK_HEX = 'var(--remotion-studio-black)';
export const BLACK_FULL_HEX = 'var(--remotion-studio-black)';

export const BACKGROUND = 'var(--remotion-studio-background)';
export const BACKGROUND_HEX = 'var(--remotion-studio-background)';
export const BACKGROUND__TRANSPARENT =
	'var(--remotion-studio-background-transparent)';
export const INPUT_BACKGROUND = 'var(--remotion-studio-input-background)';
export const TAB_HOVER_BACKGROUND =
	'var(--remotion-studio-tab-hover-background)';
export const LIGHT_COLOR = 'var(--remotion-studio-light-color)';
export const SELECTED_BACKGROUND = 'var(--remotion-studio-white-alpha-15)';
export const TEXT_SELECTION_BACKGROUND =
	'var(--remotion-studio-text-selection-background)';
export const LIGHT_TEXT = 'var(--remotion-studio-light-text)';
export const COMPUTED_VALUE_COLOR =
	'var(--remotion-studio-computed-value-color)';
export const RULER_COLOR = 'var(--remotion-studio-ruler-color)';
export const WHITE_ALPHA_05 = 'var(--remotion-studio-white-alpha-05)';
export const WHITE_ALPHA_06 = 'var(--remotion-studio-white-alpha-06)';
export const WHITE_ALPHA_08 = 'var(--remotion-studio-white-alpha-08)';
export const WHITE_ALPHA_10 = 'var(--remotion-studio-white-alpha-10)';
export const WHITE_ALPHA_12 = 'var(--remotion-studio-white-alpha-12)';
export const WHITE_ALPHA_15 = 'var(--remotion-studio-white-alpha-15)';
export const WHITE_ALPHA_20 = 'var(--remotion-studio-white-alpha-20)';
export const WHITE_ALPHA_25 = 'var(--remotion-studio-white-alpha-25)';
export const WHITE_ALPHA_30 = 'var(--remotion-studio-white-alpha-30)';
export const WHITE_ALPHA_35 = 'var(--remotion-studio-white-alpha-35)';
export const WHITE_ALPHA_40 = 'var(--remotion-studio-white-alpha-40)';
export const WHITE_ALPHA_45 = 'var(--remotion-studio-white-alpha-45)';
export const WHITE_ALPHA_50 = 'var(--remotion-studio-white-alpha-50)';
export const WHITE_ALPHA_60 = 'var(--remotion-studio-white-alpha-60)';
export const WHITE_ALPHA_70 = 'var(--remotion-studio-white-alpha-70)';
export const WHITE_ALPHA_72 = 'var(--remotion-studio-white-alpha-72)';
export const WHITE_ALPHA_80 = 'var(--remotion-studio-white-alpha-80)';
export const WHITE_ALPHA_90 = 'var(--remotion-studio-white-alpha-90)';
export const BLACK_ALPHA_28 = 'var(--remotion-studio-black-alpha-28)';
export const BLACK_ALPHA_30 = 'var(--remotion-studio-black-alpha-30)';
export const BLACK_ALPHA_40 = 'var(--remotion-studio-black-alpha-40)';
export const BLACK_ALPHA_50 = 'var(--remotion-studio-black-alpha-50)';
export const BLACK_ALPHA_60 = 'var(--remotion-studio-black-alpha-60)';
export const BLACK_ALPHA_80 = 'var(--remotion-studio-black-alpha-80)';
export const BLACK_ALPHA_85 = 'var(--remotion-studio-black-alpha-85)';
export const BLACK_ALPHA_90 = 'var(--remotion-studio-black-alpha-90)';
export const BLACK_OPAQUE = 'var(--remotion-studio-black)';
const SELECTED_HOVER_BACKGROUND = 'var(--remotion-studio-white-alpha-25)';
export const FAIL_COLOR = 'var(--remotion-studio-fail-color)';
export const WARNING_COLOR = 'var(--remotion-studio-warning-color)';
export const BLUE = 'var(--remotion-studio-blue)';
export const PRIMARY_BUTTON_BACKGROUND =
	'var(--remotion-studio-primary-button-background)';
export const INTERACTIVE_TEXT = 'var(--remotion-studio-interactive-text)';
export const BLUE_HOVERED = 'var(--remotion-studio-blue-hovered)';
export const BLUE_DISABLED = 'var(--remotion-studio-blue-disabled)';
export const UNSELECTED_GUIDE = 'var(--remotion-studio-unselected-guide)';
export const SELECTED_GUIDE = 'var(--remotion-studio-selected-guide)';
export const LINE_COLOR = 'var(--remotion-studio-line-color)';
// The experimental layout uses one divider color. Each fallback preserves the classic theme.
export const getDividerColor = (classicColor: string) =>
	`var(--remotion-studio-divider-color, ${classicColor})`;
export const SPLITTER_COLOR = getDividerColor(
	'var(--remotion-studio-splitter-color)',
);
export const TIMELINE_TRACK_SEPARATOR = getDividerColor(
	'var(--remotion-studio-timeline-track-separator)',
);

export const LIGHT_GRAY = 'var(--remotion-studio-light-gray)';
export const KEYBOARD_SHORTCUT_KEY_COLOR =
	'var(--remotion-studio-keyboard-shortcut-key-color)';
export const NOTIFICATION_BACKGROUND =
	'var(--remotion-studio-notification-background)';
export const RENDER_STATUS_BACKGROUND =
	'var(--remotion-studio-render-status-background)';
export const ERROR_CODE_FRAME_BACKGROUND =
	'var(--remotion-studio-error-code-frame-background)';
export const ERROR_CODE_FRAME_LINE_BACKGROUND =
	'var(--remotion-studio-error-code-frame-line-background)';
export const ERROR_LINK_COLOR = 'var(--remotion-studio-error-link-color)';
export const INFO_BLUE = 'var(--remotion-studio-info-blue)';
export const SERVER_DISCONNECTED_BACKGROUND =
	'var(--remotion-studio-server-disconnected-background)';
export const TIMELINE_BACKGROUND_COLOR =
	'var(--remotion-studio-timeline-background-color)';
// WHITE_ALPHA_10 composited over TIMELINE_BACKGROUND_COLOR.
export const TIMELINE_NEGATIVE_START_BACKGROUND_COLOR =
	'var(--remotion-studio-timeline-negative-start-background-color)';
// WHITE_ALPHA_10 composited over TIMELINE_NEGATIVE_START_BACKGROUND_COLOR.
export const TIMELINE_NEGATIVE_START_BORDER_COLOR =
	'var(--remotion-studio-timeline-negative-start-border-color)';
export const TIMELINE_SELECTED_BACKGROUND_COLOR =
	'var(--remotion-studio-timeline-selected-background-color)';
export const TIMELINE_SELECTED_LABEL_BACKGROUND_COLOR =
	'var(--remotion-studio-timeline-selected-label-background-color)';
export const TIMELINE_BLUE = 'var(--remotion-studio-timeline-blue)';
export const TIMELINE_PLAYHEAD_COLOR =
	'var(--remotion-studio-timeline-playhead-color)';
export const TIMELINE_DROP_BLUE_ALPHA_12 =
	'var(--remotion-studio-timeline-drop-blue-alpha-12)';
export const TIMELINE_DROP_BLUE_ALPHA_16 =
	'var(--remotion-studio-timeline-drop-blue-alpha-16)';
export const TIMELINE_DROP_BLUE_ALPHA_75 =
	'var(--remotion-studio-timeline-drop-blue-alpha-75)';
export const TIMELINE_MARQUEE_BLUE_ALPHA_16 =
	'var(--remotion-studio-timeline-marquee-blue-alpha-16)';
export const TIMELINE_MARQUEE_BLUE_ALPHA_75 =
	'var(--remotion-studio-timeline-marquee-blue-alpha-75)';
export const EASING_SELECTED_BACKGROUND =
	'var(--remotion-studio-easing-selected-background)';
export const INFO_BLUE_BACKGROUND =
	'var(--remotion-studio-info-blue-background)';

export const FOCUS_COLOR = 'var(--remotion-studio-focus-color)';
export const COLOR_PICKER_CHECKER_COLOR =
	'var(--remotion-studio-color-picker-checker-color)';
export const INFO_BLUE_BORDER_COLOR =
	'var(--remotion-studio-info-blue-border-color)';
export const BLACK_ALPHA_22 = 'var(--remotion-studio-black-alpha-22)';
export const FONT_FAMILY_ERROR_COLOR =
	'var(--remotion-studio-font-family-error-color)';
export const SELECTED_OUTLINE_SNAP_COLOR =
	'var(--remotion-studio-selected-outline-snap-color)';
export const PRISM_TEXT_COLOR = 'var(--remotion-studio-prism-text-color)';
export const PRISM_BACKGROUND = 'var(--remotion-studio-prism-background)';
export const PRISM_INLINE_COLOR = 'var(--remotion-studio-prism-inline-color)';
export const PRISM_KEYWORD_COLOR = 'var(--remotion-studio-prism-keyword-color)';
export const PRISM_VARIABLE_COLOR =
	'var(--remotion-studio-prism-variable-color)';
export const PRISM_COMMENT_COLOR = 'var(--remotion-studio-prism-comment-color)';
export const PRISM_NUMBER_COLOR = 'var(--remotion-studio-prism-number-color)';
export const PRISM_STRING_COLOR = 'var(--remotion-studio-prism-string-color)';
export const PRISM_CONTROL_FLOW_COLOR =
	'var(--remotion-studio-prism-control-flow-color)';
export const PRISM_FUNCTION_COLOR =
	'var(--remotion-studio-prism-function-color)';
export const PRISM_REGEX_COLOR = 'var(--remotion-studio-prism-regex-color)';
export const PRISM_CLASS_NAME_COLOR =
	'var(--remotion-studio-prism-class-name-color)';
export const PRISM_SELECTOR_COLOR =
	'var(--remotion-studio-prism-selector-color)';
export const PRISM_LINE_HIGHLIGHT_BACKGROUND =
	'var(--remotion-studio-prism-line-highlight-background)';
export const PRISM_LINE_HIGHLIGHT_BORDER_COLOR =
	'var(--remotion-studio-prism-line-highlight-border-color)';

export const DIVIDER_BORDER = `1px solid ${getDividerColor(BLACK)}`;
export const SUBTLE_DIVIDER_BORDER = `1px solid ${getDividerColor(WHITE_ALPHA_12)}`;
export const BORDER_BLACK = `1px solid ${BLACK_HEX}`;
export const BORDER_WHITE = `1px solid ${WHITE_HEX}`;
export const BORDER_WHITE_2PX = `2px solid ${WHITE_HEX}`;
export const BORDER_CURRENT_COLOR = `1px solid ${CURRENT_COLOR}`;
export const BORDER_TRANSPARENT_2PX = `2px solid ${TRANSPARENT}`;
export const BORDER_BLACK_ALPHA_50 = `1px solid ${BLACK_ALPHA_50}`;
export const BORDER_BLACK_ALPHA_60 = `1px solid ${BLACK_ALPHA_60}`;
export const BORDER_WHITE_ALPHA_12 = `1px solid ${WHITE_ALPHA_12}`;
export const BORDER_WHITE_ALPHA_20 = `1px solid ${WHITE_ALPHA_20}`;
export const BORDER_INFO_BLUE = `1px solid ${INFO_BLUE_BORDER_COLOR}`;
export const BORDER_TIMELINE_DROP_BLUE = `1px solid ${TIMELINE_DROP_BLUE_ALPHA_75}`;
export const BORDER_TIMELINE_MARQUEE_BLUE = `1px solid ${TIMELINE_MARQUEE_BLUE_ALPHA_75}`;
export const SHADOW_BLACK = `0 0 4px ${BLACK}`;
export const SHADOW_BLACK_ALPHA_50_TOWARDS_BOTTOM = `0 2px 8px ${BLACK_ALPHA_50}`;
export const SHADOW_BLACK_ALPHA_50_TOWARDS_TOP = `0 -2px 8px ${BLACK_ALPHA_50}`;
export const NOTIFICATION_SHADOW = `0 2px 3px ${BLACK_OPAQUE}`;
export const SERVER_DISCONNECTED_SHADOW = `0 2px 4px ${BLACK_ALPHA_40}`;
export const COLOR_PICKER_POPUP_SHADOW = `0 4px 16px ${BLACK_ALPHA_50}`;
export const COLOR_PICKER_HANDLE_SHADOW = `0 0 0 1px ${BLACK_ALPHA_60}`;
export const NOTIFICATION_BORDER = `0.25px solid ${WHITE_ALPHA_10}`;

export const FOCUS_BOX_SHADOW =
	`inset 1px 1px ${FOCUS_COLOR}, inset -1px -1px ${FOCUS_COLOR}, ` +
	`inset 1px -1px ${FOCUS_COLOR}, inset -1px 1px ${FOCUS_COLOR}`;

export const CHECKERBOARD_BACKGROUND_IMAGE = `
     linear-gradient(
        45deg,
        ${WHITE_ALPHA_15} 25%,
        ${TRANSPARENT} 25%
      ),
      linear-gradient(135deg, ${WHITE_ALPHA_15} 25%, ${TRANSPARENT} 25%),
      linear-gradient(45deg, ${TRANSPARENT} 75%, ${WHITE_ALPHA_15} 75%),
      linear-gradient(135deg, ${TRANSPARENT} 75%, ${WHITE_ALPHA_15} 75%)
    `;

export const COLOR_PICKER_CHECKER_BACKGROUND_IMAGE =
	`linear-gradient(45deg, ${COLOR_PICKER_CHECKER_COLOR} 25%, ${TRANSPARENT} 25%), ` +
	`linear-gradient(-45deg, ${COLOR_PICKER_CHECKER_COLOR} 25%, ${TRANSPARENT} 25%), ` +
	`linear-gradient(45deg, ${TRANSPARENT} 75%, ${COLOR_PICKER_CHECKER_COLOR} 75%), ` +
	`linear-gradient(-45deg, ${TRANSPARENT} 75%, ${COLOR_PICKER_CHECKER_COLOR} 75%)`;
export const COLOR_PICKER_CHECKER_BACKGROUND_COLOR =
	'var(--remotion-studio-color-picker-checker-background-color)';
export const COLOR_PICKER_SATURATION_VALUE_GRADIENT = `linear-gradient(to right, ${WHITE_HEX}, ${TRANSPARENT})`;
export const COLOR_PICKER_SATURATION_BLACK_GRADIENT = `linear-gradient(to top, ${BLACK_HEX}, ${TRANSPARENT})`;
export const COLOR_PICKER_ALPHA_TRANSPARENT =
	'var(--remotion-studio-transparent)';
export const COLOR_PICKER_HUE_GRADIENT =
	'var(--remotion-studio-color-picker-hue-gradient)';

export const ERROR_MESSAGE_MASK_IMAGE = `linear-gradient(to bottom, ${WHITE} 60%, ${TRANSPARENT})`;
export const SELECTED_OUTLINE_DROP_SHADOW = `drop-shadow(0 0 1px ${WHITE_ALPHA_20})`;
export const SELECTED_OUTLINE_UV_DROP_SHADOW = `drop-shadow(0 1px 2px ${BLACK_ALPHA_28})`;
export const LOOPED_INDICATOR_DROP_SHADOW =
	`drop-shadow(0 0 2px ${BLACK_ALPHA_90}) ` +
	`drop-shadow(0 1px 2px ${BLACK_ALPHA_80})`;

export const TIMELINE_AUDIO_GRADIENT =
	'var(--remotion-studio-timeline-audio-gradient)';
export const TIMELINE_VIDEO_GRADIENT =
	'var(--remotion-studio-timeline-video-gradient)';
export const TIMELINE_CAPTIONS_GRADIENT =
	'var(--remotion-studio-timeline-captions-gradient)';

export const getBackgroundFromHoverState = ({
	selected,
	hovered,
}: {
	selected: boolean;
	hovered: boolean;
}) => {
	if (selected) {
		if (hovered) {
			return SELECTED_HOVER_BACKGROUND;
		}

		return SELECTED_BACKGROUND;
	}

	if (hovered) {
		return WHITE_ALPHA_06;
	}

	return TRANSPARENT;
};
