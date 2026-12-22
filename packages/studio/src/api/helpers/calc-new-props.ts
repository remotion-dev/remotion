import type {AnyComposition, AnyZodObject} from 'remotion';
import {Internals, getRemotionEnvironment} from 'remotion';
import {deepEqual} from '../../components/RenderModal/SchemaEditor/deep-equal';

const lastSavedDefaultProps = new Map<
	string,
	{
		codeDefaultProps: Record<string, unknown>;
		props: Record<string, unknown>;
		saveCount: number;
	}
>();

let saveCount = 0;

export const getDefaultPropsSaveCount = () => saveCount;

export const rememberSavedDefaultProps = (
	composition: AnyComposition,
	props: Record<string, unknown>,
) => {
	saveCount++;
	lastSavedDefaultProps.set(composition.id, {
		codeDefaultProps: composition.defaultProps ?? {},
		props,
		saveCount,
	});
};

// The file can change without a hot reload, for example when it is reverted
// to the props that were in code at the time of the last save.
export const updateSavedDefaultPropsFromFile = (
	compositionId: string,
	fileDefaultProps: Record<string, unknown>,
	saveCountWhenRequested: number,
) => {
	const lastSave = lastSavedDefaultProps.get(compositionId);
	if (lastSave && lastSave.saveCount <= saveCountWhenRequested) {
		lastSavedDefaultProps.set(compositionId, {
			...lastSave,
			props: fileDefaultProps,
		});
	}
};

export type UpdateDefaultPropsFunction = (currentValues: {
	schema: AnyZodObject | null;
	savedDefaultProps: Record<string, unknown>;
	unsavedDefaultProps: Record<string, unknown>;
}) => Record<string, unknown>;

export const calcNewProps = (
	compositionId: string,
	defaultProps: UpdateDefaultPropsFunction,
): {
	composition: AnyComposition;
	generatedDefaultProps: Record<string, unknown>;
} => {
	if (!getRemotionEnvironment().isStudio) {
		throw new Error(
			'saveDefaultProps can only be called in the Remotion Studio.',
		);
	}

	const {compositionsRef} = Internals;

	const compositionsStore = compositionsRef.current;
	if (!compositionsStore) {
		throw new Error(
			'No compositions ref found. Are you in the Remotion Studio and are the Remotion versions aligned?',
		);
	}

	const compositions = compositionsStore.getCompositions();
	const composition = compositions.find((c) => c.id === compositionId);
	if (!composition) {
		throw new Error(
			`No composition with the ID ${compositionId} found. Available compositions: ${compositions.map((c) => c.id).join(', ')}`,
		);
	}

	const lastSave = lastSavedDefaultProps.get(compositionId);
	const savedDefaultProps =
		lastSave &&
		deepEqual(lastSave.codeDefaultProps, composition.defaultProps ?? {})
			? lastSave.props
			: (composition.defaultProps ?? {});

	const generatedDefaultProps = defaultProps({
		schema: composition.schema,
		savedDefaultProps,
		// Kept for backwards compatibility - since all props are now
		// immediately saved, this is the same as savedDefaultProps.
		unsavedDefaultProps: savedDefaultProps,
	});

	return {
		composition,
		generatedDefaultProps,
	};
};
