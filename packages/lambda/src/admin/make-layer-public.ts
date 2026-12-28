import {parseArgs} from 'node:util';
import type {Runtime} from '@aws-sdk/client-lambda';
import {
	AddLayerVersionPermissionCommand,
	PublishLayerVersionCommand,
} from '@aws-sdk/client-lambda';
import {GetCallerIdentityCommand} from '@aws-sdk/client-sts';
import {LambdaClientInternals, type AwsRegion} from '@remotion/lambda-client';
import binaries from '../../../lambda-binaries/binaries.json';
import {getRegions} from '../api/get-regions';
import {quit} from '../cli/helpers/quit';
import type {HostedLayers} from '../shared/hosted-layers';

const layerInfo: HostedLayers = {
	'ap-northeast-1': [],
	'ap-south-1': [],
	'ap-southeast-1': [],
	'ap-southeast-2': [],
	'eu-central-1': [],
	'eu-west-1': [],
	'eu-west-2': [],
	'us-east-1': [],
	'us-east-2': [],
	'us-west-2': [],
	'af-south-1': [],
	'ap-east-1': [],
	'ap-northeast-2': [],
	'ap-northeast-3': [],
	'ca-central-1': [],
	'eu-north-1': [],
	'eu-south-1': [],
	'eu-west-3': [],
	'sa-east-1': [],
	'us-west-1': [],
	'ap-southeast-4': [],
	'ap-southeast-5': [],
	'eu-central-2': [],
};

const getBucketName = (region: AwsRegion) => {
	return `remotionlambda-binaries-${region}`;
};

const makeLayerPublic = async () => {
	const runtimes: Runtime[] = ['nodejs24.x'];
	const layers = [
		'fonts',
		'chromium',
		'emoji-apple',
		'emoji-google',
		'cjk',
	] as const;

	const {values} = parseArgs({
		args: process.argv.slice(2),
		options: {
			region: {type: 'string'},
			skip: {type: 'string'},
		},
	});
	if (values.region !== undefined && values.skip !== undefined) {
		throw new Error('Specify either --region or --skip.');
	}

	const supported = getRegions().filter((region) => region in layerInfo);
	const skipRegions = values.skip?.split(',').map((r) => r.trim()) ?? [];
	for (const region of [values.region, ...skipRegions]) {
		if (region !== undefined && !supported.some((r) => r === region)) {
			throw new Error(
				`Remotion-hosted Layers are not supported in "${region}".`,
			);
		}
	}

	const regions = supported.filter((region) =>
		values.region === undefined
			? !skipRegions.includes(region)
			: region === values.region,
	);
	console.log(`Publishing layers in ${regions.join(', ')}`);

	const {Account} = await LambdaClientInternals.getStsClient(
		'eu-central-1',
		null,
	).send(new GetCallerIdentityCommand({}));
	if (Account !== '678892195805') {
		throw new Error(`Expected the Remotion AWS account, got ${Account}`);
	}

	for (const region of regions) {
		const hostedLayerRegion = region as keyof HostedLayers;
		const client = LambdaClientInternals.getLambdaClient(
			region,
			undefined,
			null,
		);
		for (const layer of layers) {
			const layerName = `remotion-binaries-${layer}-arm64`;
			const expected = binaries.layers[layer];
			const {Version, LayerArn, Content} = await client.send(
				new PublishLayerVersionCommand({
					Content: {
						S3Bucket: getBucketName(region),
						S3Key: `remotion-layer-${layer}-v${binaries.version}-arm64.zip`,
					},
					LayerName: layerName,
					LicenseInfo:
						layer === 'chromium'
							? `Chromium ${binaries.chromiumVersion}, compiled from source. Read Chromium License: https://chromium.googlesource.com/chromium/src/+/${binaries.sourceCommit}/LICENSE`
							: layer === 'emoji-apple'
								? 'Apple Emojis (https://github.com/samuelngs/apple-emoji-linux). For educational purposes only - Apple is a trademark of Apple Inc., registered in the U.S. and other countries.'
								: layer === 'emoji-google'
									? 'Google Emojis (https://github.com/googlefonts/noto-emoji)'
									: layer === 'cjk'
										? 'Noto Sans (Chinese, Japanese, Korean)'
										: 'Contains Noto Sans font. Read Noto Sans License: https://fonts.google.com/noto/specimen/Noto+Sans/about',
					CompatibleRuntimes: runtimes,
					CompatibleArchitectures: ['arm64'],
					Description: `Remotion Lambda binaries v${binaries.version}, ${layer === 'chromium' ? `Chromium ${binaries.chromiumVersion}` : layer}, SHA-256 ${expected.sha256}`,
				}),
			);
			if (!LayerArn || !Version) {
				throw new Error(`Missing ARN or version for ${layerName} in ${region}`);
			}

			if (
				Content?.CodeSize !== expected.size ||
				Content.CodeSha256 !==
					Buffer.from(expected.sha256, 'hex').toString('base64')
			) {
				throw new Error(`Checksum or size mismatch for ${LayerArn}:${Version}`);
			}

			await client.send(
				new AddLayerVersionPermissionCommand({
					Action: 'lambda:GetLayerVersion',
					LayerName: layerName,
					Principal: '*',
					VersionNumber: Version,
					StatementId: 'public-layer',
				}),
			);
			layerInfo[hostedLayerRegion].push({
				layerArn: LayerArn,
				version: Version,
			});
			console.log({LayerArn, Version});
		}
	}
};

makeLayerPublic()
	.then(() => {
		console.log('\n\n\n\n\n');
		console.log(JSON.stringify(layerInfo, null, 2));
	})
	.catch((err) => {
		console.log(err);
		quit(1);
	});
