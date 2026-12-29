import {expect, spyOn, test} from 'bun:test';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ServerlessRoutines} from '@remotion/lambda-client';
import {VERSION} from 'remotion/version';
import * as readFile from '../../../../lambda-client/src/read-file';
import {routine} from '../../functions';
import * as currentFunctionName from '../../functions/helpers/get-current-function-name';
import * as currentMemorySize from '../../functions/helpers/get-current-memory-size';
import * as currentRegion from '../../functions/helpers/get-current-region';
import {ResponseStream} from '../../functions/streaming/response-stream';

test('Lambda context is normalized while preserving storage ownership', async () => {
	const previousFlag = process.env.__RESERVED_IS_INSIDE_REMOTION_LAMBDA;
	const fixture = fs.mkdtempSync(join(tmpdir(), 'remotion-lambda-routine-'));
	const scratch = join(fixture, 'scratch');
	const outside = join(fixture, 'outside');
	const region = spyOn(
		currentRegion,
		'getCurrentRegionInFunction',
	).mockReturnValue('us-east-1');
	const memory = spyOn(
		currentMemorySize,
		'getCurrentMemorySizeInMb',
	).mockReturnValue(2048);
	const name = spyOn(
		currentFunctionName,
		'getCurrentFunctionName',
	).mockReturnValue('render-worker');
	const storageError = new Error('Storage unavailable');
	const read = spyOn(
		readFile,
		'lambdaReadFileImplementation',
	).mockRejectedValue(storageError);
	const context = {
		awsRequestId: 'request-id',
		invokedFunctionArn:
			'arn:aws:lambda:us-east-1:123456789012:function:render-worker',
		getRemainingTimeInMillis: () => 120_000,
	};

	try {
		fs.mkdirSync(scratch);
		fs.mkdirSync(outside);
		fs.writeFileSync(join(outside, 'sentinel'), 'keep');
		fs.symlinkSync(outside, join(scratch, 'link'), 'junction');
		fs.writeFileSync(join(scratch, 'old-render'), 'remove');
		const infoStream = new ResponseStream();
		await routine(
			{type: ServerlessRoutines.info, logLevel: 'error'},
			infoStream,
			context,
			scratch,
		);
		expect(JSON.parse(infoStream.getBufferedData().toString())).toEqual({
			type: 'success',
			version: VERSION,
		});
		expect(infoStream.writableEnded).toBe(true);
		expect(fs.readdirSync(scratch)).toEqual([]);
		expect(fs.readFileSync(join(outside, 'sentinel'), 'utf8')).toBe('keep');
		expect(process.env.__RESERVED_IS_INSIDE_REMOTION_LAMBDA).toBe(previousFlag);

		await expect(
			routine(
				{
					type: ServerlessRoutines.status,
					captionTrackOffset: undefined,
					version: VERSION,
					logLevel: 'error',
					bucketName: 'render-storage',
					renderId: 'render-id',
					forcePathStyle: false,
					s3OutputProvider: null,
				},
				new ResponseStream(),
				context,
				null,
			),
		).rejects.toBe(storageError);
		expect(read).toHaveBeenCalledWith(
			expect.objectContaining({
				expectedBucketOwner: '123456789012',
				bucketName: 'render-storage',
				key: 'renders/render-id/progress.json',
			}),
		);
	} finally {
		region.mockRestore();
		memory.mockRestore();
		name.mockRestore();
		read.mockRestore();
		fs.rmSync(fixture, {recursive: true, force: true});
	}
});

test('buffered routines serialize exceptions and end the response', async () => {
	const previousFlag = process.env.__RESERVED_IS_INSIDE_REMOTION_LAMBDA;
	for (const type of [
		ServerlessRoutines.info,
		ServerlessRoutines.start,
		ServerlessRoutines.compositions,
	]) {
		const responseStream = new ResponseStream();

		await routine(
			{
				type,
				version: VERSION,
				logLevel: 'error',
			} as never,
			responseStream,
			{
				awsRequestId: 'request-id',
				invokedFunctionArn: '',
				getRemainingTimeInMillis: () => 120_000,
			},
			null,
		);

		expect(responseStream.writableEnded).toBe(true);
		const response = JSON.parse(
			new TextDecoder().decode(responseStream.getBufferedData()),
		) as {
			type: string;
			message: string;
			stack: string;
		};
		expect(response).toMatchObject({
			type: 'error',
			message:
				'Lambda function unexpectedly does not have context.invokedFunctionArn',
		});
		expect(response.stack).toContain(
			'Error: Lambda function unexpectedly does not have context.invokedFunctionArn',
		);
	}

	expect(process.env.__RESERVED_IS_INSIDE_REMOTION_LAMBDA).toBe(previousFlag);
});
