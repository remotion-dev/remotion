import {
	afterAll,
	afterEach,
	beforeAll,
	expect,
	mock,
	spyOn,
	test,
} from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {
	LambdaClientInternals,
	OutputFileAccessDeniedError,
	ServerlessRoutines,
	type OverallRenderProgress,
	type RenderMetadata,
	type ServerlessPayloads,
} from '@remotion/lambda-client';
import {RenderInternals} from '@remotion/renderer';
import {VERSION} from 'remotion/version';
import * as headFileModule from '../../../../lambda-client/src/head-file';
import * as readFileModule from '../../../../lambda-client/src/read-file';
import * as writeFileModule from '../../../../lambda-client/src/write-file';
import * as cleanupPropsModule from '../../functions/cleanup-props';
import * as browserInstance from '../../functions/get-browser-instance';
import {launchHandler} from '../../functions/handlers/launch';
import {progressHandler} from '../../functions/handlers/progress';
import * as currentFunctionName from '../../functions/helpers/get-current-function-name';
import * as currentMemorySize from '../../functions/helpers/get-current-memory-size';
import * as currentRegion from '../../functions/helpers/get-current-region';
import * as directRenderer from '../../functions/render-with-single-function';

// The real implementation is needed to produce normalized storage errors.
const realHeadFile = headFileModule.lambdaHeadFileImplementation;

const region = 'us-east-1';
const renderId = 'output-access-test';
const bucketName = 'render-bucket';
const destination = 'output-bucket';
const captionTrack = {
	fps: 30,
	durationInFrames: 20,
	captions: [],
	boundaries: {start: [], end: []},
};
const params: ServerlessPayloads['launch'] = {
	type: ServerlessRoutines.launch,
	output: {type: 'media'},
	composition: 'comp',
	serveUrl: 'https://example.com',
	bucketName,
	renderId,
	codec: 'h264',
	audioCodec: null,
	imageFormat: 'png',
	inputProps: {type: 'payload', payload: '{}'},
	outName: {bucketName: destination},
	separateAudioTo: null,
	concurrency: 1,
	chunks: null,
	framesPerFunction: null,
	concurrencyPerFunction: 1,
	frameRange: null,
	everyNthFrame: 1,
	scale: 1,
	privacy: 'no-acl',
	logLevel: 'error',
	timeoutInMilliseconds: 30000,
	overwrite: false,
	muted: true,
	enableCancellation: false,
	rendererFunctionName: null,
	crf: null,
	envVariables: {},
	pixelFormat: null,
	proResProfile: null,
	x264Preset: null,
	gopSize: null,
	proResBitsPerMacroblock: null,
	disableSharedMemoryCapture: false,
	jpegQuality: 80,
	maxRetries: 0,
	chromiumOptions: {},
	numberOfGifLoops: null,
	downloadBehavior: {type: 'play-in-browser'},
	audioBitrate: null,
	videoBitrate: null,
	encodingMaxRate: null,
	encodingBufferSize: null,
	webhook: null,
	forceHeight: null,
	forceWidth: null,
	forceFps: null,
	forceDurationInFrames: null,
	offthreadVideoCacheSizeInBytes: null,
	offthreadVideoThreads: null,
	preferredEffectBackend: 'auto',
	mediaCacheSizeInBytes: null,
	deleteAfter: null,
	colorSpace: null,
	preferLossless: false,
	forcePathStyle: false,
	metadata: null,
	licenseKey: null,
	storageClass: null,
	isProduction: false,
	sampleRate: 48000,
};

const runtimeSpies: {mockRestore: () => void}[] = [];
const fixtureSpies: {mockRestore: () => void}[] = [];

beforeAll(() => {
	runtimeSpies.push(
		spyOn(currentRegion, 'getCurrentRegionInFunction').mockReturnValue(region),
		spyOn(currentMemorySize, 'getCurrentMemorySizeInMb').mockReturnValue(2048),
		spyOn(currentFunctionName, 'getCurrentFunctionName').mockReturnValue(
			'render-worker',
		),
		spyOn(browserInstance, 'getBrowserInstance').mockImplementation(() =>
			Promise.resolve({instance: {}} as never),
		),
		spyOn(browserInstance, 'forgetBrowserEventLoop').mockImplementation(
			() => undefined,
		),
	);
});

afterAll(() => {
	runtimeSpies.splice(0).forEach((spy) => spy.mockRestore());
});

afterEach(() => {
	fixtureSpies.splice(0).forEach((spy) => spy.mockRestore());
});

