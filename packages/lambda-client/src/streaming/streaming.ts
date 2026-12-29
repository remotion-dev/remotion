import type {GetPayloadSink, PayloadSink} from '@remotion/streaming';
import {makeStreamPayloadMessage} from '@remotion/streaming';
import type {CaptionTrack} from 'remotion/no-react';
import type {RenderMediaOnLambdaOutput} from '../render-media-on-lambda';
import type {GenericRenderProgress} from '../render-progress';
import type {SerializedArtifact} from '../serialize-artifact';
import type {RenderStillFunctionResponsePayload} from '../types';
import type {FunctionErrorInfo} from '../write-error-to-storage';

const framesUploaded = 'frames-uploaded' as const;
const framesRendered = 'frames-rendered' as const;
const errorOccurred = 'error-occurred' as const;
const renderIdDetermined = 'render-id-determined' as const;
const videoChunkRendered = 'video-chunk-rendered' as const;
const audioChunkRendered = 'audio-chunk-rendered' as const;
const chunkComplete = 'chunk-complete' as const;
const stillRendered = 'still-rendered' as const;
const functionInvoked = 'lambda-invoked' as const;
const artifactEmitted = 'artifact-emitted' as const;

const messageTypes = {
	'1': {type: framesRendered},
	'2': {type: errorOccurred},
	'3': {type: renderIdDetermined},
	'4': {type: videoChunkRendered},
	'5': {type: audioChunkRendered},
	'6': {type: stillRendered},
	'7': {type: chunkComplete},
	'8': {type: functionInvoked},
	'9': {type: artifactEmitted},
	a: {type: framesUploaded},
	b: {type: 'render-started'},
	c: {type: 'render-progress'},
	d: {type: 'render-complete'},
	e: {type: 'render-failed'},
} as const;

export type MessageTypeId = keyof typeof messageTypes;
type MessageType = (typeof messageTypes)[MessageTypeId]['type'];

export const formatMap: {[key in MessageType]: 'json' | 'binary'} = {
	'render-started': 'json',
	'render-progress': 'json',
	'render-complete': 'json',
	'render-failed': 'json',
	[framesRendered]: 'json',
	[framesUploaded]: 'json',
	[errorOccurred]: 'json',
	[renderIdDetermined]: 'json',
	[videoChunkRendered]: 'binary',
	[audioChunkRendered]: 'binary',
	[stillRendered]: 'json',
	[chunkComplete]: 'json',
	[functionInvoked]: 'json',
	[artifactEmitted]: 'json',
};

export type StreamingPayload =
	| {type: 'render-started'; payload: RenderMediaOnLambdaOutput}
	| {
			type: 'render-progress' | 'render-complete';
			payload: GenericRenderProgress;
	  }
	| {
			type: 'render-failed';
			payload: {
				message: string;
				stack: string | null;
				progress: GenericRenderProgress | null;
			};
	  }
	| {
			type: typeof framesUploaded;
			payload: {uploaded: number; sizeInBytes: number};
	  }
	| {
			type: typeof framesRendered;
			payload: {
				rendered: number;
				encoded: number;
			};
	  }
	| {
			type: typeof videoChunkRendered;
			payload: Uint8Array;
	  }
	| {
			type: typeof audioChunkRendered;
			payload: Uint8Array;
	  }
	| {
			type: typeof errorOccurred;
			payload: {
				error: string;
				shouldRetry: boolean;
				errorInfo: FunctionErrorInfo;
			};
	  }
	| {
			type: typeof renderIdDetermined;
			payload: {
				renderId: string;
			};
	  }
	| {
			type: typeof stillRendered;
			payload: RenderStillFunctionResponsePayload;
	  }
	| {
			type: typeof chunkComplete;
			payload: {
				start: number;
				rendered: number;
				captionTrack: CaptionTrack | null;
			};
	  }
	| {
			type: typeof functionInvoked;
			payload: {
				attempt: number;
				memorySizeInMb: number;
			};
	  }
	| {
			type: typeof artifactEmitted;
			payload: {
				artifact: SerializedArtifact;
			};
	  };

export const messageTypeIdToMessageType = (
	messageTypeId: MessageTypeId,
): MessageType => {
	const types = messageTypes[messageTypeId];
	if (!types) {
		throw new Error(`Unknown message type id ${messageTypeId}`);
	}

	return types.type;
};

const messageTypeToMessageId = (messageType: MessageType): MessageTypeId => {
	const id = (Object.keys(messageTypes) as unknown as MessageTypeId[]).find(
		(key) => messageTypes[key].type === messageType,
	) as MessageTypeId;

	if (!id) {
		throw new Error(`Unknown message type ${messageType}`);
	}

	return id;
};

export type StreamingMessage = {
	successType: 'error' | 'success';
	message: StreamingPayload;
};

export type OnMessage = (options: StreamingMessage) => void;

export type BinaryMessageType =
	| typeof videoChunkRendered
	| typeof audioChunkRendered;

// If a sink is returned, the binary payload is streamed into it instead of
// being accumulated in memory. The corresponding message is then delivered
// with an empty payload after the sink has ended.
export type GetBinaryPayloadSink = (params: {
	messageType: BinaryMessageType;
	length: number;
}) => PayloadSink | null;

export const binaryPayloadSinkForStreamer = (
	getBinaryPayloadSink: GetBinaryPayloadSink,
): GetPayloadSink => {
	return (_statusType, nonce, length) => {
		const messageType = messageTypeIdToMessageType(nonce as MessageTypeId);
		if (formatMap[messageType] !== 'binary') {
			return null;
		}

		return getBinaryPayloadSink({
			messageType: messageType as BinaryMessageType,
			length,
		});
	};
};

export type OnStream = (payload: StreamingPayload) => Promise<void>;

export const makeStreamPayload = ({message}: {message: StreamingPayload}) => {
	const body =
		formatMap[message.type] === 'json'
			? new TextEncoder().encode(JSON.stringify(message.payload))
			: (message.payload as Uint8Array);

	return makeStreamPayloadMessage({
		body,
		nonce: messageTypeToMessageId(message.type),
		status: 0,
	});
};
