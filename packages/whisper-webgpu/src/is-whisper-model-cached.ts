import {
	getHostedModelId,
	getWhisperModelOptions,
	type WhisperWebGpuModel,
} from './models';

export type IsWhisperModelCachedOptions = {
	model: WhisperWebGpuModel;
};

export const isWhisperModelCached = async ({
	model,
}: IsWhisperModelCachedOptions): Promise<boolean> => {
	const {ModelRegistry} = await import('@huggingface/transformers');
	return ModelRegistry.is_pipeline_cached(
		'automatic-speech-recognition',
		getHostedModelId(model),
		getWhisperModelOptions(model),
	);
};