const makeFixture = (headError: unknown) => {
	let storedProgress: OverallRenderProgress | null = null;
	let output: Buffer | null = null;
	const conflict = new Error('Output already exists');
	const writeFileIfNotExists = mock(async ({body}: {body: unknown}) => {
		if (output !== null) {
			throw conflict;
		}

		const chunks: Uint8Array[] = [];
		for await (const chunk of body as Readable) {
			chunks.push(Uint8Array.from(chunk));
		}

		output = Buffer.concat(chunks);
	});
	const headFile = mock(() => Promise.reject(headError));
	const writeFile = mock(
		async ({body, bucketName: target}: {body: unknown; bucketName: string}) => {
			if (target === destination) {
				const chunks: Uint8Array[] = [];
				for await (const chunk of body as Readable) {
					chunks.push(Uint8Array.from(chunk));
				}

				output = Buffer.concat(chunks);
				return;
			}

			storedProgress = JSON.parse(body as string);
		},
	);
	fixtureSpies.splice(0).forEach((spy) => spy.mockRestore());
	fixtureSpies.push(
		spyOn(headFileModule, 'lambdaHeadFileImplementation').mockImplementation(
			headFile,
		),
		spyOn(writeFileModule, 'lambdaWriteFileImplementation').mockImplementation(
			writeFile,
		),
		spyOn(
			writeFileModule,
			'lambdaWriteFileIfNotExistsImplementation',
		).mockImplementation(writeFileIfNotExists),
		spyOn(writeFileModule, 'supportsConditionalOutput').mockImplementation(
			() => true,
		),
		spyOn(readFileModule, 'lambdaReadFileImplementation').mockImplementation(
			() =>
				Promise.resolve(
					Readable.from([Buffer.from(JSON.stringify(storedProgress))]),
				),
		),
	);
	return {
		headFile,
		writeFile,
		writeFileIfNotExists,
		conflict,
		getOutput: () => output,
		getProgress: () => storedProgress!,
		setProgress: (progress: OverallRenderProgress) => {
			storedProgress = progress;
		},
	};
};

const getBundledHeadError = async (httpStatusCode: number) => {
	const previousFlag = process.env.REMOTION_SKIP_AWS_CREDENTIALS_CHECK;
	process.env.REMOTION_SKIP_AWS_CREDENTIALS_CHECK = '1';
	const input = {
		region,
		customCredentials: null,
		forcePathStyle: false,
		requestHandler: null,
	} as const;
	const client = LambdaClientInternals.getS3Client(input);
	const sdkError = Object.assign(new Error('Storage request failed'), {
		$metadata: {httpStatusCode},
	});
	const send = spyOn(client, 'send').mockImplementation(() =>
		Promise.reject(sdkError),
	);
	try {
		await realHeadFile({
			...input,
			bucketName: destination,
			key: 'output.mp4',
		});
		throw new Error('Expected HEAD to reject');
	} catch (err) {
		expect(send).toHaveBeenCalledTimes(1);
		if (httpStatusCode === 403) {
			expect((err as Error).cause).toBe(sdkError);
		} else {
			expect(err).toBe(sdkError);
		}

		return err;
	} finally {
		send.mockRestore();
		if (previousFlag === undefined) {
			delete process.env.REMOTION_SKIP_AWS_CREDENTIALS_CHECK;
		} else {
			process.env.REMOTION_SKIP_AWS_CREDENTIALS_CHECK = previousFlag;
		}
	}
};

const invokeLaunch = (
	_fixture: ReturnType<typeof makeFixture>,
	overwrite = false,
) =>
	launchHandler({
		onProgress: null,
		params: {...params, overwrite},
		options: {
			expectedBucketOwner: null,
			getRemainingTimeInMillis: () => 120000,
			requestContext: {
				requestId: 'test',
				expectedBucketOwner: null,
				getRemainingTimeInMillis: () => 120000,
			},
		},
	});

