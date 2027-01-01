import {expect, test} from 'bun:test';
import {getHostRoutes} from './get-host-routes';

test.each(['remotion.dev', 'www.remotion.dev'])(
	'%s proxies MCP and discovery to Pro on the requested origin',
	(hostname) => {
		for (const path of [
			'/mcp',
			'/.well-known/oauth-protected-resource/mcp',
			'/.well-known/oauth-authorization-server',
		]) {
			const routes = getHostRoutes(hostname).filter((route) =>
				new RegExp(route.src).test(path),
			);
			const method = path === '/mcp' ? 'POST' : 'GET';
			expect(
				routes.some(
					(route) =>
						route.status && (!route.methods || route.methods.includes(method)),
				),
			).toBe(false);
			const rewrite = routes.find((route) => route.dest);
			expect(rewrite?.dest?.split('?')[0]).toBe(
				`https://www.remotion.pro${path}`,
			);
			expect(rewrite?.transforms).toContainEqual({
				type: 'request.headers',
				op: 'set',
				target: {key: 'x-remotion-public-origin'},
				args: `https://${hostname}`,
			});
			expect(
				routes.some(
					(route) => route.headers?.['Cache-Control'] === 'private, no-store',
				),
			).toBe(true);
		}
	},
);

test.each(['/', '/docs', '/mcp-client', '/mcp/other', '/api/mcp/oauth/token'])(
	'the apex still redirects %s to the canonical website',
	(path) => {
		const redirect = getHostRoutes('remotion.dev').find(
			(route) => route.status && new RegExp(route.src).test(path),
		);
		expect(redirect?.status).toBe(308);
		expect(
			path.replace(new RegExp(redirect!.src), redirect!.headers!.Location),
		).toBe(`https://www.remotion.dev${path}`);
	},
);
