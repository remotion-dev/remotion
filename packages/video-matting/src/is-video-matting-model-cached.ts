import {
	getHostedVideoMattingModelId,
	getVideoMattingModelInfo,
	getVideoMattingModelOptions,
	type VideoMattingModel,
} from './models';

export type IsVideoMattingModelCachedOptions = {
	model: VideoMattingModel;
};

export const isVideoMattingModelCached = ({
	model,
}: IsVideoMattingModelCachedOptions): Promise<boolean> => {
	const modelInfo = getVideoMattingModelInfo(model);

	return import('@huggingface/transformers').then(({ModelRegistry}) => {
		return ModelRegistry.is_pipeline_cached(
			'background-removal',
			getHostedVideoMattingModelId(model),
			getVideoMattingModelOptions(modelInfo),
		);
	});
};