const completedProgress = (): OverallRenderProgress => {
	const startedDate = Date.now() - 30000;
	const renderMetadata: RenderMetadata = {
		type: 'video',
		imageFormat: 'png',
		muted: true,
		codec: 'h264',
		frameRange: [0, 19],
		everyNthFrame: 1,
		siteId: params.serveUrl,
		startedDate,
		totalChunks: 1,
		estimatedTotalLambdaInvokations: 2,
		estimatedRenderLambdaInvokations: 1,
		compositionId: 'comp',
		audioCodec: null,
		inputProps: params.inputProps,
		framesPerLambda: 20,
		chunks: null,
		memorySizeInMb: 2048,
		functionName: 'render-worker',
		rendererFunctionName: 'render-worker',
		lambdaVersion: VERSION,
		region,
		renderId,
		outName: params.outName!,
		separateAudioTo: null,
		outputFileIsConditional: true,
		separateAudioOutputFileIsConditional: null,
		privacy: 'no-acl',
		deleteAfter: null,
		numberOfGifLoops: null,
		audioBitrate: null,
		downloadBehavior: params.downloadBehavior,
		metadata: null,
		dimensions: {width: 100, height: 100},
		scale: 1,
	};
	return {
		cancellationEnabled: false,
		chunks: [0],
		framesRendered: 20,
		framesEncoded: 20,
		framesUploaded: 0,
		uploadedSizeInBytes: 0,
		combinedFrames: 20,
		timeToCombine: 100,
		timeToEncode: 100,
		lambdasInvoked: 1,
		rendererMemorySizeInMb: 2048,
		retries: [],
		postRenderData: null,
		captionTrack,
		separateAudio: null,
		timings: [{chunk: 0, start: startedDate, rendered: startedDate + 100}],
		renderMetadata,
		errors: [],
		fatalErrorTimestamp: null,
		timeToRenderFrames: 100,
		timeoutTimestamp: startedDate + 120000,
		functionLaunched: startedDate,
		serveUrlOpened: startedDate + 1,
		compositionValidated: startedDate + 2,
		receivedArtifact: [],
	};
};

const invokeProgress = (_fixture: ReturnType<typeof makeFixture>) =>
	progressHandler({
		params: {
			type: ServerlessRoutines.status,
			captionTrackOffset: undefined,
			bucketName,
			renderId,
			version: VERSION,
			logLevel: 'error',
			forcePathStyle: false,
			s3OutputProvider: null,
		},
		options: {
			expectedBucketOwner: null,
			retriesRemaining: 0,
		},
	});

test.each([
	['normalized', 'conditional'],
	['constructed', 'conditional'],
	['normalized', 'rejected'],
	['constructed', 'rejected'],
	['normalized', 'overwrite'],
	['constructed', 'overwrite'],
] as const)(
	'packaged launch accepts %s access errors with %s output',
	async (copy, output) => {
		const error =
			copy === 'normalized'
				? await getBundledHeadError(403)
				: new OutputFileAccessDeniedError('Denied');
		expect(error).toBeInstanceOf(OutputFileAccessDeniedError);

		const fixture = makeFixture(error);
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'output-access-'));
		const timers: ReturnType<typeof setTimeout>[] = [];
		const originalTimeout = globalThis.setTimeout;
		const timeout = spyOn(globalThis, 'setTimeout').mockImplementation(((
			...args: Parameters<typeof setTimeout>
		) => {
			const timer = originalTimeout(...args);
			timers.push(timer);
			return timer;
		}) as typeof setTimeout);
		const select = spyOn(
			RenderInternals,
			'internalSelectComposition',
		).mockResolvedValue({
			metadata: {
				id: 'comp',
				width: 100,
				height: 100,
				fps: 30,
				durationInFrames: 20,
				props: {},
			},
		} as never);
		// Replace only the picture renderer. The packaged launch preflight,
		// metadata, finishRender and conditional upload selection stay real.
		const render = spyOn(
			directRenderer,
			'renderWithSingleFunction',
		).mockImplementation(
			({
				overallProgress,
			}: {
				overallProgress: {
					setFrames: (input: {
						index: number;
						rendered: number;
						encoded: number;
					}) => void;
					addChunkCompleted: (
						chunk: number,
						start: number,
						rendered: number,
					) => void;
					setCombinedFrames: (frames: number) => void;
				};
			}) => {
				const file = path.join(root, 'output.mp4');
				fs.writeFileSync(file, 'rendered output');
				overallProgress.setFrames({index: 0, rendered: 20, encoded: 20});
				overallProgress.addChunkCompleted(0, Date.now(), Date.now());
				overallProgress.setCombinedFrames(20);
				return Promise.resolve({
					outputFile: file,
					captionTrack,
					separateAudioFile: null,
					cleanup: () => Promise.resolve(),
				});
			},
		);
		try {
			if (output === 'overwrite') {
				await invokeLaunch(fixture, true);
				expect(fixture.headFile).not.toHaveBeenCalled();
				expect(fixture.writeFileIfNotExists).not.toHaveBeenCalled();
				expect(fixture.getOutput()!.toString()).toBe('rendered output');
				return;
			}

			if (output === 'conditional') {
				await invokeLaunch(fixture);
				expect(fixture.writeFileIfNotExists).toHaveBeenCalledWith(
					expect.objectContaining({
						bucketName: destination,
						key: `renders/${renderId}/out.mp4`,
					}),
				);
				expect(fixture.getOutput()!.toString()).toBe('rendered output');
				expect(fixture.getProgress().postRenderData).not.toBeNull();
				expect(
					fixture.getProgress().renderMetadata!.outputFileIsConditional,
				).toBe(true);
				await expect(invokeLaunch(fixture)).rejects.toBe(fixture.conflict);
				expect(fixture.writeFileIfNotExists).toHaveBeenCalledTimes(2);
				expect(fixture.getOutput()!.toString()).toBe('rendered output');
				expect(
					fixture.writeFile.mock.calls.every(
						([input]) => input.bucketName === bucketName,
					),
				).toBe(true);
				return;
			}

			// Destinations without conditional uploads keep denied reads fatal.
			const unsupported = makeFixture(error);
			fixtureSpies.push(
				spyOn(writeFileModule, 'supportsConditionalOutput').mockImplementation(
					() => false,
				),
			);
			await expect(invokeLaunch(unsupported)).rejects.toBe(error);
			expect(unsupported.writeFileIfNotExists).not.toHaveBeenCalled();

			for (const unrelated of [
				await getBundledHeadError(500),
				Object.assign(new Error('Denied'), {
					name: 'OutputFileAccessDeniedError',
				}),
				Object.assign(new Error('Unnormalized denial'), {
					$metadata: {httpStatusCode: 403},
				}),
			]) {
				const failed = makeFixture(unrelated);
				await expect(invokeLaunch(failed)).rejects.toBe(unrelated);
				expect(failed.writeFileIfNotExists).not.toHaveBeenCalled();
			}

			const existing = makeFixture(error);
			existing.headFile.mockImplementation(
				() => Promise.resolve({ContentLength: 10}) as never,
			);
			await expect(invokeLaunch(existing)).rejects.toThrow('already exists');
			expect(existing.writeFileIfNotExists).not.toHaveBeenCalled();
		} finally {
			select.mockRestore();
			render.mockRestore();
			timeout.mockRestore();
			timers.forEach(clearTimeout);
			fs.rmSync(root, {recursive: true, force: true});
		}
	},
);

