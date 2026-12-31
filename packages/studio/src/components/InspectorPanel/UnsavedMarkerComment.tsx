import React from 'react';
import {Internals} from 'remotion';
import {BLACK_ALPHA_30, LIGHT_TEXT, WHITE_ALPHA_05} from '../../helpers/colors';
import {copyText} from '../../helpers/copy-text';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {useCopyFeedback} from '../../helpers/use-copy-feedback';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {CopyIcon} from '../../icons/copy';
import {ActionTooltip} from '../ActionTooltip';
import {Button} from '../Button';
import {InlineAction} from '../InlineAction';
import {
	INSPECTOR_CONTROL_MARGIN,
	INSPECTOR_CONTROL_PADDING,
} from '../InspectorPanelLayout';

type Draft = {
	readonly id: number;
	readonly compositionId: string;
	readonly time: string;
	readonly value: string;
	readonly reason: string;
};

let nextId = 0;
const {store, setSnapshot} = Internals.createRuntimeValueStore<{
	readonly drafts: readonly Draft[];
}>({drafts: []});

export const keepMarkerComment = (draft: Omit<Draft, 'id'>) => {
	setSnapshot({
		drafts: [{...draft, id: nextId++}, ...store.getSnapshot().drafts],
	});
};

export const useUnsavedMarkerComments = (compositionId: string | null) => {
	const {drafts} = useSyncExternalStore(
		store.subscribe,
		store.getSnapshot,
		store.getSnapshot,
	);
	return drafts.filter((draft) => draft.compositionId === compositionId);
};

const textStyle: React.CSSProperties = {
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '18px',
	color: LIGHT_TEXT,
};

const container: React.CSSProperties = {
	...textStyle,
	display: 'flex',
	flexDirection: 'column',
	gap: 6,
	minWidth: 0,
	marginInline: INSPECTOR_CONTROL_MARGIN,
	marginBottom: INSPECTOR_CONTROL_MARGIN,
	padding: INSPECTOR_CONTROL_PADDING,
	backgroundColor: WHITE_ALPHA_05,
	borderRadius: 4,
};

const copyField: React.CSSProperties = {
	display: 'flex',
	alignItems: 'flex-start',
	gap: 8,
	background: BLACK_ALPHA_30,
	borderRadius: 6,
	padding: '6px 6px 6px 10px',
};

const draftText: React.CSSProperties = {
	...textStyle,
	fontFamily: 'monospace',
	flex: 1,
	minWidth: 0,
	margin: '3px 0',
	maxHeight: 144,
	overflowY: 'auto',
	overflowWrap: 'anywhere',
	whiteSpace: 'pre-wrap',
	userSelect: 'text',
	WebkitUserSelect: 'text',
};

export const UnsavedMarkerComment: React.FC<{
	readonly draft: Draft;
}> = ({draft}) => {
	const {copied, markCopied} = useCopyFeedback();
	const [copyFailed, setCopyFailed] = React.useState(false);
	const showCheckmark = copied && !copyFailed;

	return (
		<div role="alert" style={container}>
			<div style={{...textStyle, fontWeight: 600}}>
				Unsaved comment at {draft.time}
			</div>
			<div style={textStyle}>
				The marker may have changed or been deleted, the server may be offline,
				or the file may be read-only.
			</div>
			{copyFailed
				? 'Could not copy automatically. Select the draft and copy it manually.'
				: 'Copy this draft into the original marker or a new one.'}
			<div style={copyField}>
				<pre style={draftText}>{draft.value}</pre>
				<ActionTooltip
					label="Copy comment"
					shortcut={null}
					delay={500}
					dismissOnClick
				>
					<InlineAction
						aria-label={showCheckmark ? 'Comment copied' : 'Copy comment'}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						variant={null}
						onClick={() => {
							copyText(draft.value)
								.then(() => {
									setCopyFailed(false);
									markCopied();
								})
								.catch(() => setCopyFailed(true));
						}}
						renderAction={(color) => (
							<CopyIcon
								copied={showCheckmark}
								color={color}
								style={{width: 12, height: 12}}
							/>
						)}
					/>
				</ActionTooltip>
			</div>
			<div style={{display: 'flex', alignItems: 'baseline', gap: 8}}>
				<details
					style={{
						...textStyle,
						flex: 1,
						overflowWrap: 'anywhere',
						maxHeight: 120,
						overflowY: 'auto',
					}}
				>
					<summary style={{...textStyle, cursor: 'default'}}>
						Error details
					</summary>
					{draft.reason}
				</details>
				<Button
					size="compact"
					onClick={() =>
						setSnapshot({
							drafts: store
								.getSnapshot()
								.drafts.filter((item) => item !== draft),
						})
					}
				>
					Dismiss
				</Button>
			</div>
		</div>
	);
};
