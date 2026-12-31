import {disposeVideoMattingModel} from './load-video-matting-model';
import {
	getHostedVideoMattingModelId,
	getVideoMattingModelInfo,
	getVideoMattingModelOptions,
	type VideoMattingModel,
} from './models';

export type RemoveVideoMattingModelOptions = {
	model: VideoMattingModel;
};

export const removeVideoMattingModel = async ({
	model,
}: RemoveVideoMattingModelOptions): Promise<void> => {
	const modelInfo = getVideoMattingModelInfo(model);
	await disposeVideoMattingModel({model});
	const {ModelRegistry} = await import('@huggingface/transformers');
	await ModelRegistry.clear_pipeline_cache(
		'background-removal',
		getHostedVideoMattingModelId(model),
		getVideoMattingModelOptions(modelInfo),
	);
};
