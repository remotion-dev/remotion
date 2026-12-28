import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {getPlatform} from '../../browser/BrowserFetcher';
import {ensureBrowser} from '../../ensure-browser';

const resultPath = process.argv[2];
const CUSTOM_VERSION = '0.0.0-invalid-zip';
const invalidArchive = Buffer.from('this is not a zip archive');

const writeResult = (result: unknown) => {
	if (!resultPath) {
		throw new Error('Expected a result path');
	}

	fs.writeFileSync(resultPath, JSON.stringify(result));
};

const main = async () => {
	if (!resultPath) {
		throw new Error('Expected a result path');
	}

	const originalCwd = process.cwd();
	const projectDir = fs.realpathSync(
		fs.mkdtempSync(path.join(os.tmpdir(), 'remotion-ensure-browser-fail-')),
	);
	fs.writeFileSync(path.join(projectDir, 'package.json'), '{}');
	process.chdir(projectDir);

	const unhandledRejections: string[] = [];
	process.on('unhandledRejection', (reason) => {
		unhandledRejections.push(
			reason instanceof Error ? reason.message : String(reason),
		);
	});

	const server = http.createServer((_, res) => {
		res.writeHead(200, {'content-length': invalidArchive.length});
		res.end(invalidArchive);
	});
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve);
	});
	const {port} = server.address() as {port: number};

	const originalHttpsGet = https.get;
	https.get = ((_url: string, options: http.RequestOptions, callback) => {
		return http.get(`http://127.0.0.1:${port}/`, options, callback);
	}) as typeof https.get;

	const platform = getPlatform();
	const archivePath = path.join(
		projectDir,
		'node_modules/.remotion/chrome-headless-shell',
		CUSTOM_VERSION,
		`chrome-headless-shell-${platform}.zip`,
	);

	let caughtMessage: string | null = null;
	try {
		await ensureBrowser({
			logLevel: 'error',
			onBrowserDownload: () => ({
				version: CUSTOM_VERSION,
				onProgress: () => undefined,
			}),
		});
	} catch (err) {
		caughtMessage = err instanceof Error ? err.message : String(err);
	}

	await new Promise<void>((resolve) => {
		setTimeout(resolve, 50);
	});

	https.get = originalHttpsGet;
	server.close();
	process.chdir(originalCwd);

	writeResult({
		caughtMessage,
		unhandledRejections,
		archiveExistsAfter: fs.existsSync(archivePath),
		downloadFolderExists: fs.existsSync(path.dirname(archivePath)),
	});

	fs.rmSync(projectDir, {recursive: true, force: true});
};

main().catch((err) => {
	writeResult({
		workerError: err instanceof Error ? err.message : String(err),
	});
	process.exit(1);
});
