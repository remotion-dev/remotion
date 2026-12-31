import {parsePath} from '@remotion/paths';
import React, {
	useContext,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import type {
	CanUpdateSequencePropStatusStatic,
	SequencePropsSubscriptionKey,
} from 'remotion';
import type {
	SchemaFieldInfo,
	TimelineFieldOnDragEnd,
	TimelineFieldOnDragValueChange,
	TimelineFieldOnSave,
} from '../../helpers/timeline-layout';
import {ActivePanelContext} from '../../state/editor-panels';
import {RemTextarea} from '../NewComposition/RemTextarea';
import {
	registerCommitPendingInspectorField,
	registerFocusInspectorFieldElement,
} from './focus-inspector-field';

const textAreaStyle: React.CSSProperties = {
	boxSizing: 'border-box',
	maxHeight: 160,
	minHeight: 40,
	minWidth: 0,
	overflowY: 'auto',
	width: '100%',
	...({
		fieldSizing: 'content',
	} satisfies React.CSSProperties & {fieldSizing: 'content'}),
};

const isValidPathData = (value: string): boolean => {
	if (value.trim() === '') {
		return true;
	}

	try {
		parsePath(value);
		return true;
	} catch {
		return false;
	}
};

export type InlineTextSession = {
	readonly isRemapping: (nodePath: SequencePropsSubscriptionKey) => boolean;
	draft: {
		readonly value: string;
		readonly dirty: boolean;
		readonly start: number;
		readonly end: number;
	} | null;
};

export const TimelineTextContentField: React.FC<{
	readonly inlineEditor: {
		readonly style: React.CSSProperties;
		readonly placeholder: string;
		readonly session: InlineTextSession;
	} | null;
	readonly field: SchemaFieldInfo;
	readonly effectiveValue: unknown;
	readonly propStatus: CanUpdateSequencePropStatusStatic;
	readonly nodePath: SequencePropsSubscriptionKey | null;
	readonly onDragEnd: TimelineFieldOnDragEnd;
	readonly onDragValueChange: TimelineFieldOnDragValueChange;
	readonly onSave: TimelineFieldOnSave;
}> = ({
	inlineEditor,
	effectiveValue,
	field,
	nodePath,
	onDragEnd,
	onDragValueChange,
	onSave,
	propStatus,
}) => {
	const active = useContext(ActivePanelContext);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const [valid, setValid] = useState(true);
	const currentValue = String(effectiveValue ?? '');
	const draftRef = useRef({
		dirty: false,
		value: currentValue,
	});
	const latestRef = useRef({
		nodePath,
		codeValue: propStatus.codeValue,
		onDragEnd,
		onDragValueChange,
		onSave,
	});

	latestRef.current = {
		nodePath,
		codeValue: propStatus.codeValue,
		onDragEnd,
		onDragValueChange,
		onSave,
	};

	if (!draftRef.current.dirty) {
		draftRef.current.value = currentValue;
	}

	useLayoutEffect(() => {
		const input = inputRef.current;
		if (input && !draftRef.current.dirty && input.value !== currentValue) {
			input.value = currentValue;
		}
	}, [currentValue]);

	const commitPending = useCallback(() => {
		if (!draftRef.current.dirty) {
			return false;
		}

		const value = inputRef.current?.value ?? draftRef.current.value;
		if (field.typeName === 'svg-path' && !isValidPathData(value)) {
			latestRef.current.onDragEnd('cancel');
			return false;
		}

		const savedValue = String(latestRef.current.codeValue ?? '');
		draftRef.current = {
			dirty: false,
			value,
		};

		if (value === savedValue) {
			latestRef.current.onDragEnd('cancel');
			return false;
		}

		latestRef.current
			.onSave(value)
			.finally(() => {
				if (!draftRef.current.dirty && draftRef.current.value === value) {
					latestRef.current.onDragEnd('commit');
				}
			})
			.catch(() => undefined);

		return true;
	}, [field.typeName]);

	const session = active && inlineEditor ? inlineEditor.session : null;
	useLayoutEffect(() => {
		const input = inputRef.current;
		if (session && input) {
			input.scrollIntoView({block: 'nearest'});
			input.focus();
			if (session.draft) {
				const {value, dirty, start, end} = session.draft;
				session.draft = null;
				if (dirty) {
					draftRef.current = {value, dirty};
					input.value = value;
					latestRef.current.onDragValueChange(value);
				}

				input.setSelectionRange(start, end);
			} else {
				input.select();
			}
		}

		return () => {
			const path = latestRef.current.nodePath;
			if (session && input && path && session.isRemapping(path)) {
				session.draft = {
					...draftRef.current,
					start: input.selectionStart,
					end: input.selectionEnd,
				};
				return;
			}

			commitPending();
		};
	}, [commitPending, session]);

	const setInputRef = useCallback(
		(element: HTMLTextAreaElement | null) => {
			inputRef.current = element;
			if (!active) {
				return;
			}

			registerFocusInspectorFieldElement({
				element,
				fieldKey: field.key,
				nodePath,
			});
			registerCommitPendingInspectorField({
				commitPending: element === null ? null : commitPending,
				fieldKey: field.key,
				nodePath,
			});
		},
		[active, commitPending, field.key, nodePath],
	);

	const onChange = useCallback(
		(event: React.ChangeEvent<HTMLTextAreaElement>) => {
			const {value} = event.currentTarget;
			draftRef.current = {
				dirty: true,
				value,
			};
			const nextValid = field.typeName !== 'svg-path' || isValidPathData(value);
			setValid(nextValid);
			if (nextValid) {
				latestRef.current.onDragValueChange(value);
			}
		},
		[field.typeName],
	);

	const onKeyDownCapture = useCallback(
		(event: React.KeyboardEvent<HTMLTextAreaElement>) => {
			if (event.key === 'Escape') {
				const savedValue = String(latestRef.current.codeValue ?? '');
				draftRef.current = {
					dirty: false,
					value: savedValue,
				};
				event.currentTarget.value = savedValue;
				setValid(true);
				latestRef.current.onDragEnd('cancel');
				event.currentTarget.blur();
			}
		},
		[],
	);

	return (
		<RemTextarea
			ref={setInputRef}
			indentWithTab={false}
			status={valid ? 'ok' : 'error'}
			aria-label={field.description ?? field.key}
			aria-invalid={!valid}
			small
			defaultValue={currentValue}
			onBlur={commitPending}
			onChange={onChange}
			onDoubleClick={(event) => event.stopPropagation()}
			onKeyDownCapture={onKeyDownCapture}
			placeholder={inlineEditor?.placeholder}
			style={
				inlineEditor ? {...textAreaStyle, ...inlineEditor.style} : textAreaStyle
			}
		/>
	);
};
