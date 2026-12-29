import React, {createContext, useMemo, useState, useRef} from 'react';

type CompositionListState = 'loading' | 'ready';

export const CompositionListContext = createContext<{
	compositionListState: CompositionListState;
	compositionListRenderedRef: React.RefObject<boolean>;
	setCompositionListState: React.Dispatch<
		React.SetStateAction<CompositionListState>
	>;
}>({
	compositionListState: 'loading',
	compositionListRenderedRef: {current: false},
	setCompositionListState: () => {
		throw new Error('CompositionListContext provider is missing');
	},
});

export const CompositionListProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const compositionListRenderedRef = useRef(false);
	const [compositionListState, setCompositionListState] =
		useState<CompositionListState>('loading');
	const value = useMemo(
		() => ({
			compositionListState,
			setCompositionListState,
			compositionListRenderedRef,
		}),
		[compositionListState],
	);

	return (
		<CompositionListContext.Provider value={value}>
			{children}
		</CompositionListContext.Provider>
	);
};