test.each(['normalized', 'constructed'] as const)(
	'packaged status falls back for %s access errors, including timed out recovery',
	async (copy) => {
		const fixture = makeFixture(
			copy === 'normalized'
				? await getBundledHeadError(403)
				: new OutputFileAccessDeniedError('Denied'),
		);
		for (const timeout of [120000, 1000]) {
			const progress = completedProgress();
			progress.timeoutTimestamp = progress.functionLaunched + timeout;
			fixture.setProgress(progress);
			const result = await invokeProgress(fixture);
			expect(result.done).toBe(false);
			expect(result.outputFile).toBeNull();
			expect(result.framesRendered).toBe(20);
			expect(result.fatalErrorEncountered).toBe(timeout === 1000);
		}

		expect(fixture.headFile).toHaveBeenCalledTimes(2);
	},
);

test('packaged status preserves unrelated storage failures and name-only lookalikes', async () => {
	for (const error of [
		await getBundledHeadError(500),
		Object.assign(new Error('Denied'), {name: 'OutputFileAccessDeniedError'}),
		{$metadata: {httpStatusCode: 403}},
	]) {
		const fixture = makeFixture(error);
		fixture.setProgress(completedProgress());
		await expect(invokeProgress(fixture)).rejects.toBe(error);
	}
});

test('launch cleans up the serialized props when it is about to time out', async () => {
	makeFixture(new Error('Not called with overwrite'));
	const cleanup = spyOn(cleanupPropsModule, 'cleanupProps').mockResolvedValue([
		0, 0,
	]);
	const select = spyOn(
		RenderInternals,
		'internalSelectComposition',
	).mockResolvedValue({
		metadata: {
			id: 'comp',
			width: 100,
			height: 100,
			fps: 30,
			durationInFrames: 20,
			props: {},
		},
	} as never);
	const render = spyOn(
		directRenderer,
		'renderWithSingleFunction',
	).mockImplementation(() => new Promise(() => undefined) as never);
	try {
		launchHandler({
			onProgress: null,
			params: {...params, overwrite: true},
			options: {
				expectedBucketOwner: null,
				getRemainingTimeInMillis: () => 0,
				requestContext: {
					requestId: 'test',
					expectedBucketOwner: null,
					getRemainingTimeInMillis: () => 0,
				},
			},
		});
		const start = Date.now();
		while (cleanup.mock.calls.length === 0 && Date.now() - start < 3000) {
			await new Promise((resolve) => {
				setTimeout(resolve, 50);
			});
		}

		expect(render).toHaveBeenCalledTimes(1);
		expect(cleanup).toHaveBeenCalledTimes(1);
	} finally {
		cleanup.mockRestore();
		select.mockRestore();
		render.mockRestore();
	}
});
