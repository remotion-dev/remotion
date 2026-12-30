import {afterEach, beforeEach, expect, spyOn, test} from 'bun:test';
// eslint-disable-next-line no-restricted-imports
import {CliInternals} from '@remotion/cli';
import * as lambdaClient from '@remotion/lambda-client';
import type {LogLevel} from '@remotion/renderer';
import {NoReactInternals} from 'remotion/no-react';
import type {LambdaCommandLine} from '../../cli/args';
import {lambdaCliMetadata} from '../../cli/cli-metadata';
import {LambdaInternals} from '../../internals';
import {fakeAws, fakeAwsDefaults, useFakeAws} from '../mocks/fake-aws';
import {
	clearMockCreateFunctionCalls,
	getMockCreateFunctionCalls,
} from '../mocks/mock-create-function';
import {resetMockStore} from '../mocks/mock-store';
import {doAfter, doBefore, getProcessWriteOutput} from './console-hooks';

useFakeAws();

const runLambdaCommand = (args: string[], logLevel: LogLevel = 'info') => {
	const commandLine = CliInternals.parseCommandFlags<LambdaCommandLine>(
		['lambda', ...args],
		lambdaCliMetadata,
	);
	if (!commandLine) {
		throw new Error('Lambda command was not recognized');
	}

	return LambdaInternals.executeCommand(
		commandLine._.slice(1),
		process.cwd(),
		logLevel,
		commandLine,
	);
};

beforeEach(() => {
	doBefore();
});

afterEach(() => {
	doAfter();
});

test('Deploy, list and delete a named function in a selected region', async () => {
	using deleteFunction = spyOn(
		lambdaClient,
		'deleteFunction',
	).mockImplementation(fakeAwsDefaults.deleteFunction);
	await runLambdaCommand(
		[
			'functions',
			'--function-name',
			'ls',
			'deploy',
			'--region',
			'eu-west-1',
			'--memory=3072',
			'--timeout=42',
		],
		'verbose',
	);
	expect(getProcessWriteOutput()).toContain('Deployed as ls');
	expect(fakeAws().createFunction).toHaveBeenCalledWith(
		expect.objectContaining({
			functionName: 'ls',
			region: 'eu-west-1',
			memorySizeInMb: 3072,
			timeoutInSeconds: 42,
		}),
	);

	await runLambdaCommand([
		'--region=eu-west-1',
		'functions',
		'ls',
		'--compatible-only',
		'-q',
	]);
	expect(getProcessWriteOutput().split('\n').at(-1)).toBe('ls');

	await runLambdaCommand([
		'functions',
		'-y',
		'rm',
		'--region=eu-west-1',
		...(NoReactInternals.ENABLE_V5_BREAKING_CHANGES
			? []
			: ['--muted', 'ignored-value']),
		'--',
		'ls',
	]);
	expect(deleteFunction).toHaveBeenCalledWith({
		functionName: 'ls',
		region: 'eu-west-1',
	});
	expect(deleteFunction).toHaveBeenCalledTimes(1);

	await runLambdaCommand(['functions', 'ls', '--region=eu-west-1', '--quiet']);
	expect(getProcessWriteOutput().split('\n').at(-1)).toBe('()');
});

test('Deploy function and list it', async () => {
	await runLambdaCommand(['functions', 'deploy']);
	await runLambdaCommand(['functions', 'ls']);
	expect(getProcessWriteOutput()).toContain('Getting functions...');
	expect(getProcessWriteOutput()).toContain('Memory (MB)');
	expect(getProcessWriteOutput()).toMatch(/remotion-render-(.*)\s+2048\s+120/g);
});

test('Deploy function and it already exists should fail', async () => {
	await runLambdaCommand(['functions', 'deploy']);
	await runLambdaCommand(['functions', 'deploy']);

	expect(getProcessWriteOutput()).toMatch(/Already exists as remotion-render/);
});

test('Deploy function with custom Layer ARNs', async () => {
	clearMockCreateFunctionCalls();
	await runLambdaCommand([
		'functions',
		'deploy',
		'--custom-layer-arns',
		'arn:aws:lambda:us-east-1:123456789012:layer:chromium:1, arn:aws:lambda:us-east-1:123456789012:layer:fonts:2',
	]);

	expect(getMockCreateFunctionCalls().at(-1)?.customLayerArns).toEqual([
		'arn:aws:lambda:us-east-1:123456789012:layer:chromium:1',
		'arn:aws:lambda:us-east-1:123456789012:layer:fonts:2',
	]);
	expect(getProcessWriteOutput()).toContain('Custom Layers = 2');
	expect(getProcessWriteOutput()).not.toContain('123456789012');
});

test('If no functions are there and is quiet, should return "()"', async () => {
	await runLambdaCommand(['functions', 'ls', '-q']);
	expect(getProcessWriteOutput()).toBe('()');
});

test('Should handle functions rm called with no functions', async () => {
	await runLambdaCommand(['functions', 'rm', '()']);
	expect(getProcessWriteOutput()).toBe('No functions to remove.');
});

test('Passes still options and numeric-looking composition and function names to Lambda', async () => {
	fakeAws().callFunctionStreaming.mockImplementation(
		({receivedStreamingPayload}) => {
			receivedStreamingPayload({
				successType: 'success',
				message: {
					type: 'still-rendered',
					payload: {
						type: 'success',
						output: 'https://example.com/frame.jpg',
						outKey: 'frame.jpg',
						size: 1024,
						sizeInBytes: 1024,
						bucketName: 'bucket',
						estimatedPrice: lambdaClient.LambdaClientInternals.formatCostsInfo(
							0,
							'USD',
						),
						renderId: 'still-render-id',
						receivedArtifacts: [],
					},
				},
			});
			return Promise.resolve();
		},
	);

	await runLambdaCommand([
		'still',
		'--region',
		'eu-west-1',
		'--function-name',
		'0007',
		'--frame=12',
		'--timeout=42000',
		'--privacy=private',
		'--image-format=jpeg',
		'--props={"title":"test"}',
		'--out-name=frame.jpg',
		'https://example.com',
		'001',
		...(NoReactInternals.ENABLE_V5_BREAKING_CHANGES
			? []
			: ['--unknown-output-dir', '.']),
	]);

	expect(fakeAws().callFunctionStreaming).toHaveBeenCalledWith(
		expect.objectContaining({
			functionName: '0007',
			region: 'eu-west-1',
			payload: expect.objectContaining({
				composition: '001',
				frame: 12,
				timeoutInMilliseconds: 42000,
				privacy: 'private',
				imageFormat: 'jpeg',
				outName: 'frame.jpg',
				inputProps: {type: 'payload', payload: '{"title":"test"}'},
			}),
		}),
	);
	expect(getProcessWriteOutput()).toContain('frame.jpg');
});

test('Uploads a named site with its requested privacy', async () => {
	fakeAws().bundleSite.mockResolvedValue('/path/to/bundle-1');
	try {
		await runLambdaCommand([
			'sites',
			'create',
			__filename,
			'--disable-git-source',
			'--site-name=003',
			'--region=eu-west-1',
			'--privacy=no-acl',
		]);
		expect(fakeAws().uploadDir).toHaveBeenCalledWith(
			expect.objectContaining({
				keyPrefix: 'sites/003',
				region: 'eu-west-1',
				privacy: 'no-acl',
			}),
		);
		expect(getProcessWriteOutput()).toContain('/sites/003/index.html');
	} finally {
		resetMockStore();
	}
});
