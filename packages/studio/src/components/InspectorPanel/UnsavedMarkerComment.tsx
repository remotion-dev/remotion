import React from 'react';
import {Internals} from 'remotion';
import {WHITE, WHITE_ALPHA_05} from '../../helpers/colors';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {Button} from '../Button';
import {
	INSPECTOR_CONTROL_MARGIN,
	INSPECTOR_CONTROL_PADDING,
} from '../InspectorPanelLayout';
import {RemTextarea} from '../NewComposition/RemTextarea';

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
	color: WHITE,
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

export const UnsavedMarkerComment: React.FC<{
	readonly draft: Draft;
}> = ({draft}) => {
	return (
		<div role="alert" style={container}>
			<div style={{...textStyle, fontWeight: 600}}>
				Unsaved comment at {draft.time}
			</div>
			<div style={textStyle}>
				The marker may have changed or been deleted, the server may be offline,
				or the file may be read-only.
			</div>
			Copy this draft into the original marker or a new one.
			<RemTextarea
				aria-label="Unsaved comment"
				indentWithTab={false}
				readOnly
				small
				status="ok"
				defaultValue={draft.value}
				onFocus={(event) => event.currentTarget.select()}
			/>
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
					style={{color: WHITE}}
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
