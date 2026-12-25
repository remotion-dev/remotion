const {once} = require('node:events');
const {createServer} = require('node:http');
const {
	makeCancelSignal,
	openBrowser,
	renderStill,
} = require('../../../dist/index.js');

const [mode, signal] = process.argv.slice(2);

const main = async () => {
	let browser = null;
	const onSignal = async () => {
		await browser.close({silent: true});
		process.stdout.write('browser closed\n');
		process.exit(42);
	};

	if (mode === 'once') {
		process.once(signal, onSignal);
	}

	browser = await openBrowser('chrome', {logLevel: 'error'});

	if (mode === 'prepend-once') {
		process.prependOnceListener(signal, onSignal);
	}

	const {value} = await browser.runner.connection.send(
		'SystemInfo.getProcessInfo',
	);
	const chrome = value.processInfo.find((p) => p.type === 'browser');

	if (mode === 'cancel-still') {
		const {cancelSignal, cancel} = makeCancelSignal();
		process.on(signal, cancel);

		const server = createServer((req, res) => {
			if (req.url === '/index.html') {
				process.stdout.write(`ready ${chrome.id}\n`);
				return;
			}

			res.writeHead(404).end();
		});
		server.listen(0, '127.0.0.1');
		await once(server, 'listening');

		try {
			await renderStill({
				composition: {
					id: 'Hold',
					width: 640,
					height: 360,
					fps: 30,
					durationInFrames: 1,
				},
				serveUrl: `http://127.0.0.1:${server.address().port}`,
				puppeteerInstance: browser,
				cancelSignal,
			});
		} catch (err) {
			process.stdout.write(`caught: ${err.message}\n`);
		} finally {
			server.close();
			await browser.close({silent: true});
			process.stdout.write('browser closed\n');
		}

		return;
	}

	setInterval(() => undefined, 60_000);
	process.stdout.write(`ready ${chrome.id}\n`);
};

main();
