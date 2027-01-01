import type {StreamTargetChunk} from 'mediabunny';

let sessionId: string | null = null;

const getPrefix = () => {
	if (!sessionId) {
		sessionId = crypto.randomUUID();
	}

	return `__remotion_render:${sessionId}:`;
};

export const cleanupStaleOpfsFiles = async (): Promise<void> => {
	try {
		const root = await navigator.storage.getDirectory();
		for await (const [name] of root.entries()) {
			if (
				name.startsWith('__remotion_render:') &&
				!name.startsWith(getPrefix())
			) {
				await root.removeEntry(name);
			}
		}
	} catch {
		// Ignore, could already be closed
	}
};

export const createWebFsTarget = async () => {
	const directoryHandle = await navigator.storage.getDirectory();
	const filename = `${getPrefix()}${crypto.randomUUID()}`;

	const fileHandle = await directoryHandle.getFileHandle(filename, {
		create: true,
	});
	const remove = () => directoryHandle.removeEntry(filename).catch(() => {});
	const writable = await fileHandle.createWritable().catch(async (error) => {
		await remove();
		throw error;
	});

	const stream = new WritableStream({
		async write(chunk: StreamTargetChunk) {
			await writable.seek(chunk.position);
			await writable.write(chunk);
		},
	});

	const getBlob = async () => {
		const handle = await directoryHandle.getFileHandle(filename);
		return handle.getFile();
	};

	let committed = false;
	const close = async () => {
		await writable.close();
		committed = true;
	};

	return {
		stream,
		getBlob,
		close,
		[Symbol.asyncDispose]: async () => {
			// A successful render still needs the file for getBlob(). Cancelling
			// the muxer's stream alone does not release the underlying writer.
			if (committed) return;
			await writable.abort().catch(() => {});
			await remove();
		},
	};
};
