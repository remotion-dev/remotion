import type {EditorMarker} from '@remotion/sdk';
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

export type MarkerToRecreate = Pick<
	EditorMarker,
	'from' | 'durationInFrames' | 'name' | 'color'
>;

type Draft = {
	readonly marker: MarkerToRecreate | null;
	readonly recreating: boolean;
	readonly id: number;
	readonly compositionId: string;
	readonly value: string;
	readonly reason: string;
};

let nextId = 0;
const {store, setSnapshot} = Internals.createRuntimeValueStore<{
	readonly drafts: readonly Draft[];
}>({drafts: []});

export const keepMarkerComment = (draft: Omit<Draft, 'id' | 'recreating'>) => {
	setSnapshot({
		drafts: [
			{...draft, id: nextId++, recreating: false},
			...store.getSnapshot().drafts,
		],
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
	readonly onRecreate: (() => Promise<{success: boolean}>) | null;
}> = ({draft, onRecreate}) => {
	const {copied, markCopied} = useCopyFeedback();
	const [copyFailed, setCopyFailed] = React.useState(false);
	const showCheckmark = copied && !copyFailed;
	const dismiss = () =>
		setSnapshot({
			drafts: store.getSnapshot().drafts.filter((item) => item.id !== draft.id),
		});
	const setRecreating = (recreating: boolean) =>
		setSnapshot({
			drafts: store
				.getSnapshot()
				.drafts.map((item) =>
					item.id === draft.id ? {...item, recreating} : item,
				),
		});

	return (
		<div role="alert" style={container}>
			<div style={{...textStyle, fontWeight: 600}}>Could not save marker</div>
			<div style={textStyle}>
				The marker may have changed or been deleted in the meanwhile.
			</div>
			{copyFailed
				? 'Could not copy automatically. Select the draft and copy it manually.'
				: onRecreate || draft.recreating
					? 'Recreate the marker or copy the text and try again:'
					: 'Copy the text and try again:'}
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
			<div
				style={{
					display: 'flex',
					alignItems: 'baseline',
					flexWrap: 'wrap',
					gap: 4,
				}}
			>
				<details
					style={{
						...textStyle,
						flex: '1 0 auto',
						maxWidth: '100%',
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
				{onRecreate || draft.recreating ? (
					<Button
						size="compact"
						disabled={draft.recreating}
						onClick={async () => {
							if (!onRecreate || !store.getSnapshot().drafts.includes(draft))
								return;
							setRecreating(true);
							const result = await onRecreate();
							if (result.success) dismiss();
							else setRecreating(false);
						}}
					>
						{draft.recreating ? 'Recreating…' : 'Recreate marker'}
					</Button>
				) : null}
				<Button size="compact" disabled={draft.recreating} onClick={dismiss}>
					Dismiss
				</Button>
			</div>
		</div>
	);
};
