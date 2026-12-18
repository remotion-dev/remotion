import type {SymbolicatedStackFrame} from '@remotion/studio-shared';
import React, {useEffect, useState} from 'react';
import {resolveFileSource} from '../error-overlay/react-overlay/effects/resolve-file-source';
import {getSkillPrefix} from '../helpers/get-skill-prefix';
import {resolveSourceLocation} from '../helpers/open-in-editor';
import type {ModalState} from '../state/modals';
import {CodeChangeModal} from './CodeChangeModal';

const skillId = 'remotion-interactivity';

type FixComputedValueModalState = Extract<
	ModalState,
	{type: 'fix-computed-value' | 'fix-computed-default-props'}
>;

type SourcePreviewState =
	| {type: 'loading'}
	| {type: 'loaded'; stack: SymbolicatedStackFrame}
	| {type: 'error'; message: string};

export const FixComputedValueModal: React.FC<{
	readonly state: FixComputedValueModalState;
}> = ({state}) => {
	const [sourcePreview, setSourcePreview] = useState<SourcePreviewState>({
		type: 'loading',
	});
	const isDefaultProps = state.type === 'fix-computed-default-props';
	const prop = isDefaultProps ? 'defaultProps' : state.prop;
	const promptLocation =
		sourcePreview.type === 'loaded'
			? ` at ${sourcePreview.stack.originalFileName}:${sourcePreview.stack.originalLineNumber}:${sourcePreview.stack.originalColumnNumber}`
			: state.location
				? ` at ${state.location.source}:${state.location.line}:${state.location.column}`
				: '';

	useEffect(() => {
		if (!state.location) {
			return;
		}

		let cancelled = false;
		setSourcePreview({type: 'loading'});
		resolveSourceLocation({
			originalPosition: state.location,
			property: prop,
			effectIndex: null,
		})
			.then((position) => {
				return resolveFileSource(
					{
						columnNumber: position.column,
						fileName: position.source,
						lineNumber: position.line,
						message: `Computed value "${prop}"`,
					},
					1,
				);
			})
			.then((stack) => {
				if (!cancelled) setSourcePreview({type: 'loaded', stack});
			})
			.catch((err: unknown) => {
				if (!cancelled)
					setSourcePreview({
						type: 'error',
						message: err instanceof Error ? err.message : String(err),
					});
			});
		return () => {
			cancelled = true;
		};
	}, [state.location, prop]);

	return (
		<CodeChangeModal
			title={
				isDefaultProps ? 'Fix computed default props' : 'Fix computed value'
			}
			description={
				isDefaultProps
					? `Studio can’t save changes to the default props for “${state.compositionId}”. Define them inline in the composition registration or ask an agent to do it.`
					: 'This value cannot be interactively edited because it is computed. Edit the code to make it interactive, or ask an agent to do it.'
			}
			prompt={
				isDefaultProps
					? `${getSkillPrefix()}${skillId} Fix computed default props for "${state.compositionId}"${promptLocation} so I can edit them in Studio.`
					: `Make the computed value "${prop}"${promptLocation} interactive.`
			}
			skillId={skillId}
			sources={sourcePreview.type === 'loaded' ? [sourcePreview.stack] : []}
			sourceStatus={
				state.location === null
					? 'Could not resolve the registration source location.'
					: sourcePreview.type === 'loading'
						? 'Loading code preview...'
						: sourcePreview.type === 'error'
							? `Could not load code preview: ${sourcePreview.message}`
							: null
			}
		/>
	);
};
