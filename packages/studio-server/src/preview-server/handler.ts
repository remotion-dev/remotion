import type {IncomingMessage, ServerResponse} from 'node:http';
import type {
	DefaultCodingAgent,
	DefaultEditor,
	LogLevel,
} from '@remotion/renderer';
import type {ApiHandler, QueueMethods} from './api-types';
import {parseRequestBody} from './parse-body';
import {
	parseSourceMutationGuard,
	withSourceMutationGuard,
} from './source-mutation-guard';
import {validateSameOrigin} from './validate-same-origin';

export const handleRequest = async <Req, Res>({
	remotionRoot,
	request,
	response,
	entryPoint,
	handler,
	logLevel,
	methods,
	binariesDirectory,
	publicDir,
	configFile,
	getDefaultCodingAgent,
	getDefaultEditor,
}: {
	remotionRoot: string;
	publicDir: string;
	request: IncomingMessage;
	response: ServerResponse;
	entryPoint: string;
	binariesDirectory: string | null;
	configFile: string | null;
	getDefaultCodingAgent: () => DefaultCodingAgent | null;
	getDefaultEditor: () => DefaultEditor | null;
	handler: ApiHandler<Req, Res>;
	logLevel: LogLevel;
	methods: QueueMethods;
}) => {
	if (request.method === 'OPTIONS') {
		response.statusCode = 200;
		response.end();
		return;
	}

	validateSameOrigin(request);

	response.setHeader('content-type', 'application/json');
	response.writeHead(200);

	try {
		const body = (await parseRequestBody(request, {maxBytes: null})) as Req;

		const guard = parseSourceMutationGuard(
			request.headers['x-remotion-source-revision'],
			remotionRoot,
		);
		const header = request.headers['x-remotion-history-client'];
		const [clientId, revision] =
			typeof header === 'string' ? header.split('/') : [];
		const history = clientId
			? {
					clientId,
					revision: Number.isSafeInteger(Number(revision))
						? Number(revision)
						: null,
					changed: false,
				}
			: null;
		const outputData = await withSourceMutationGuard(
			guard,
			() =>
				handler({
					entryPoint,
					remotionRoot,
					request,
					response,
					input: body,
					logLevel,
					methods,
					binariesDirectory,
					publicDir,
					configFile,
					getDefaultCodingAgent,
					getDefaultEditor,
				}),
			history,
		);

		response.end(
			JSON.stringify({
				success: true,
				data: outputData,
				...(history && {didChangeHistory: history.changed}),
			}),
		);
	} catch (err) {
		response.end(
			JSON.stringify({
				success: false,
				error: (err as Error).message,
			}),
		);
	}
};
