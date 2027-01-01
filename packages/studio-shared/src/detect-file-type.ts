export type FileDimensions = {
	readonly width: number;
	readonly height: number;
};

const webmPattern = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]);

export const matchesPattern = (pattern: Uint8Array) => {
	return (data: Uint8Array) => {
		return pattern.every((value, index) => data[index] === value);
	};
};

export const isRiffAvi = (data: Uint8Array) => {
	const riffPattern = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
	if (!matchesPattern(riffPattern)(data.subarray(0, 4))) {
		return false;
	}

	const fileType = data.subarray(8, 12);
	const aviPattern = new Uint8Array([0x41, 0x56, 0x49, 0x20]);
	return matchesPattern(aviPattern)(fileType);
};

export const isRiffWave = (data: Uint8Array) => {
	const riffPattern = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
	if (!matchesPattern(riffPattern)(data.subarray(0, 4))) {
		return false;
	}

	const fileType = data.subarray(8, 12);
	const wavePattern = new Uint8Array([0x57, 0x41, 0x56, 0x45]);
	return matchesPattern(wavePattern)(fileType);
};

export const isWebm = (data: Uint8Array) => {
	return matchesPattern(webmPattern)(data.subarray(0, 4));
};

export const isIsoBaseMedia = (data: Uint8Array) => {
	const isoBaseMediaMp4Pattern = new TextEncoder().encode('ftyp');

	return matchesPattern(isoBaseMediaMp4Pattern)(data.subarray(4, 8));
};

export const isTransportStream = (data: Uint8Array) => {
	return data[0] === 0x47 && data[188] === 0x47;
};

export const isMp3 = (data: Uint8Array) => {
	// Layer III frame headers of MPEG-1 (0xfb, 0xfa), MPEG-2 (0xf3, 0xf2) and
	// MPEG-2.5 (0xe3, 0xe2), without and with CRC
	const isMpegFrame =
		data[0] === 0xff && [0xfb, 0xfa, 0xf3, 0xf2, 0xe3, 0xe2].includes(data[1]);
	const id3v4Pattern = new Uint8Array([0x49, 0x44, 0x33, 4]);
	const id3v3Pattern = new Uint8Array([0x49, 0x44, 0x33, 3]);
	const id3v2Pattern = new Uint8Array([0x49, 0x44, 0x33, 2]);

	const subarray = data.subarray(0, 4);
	return (
		isMpegFrame ||
		matchesPattern(id3v4Pattern)(subarray) ||
		matchesPattern(id3v3Pattern)(subarray) ||
		matchesPattern(id3v2Pattern)(subarray)
	);
};

export const isAac = (data: Uint8Array) => {
	// ADTS headers of MPEG-4 (0xf1, 0xf0) and MPEG-2 (0xf9, 0xf8) AAC, without
	// and with CRC
	return data[0] === 0xff && [0xf1, 0xf0, 0xf9, 0xf8].includes(data[1]);
};

export const isFlac = (data: Uint8Array) => {
	const flacPattern = new Uint8Array([0x66, 0x4c, 0x61, 0x43]);

	return matchesPattern(flacPattern)(data.subarray(0, 4));
};

export const isM3u = (data: Uint8Array) => {
	return new TextDecoder('utf-8').decode(data.slice(0, 7)) === '#EXTM3U';
};

const getExifOrientation = (
	data: Uint8Array,
	littleEndian: boolean,
): number | null => {
	if (data.length < 2) {
		return null;
	}

	const tiff = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const count = tiff.getUint16(0, littleEndian);
	for (let i = 0; i < count; i++) {
		const entry = 2 + i * 12;
		if (entry + 12 > tiff.byteLength) {
			return null;
		}

		// TIFF stores Orientation as a single SHORT in the first image directory.
		if (
			tiff.getUint16(entry, littleEndian) === 0x0112 &&
			tiff.getUint16(entry + 2, littleEndian) === 3 &&
			tiff.getUint32(entry + 4, littleEndian) === 1
		) {
			return tiff.getUint16(entry + 8, littleEndian);
		}
	}

	return null;
};

const readExif = (data: Uint8Array) => {
	if (data.length < 8) {
		return null;
	}

	const tiff = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const byteOrder = tiff.getUint16(0);
	const littleEndian = byteOrder === 0x4949;
	if (
		(!littleEndian && byteOrder !== 0x4d4d) ||
		tiff.getUint16(2, littleEndian) !== 42
	) {
		return null;
	}

	const offset = tiff.getUint32(4, littleEndian);
	if (offset < 8) {
		return null;
	}

	return {
		offset,
		littleEndian,
		orientation: getExifOrientation(data.subarray(offset), littleEndian),
	};
};

type ImageHeader = {
	type: 'png' | 'apng' | 'jpeg';
	dimensions: FileDimensions | null;
	orientation: number | null;
	next: {
		offset: number;
		exifDirectory: {length: number; littleEndian: boolean} | null;
	} | null;
};

export const getImageFromHeader = ({
	type,
	dimensions,
	orientation,
}: ImageHeader): PngType | ApngType | JpegType => {
	if (
		type !== 'apng' &&
		dimensions &&
		orientation !== null &&
		orientation >= 5 &&
		orientation <= 8
	) {
		return {
			type,
			dimensions: {width: dimensions.height, height: dimensions.width},
		};
	}

	return {type, dimensions};
};

const pngSignature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const isPngPrefix = matchesPattern(pngSignature.subarray(0, 4));
const isAnimationControl = matchesPattern(
	new Uint8Array([0x61, 0x63, 0x54, 0x4c]),
);
const isPngExif = matchesPattern(new Uint8Array([0x65, 0x58, 0x49, 0x66]));
const isImageData = matchesPattern(new Uint8Array([0x49, 0x44, 0x41, 0x54]));
const isImageEnd = matchesPattern(new Uint8Array([0x49, 0x45, 0x4e, 0x44]));
const isJpegPrefix = matchesPattern(new Uint8Array([0xff, 0xd8]));
const isJpegExif = matchesPattern(
	new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0]),
);

// Keep the stored dimensions until we know whether the PNG is animated.
// The next offset is relative to the beginning of the current range.
export const scanImageHeader = (
	data: Uint8Array,
	previous: ImageHeader | null,
): ImageHeader | null => {
	const type =
		previous?.type ??
		(isPngPrefix(data) ? 'png' : isJpegPrefix(data) ? 'jpeg' : null);
	if (type === null) {
		return null;
	}

	if (previous?.next === null) {
		return previous;
	}

	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	let orientation = previous?.orientation ?? null;
	let dimensions = previous?.dimensions ?? null;
	let offset = previous ? 0 : type === 'png' ? 8 : 2;

	if (type === 'png') {
		if (!previous) {
			if (data.length < 24 || !matchesPattern(pngSignature)(data)) {
				return {type, dimensions, orientation, next: null};
			}

			dimensions = {width: view.getUint32(16), height: view.getUint32(20)};
		}

		const pending = previous?.next?.exifDirectory;
		if (pending) {
			orientation = getExifOrientation(
				data.subarray(0, pending.length),
				pending.littleEndian,
			);
			offset = pending.length + 4;
		}

		while (offset + 8 <= data.length) {
			const chunkType = data.subarray(offset + 4, offset + 8);
			if (isAnimationControl(chunkType)) {
				return {type: 'apng', dimensions, orientation: null, next: null};
			}

			if (isImageData(chunkType) || isImageEnd(chunkType)) {
				return {type, dimensions, orientation, next: null};
			}

			const end = offset + 8 + view.getUint32(offset);
			if (isPngExif(chunkType) && orientation === null) {
				const exif = data.subarray(offset + 8, end);
				if (exif.length < 8 && end > data.length) {
					break;
				}

				const directory = readExif(exif);
				orientation = directory?.orientation ?? null;
				if (directory && orientation === null && end > data.length) {
					const start = offset + 8 + directory.offset;
					const length = end - start;
					if (length >= 2) {
						const exifDirectory = {
							length,
							littleEndian: directory.littleEndian,
						};
						return {
							type,
							dimensions,
							orientation,
							next: {offset: start, exifDirectory},
						};
					}
				}
			}

			offset = end + 4;
		}

		return {type, dimensions, orientation, next: {offset, exifDirectory: null}};
	}

	while (offset + 3 < data.length) {
		if (data[offset] !== 0xff || data[offset + 1] === 0xff) {
			offset++;
			continue;
		}

		const marker = data[offset + 1];
		// APP1 can occur between the frame header and the first scan.
		if (marker === 0xda || marker === 0xd9) {
			return {type, dimensions, orientation, next: null};
		}

		const length = view.getUint16(offset + 2);
		if (length < 2) {
			return {type, dimensions, orientation, next: null};
		}

		const end = offset + 2 + length;
		if (marker === 0xe1 && orientation === null) {
			const app1 = data.subarray(offset + 4, end);
			if (isJpegExif(app1)) {
				orientation = readExif(app1.subarray(6))?.orientation ?? null;
			}

			if (orientation === null && end > data.length && offset > 0) {
				break;
			}
		} else if (marker === 0xc0 || marker === 0xc2) {
			if (length < 7) {
				return {type, dimensions, orientation, next: null};
			}

			if (offset + 8 >= data.length) {
				break;
			}

			dimensions = {
				width: view.getUint16(offset + 7),
				height: view.getUint16(offset + 5),
			};
		}

		if (dimensions && orientation !== null) {
			return {type, dimensions, orientation, next: null};
		}

		offset = end;
	}

	return {type, dimensions, orientation, next: {offset, exifDirectory: null}};
};

const getJxlDimensions = (data: Uint8Array): FileDimensions | null => {
	let codestream = data;
	if (data[0] !== 0xff || data[1] !== 0x0a) {
		const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
		// The size and orientation fields fit in the first 16 codestream bytes.
		const header = new Uint8Array(16);
		let headerLength = 0;
		let offset = 12;
		let partialIndex = 0;
		while (offset + 8 <= data.length) {
			let boxSize = view.getUint32(offset, false);
			const boxType = view.getUint32(offset + 4, false);
			let boxHeaderSize = 8;
			if (boxSize === 1) {
				if (offset + 16 > data.length) {
					return null;
				}

				boxSize =
					view.getUint32(offset + 8, false) * 2 ** 32 +
					view.getUint32(offset + 12, false);
				boxHeaderSize = 16;
			} else if (boxSize === 0) {
				boxSize = data.length - offset;
			}

			if (
				!Number.isSafeInteger(boxSize) ||
				boxSize < boxHeaderSize ||
				boxSize > data.length - offset
			) {
				return null;
			}

			const end = offset + boxSize;
			if (boxType === 0x6a786c63) {
				// jxlc contains a complete codestream.
				if (partialIndex !== 0) {
					return null;
				}

				codestream = data.subarray(offset + boxHeaderSize, end);
				break;
			}

			if (boxType === 0x6a786c70) {
				// jxlp starts with a part index; its high bit marks the last part.
				if (boxSize < boxHeaderSize + 4) {
					return null;
				}

				const index = view.getUint32(offset + boxHeaderSize, false);
				if ((index & 0x7fffffff) !== partialIndex) {
					return null;
				}

				partialIndex++;
				const bytes = data.subarray(
					offset + boxHeaderSize + 4,
					Math.min(end, offset + boxHeaderSize + 4 + 16 - headerLength),
				);
				header.set(bytes, headerLength);
				headerLength += bytes.length;
				codestream = header.subarray(0, headerLength);
				if (headerLength === header.length || (index & 0x80000000) !== 0) {
					break;
				}
			}

			offset = end;
		}
	}

	if (codestream[0] !== 0xff || codestream[1] !== 0x0a) {
		return null;
	}

	let bitOffset = 16;
	let truncated = false;
	const readBits = (count: number): number => {
		if (bitOffset + count > codestream.length * 8) {
			truncated = true;
			return 0;
		}

		let value = 0;
		for (let bit = 0; bit < count; bit++) {
			value += ((codestream[bitOffset >> 3] >> (bitOffset & 7)) & 1) * 2 ** bit;
			bitOffset++;
		}

		return value;
	};

	// JPEG XL SizeHeader: compact multiples of 8, or U32(9, 13, 18, 30).
	const small = readBits(1) === 1;
	const height = small
		? (readBits(5) + 1) * 8
		: readBits([9, 13, 18, 30][readBits(2)]) + 1;
	const ratio = readBits(3);
	const width =
		ratio === 0
			? small
				? (readBits(5) + 1) * 8
				: readBits([9, 13, 18, 30][readBits(2)]) + 1
			: Math.floor(
					(height * [0, 1, 12, 4, 3, 16, 5, 2][ratio]) /
						[1, 1, 10, 3, 2, 9, 4, 1][ratio],
				);
	// Non-default image metadata may specify an EXIF-style orientation.
	const orientation =
		readBits(1) === 0 && readBits(1) === 1 ? readBits(3) + 1 : 1;
	if (truncated) {
		return null;
	}

	return orientation > 4 ? {width: height, height: width} : {width, height};
};

const isJxl = (data: Uint8Array): JxlType | null => {
	const codestreamPattern = new Uint8Array([0xff, 0x0a]);
	const containerPattern = new Uint8Array([
		0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a,
	]);
	if (
		matchesPattern(codestreamPattern)(data) ||
		matchesPattern(containerPattern)(data)
	) {
		return {type: 'jxl', dimensions: getJxlDimensions(data)};
	}

	return null;
};

const getGifDimensions = (data: Uint8Array): FileDimensions | null => {
	if (data.length < 10) {
		return null;
	}

	const view = new DataView(data.buffer, data.byteOffset);

	const width = view.getUint16(6, true);
	const height = view.getUint16(8, true);

	return {width, height};
};

const isGif = (data: Uint8Array): GifType | null => {
	const gifPattern = new Uint8Array([0x47, 0x49, 0x46, 0x38]);

	if (matchesPattern(gifPattern)(data.subarray(0, 4))) {
		return {type: 'gif', dimensions: getGifDimensions(data)};
	}

	return null;
};

const getWebPDimensions = (bytes: Uint8Array): FileDimensions | null => {
	if (bytes.length < 30) {
		return null;
	}

	if (
		bytes[0] !== 0x52 ||
		bytes[1] !== 0x49 ||
		bytes[2] !== 0x46 ||
		bytes[3] !== 0x46 ||
		bytes[8] !== 0x57 ||
		bytes[9] !== 0x45 ||
		bytes[10] !== 0x42 ||
		bytes[11] !== 0x50
	) {
		return null;
	}

	if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38) {
		if (bytes[15] === 0x20) {
			return {
				width: bytes[26] | ((bytes[27] << 8) & 0x3fff),
				height: bytes[28] | ((bytes[29] << 8) & 0x3fff),
			};
		}
	}

	if (
		bytes[12] === 0x56 &&
		bytes[13] === 0x50 &&
		bytes[14] === 0x38 &&
		bytes[15] === 0x4c
	) {
		return {
			width: 1 + (bytes[21] | ((bytes[22] & 0x3f) << 8)),
			height:
				1 +
				(((bytes[22] & 0xc0) >> 6) |
					(bytes[23] << 2) |
					((bytes[24] & 0x0f) << 10)),
		};
	}

	if (
		bytes[12] === 0x56 &&
		bytes[13] === 0x50 &&
		bytes[14] === 0x38 &&
		bytes[15] === 0x58
	) {
		return {
			width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
			height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
		};
	}

	return null;
};

const isWebp = (data: Uint8Array): WebpType | null => {
	const riffPattern = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
	const webpPattern = new Uint8Array([0x57, 0x45, 0x42, 0x50]);
	const vp8xPattern = new Uint8Array([0x56, 0x50, 0x38, 0x58]);

	if (
		matchesPattern(riffPattern)(data.subarray(0, 4)) &&
		matchesPattern(webpPattern)(data.subarray(8, 12))
	) {
		return {
			type: 'webp',
			dimensions: getWebPDimensions(data),
			animated:
				matchesPattern(vp8xPattern)(data.subarray(12, 16)) &&
				(data[20] & 0x02) !== 0,
		};
	}

	return null;
};

const getBmpDimensions = (bmpData: Uint8Array): FileDimensions | null => {
	if (bmpData.length < 26) {
		return null;
	}

	const view = new DataView(bmpData.buffer, bmpData.byteOffset);

	return {
		width: view.getUint32(18, true),
		height: Math.abs(view.getInt32(22, true)),
	};
};

const isBmp = (data: Uint8Array): BmpType | null => {
	const bmpPattern = new Uint8Array([0x42, 0x4d]);

	if (matchesPattern(bmpPattern)(data.subarray(0, 2))) {
		const bmp = getBmpDimensions(data);
		return {dimensions: bmp, type: 'bmp'};
	}

	return null;
};

const isPdf = (data: Uint8Array): PdfType | null => {
	if (data.length < 4) {
		return null;
	}

	const pdfPattern = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

	return matchesPattern(pdfPattern)(data.subarray(0, 4)) ? {type: 'pdf'} : null;
};

export type RiffType = {
	type: 'riff';
};

export type WebmType = {
	type: 'webm';
};

export type IsoBaseMediaType = {
	type: 'iso-base-media';
};

export type TransportStreamType = {
	type: 'transport-stream';
};

export type Mp3Type = {
	type: 'mp3';
};

export type AacType = {
	type: 'aac';
};

export type WavType = {
	type: 'wav';
};

export type GifType = {
	type: 'gif';
	dimensions: FileDimensions | null;
};

export type FlacType = {
	type: 'flac';
};

export type M3uType = {
	type: 'm3u';
};

export type PngType = {
	type: 'png';
	dimensions: FileDimensions | null;
};

export type ApngType = {
	type: 'apng';
	dimensions: FileDimensions | null;
};

export type JpegType = {
	type: 'jpeg';
	dimensions: FileDimensions | null;
};

export type JxlType = {
	type: 'jxl';
	dimensions: FileDimensions | null;
};

export type AvifType = {
	type: 'avif';
	dimensions: null;
};

export type WebpType = {
	type: 'webp';
	dimensions: FileDimensions | null;
	animated: boolean;
};

export type BmpType = {
	type: 'bmp';
	dimensions: FileDimensions | null;
};

export type PdfType = {
	type: 'pdf';
};

export type UnknownType = {
	type: 'unknown';
};

export type FileType =
	| ImageFileType
	| RiffType
	| WebmType
	| WavType
	| PdfType
	| AacType
	| IsoBaseMediaType
	| TransportStreamType
	| Mp3Type
	| FlacType
	| M3uType
	| UnknownType;

export type ImageFileType =
	| JpegType
	| JxlType
	| AvifType
	| WebpType
	| GifType
	| PngType
	| ApngType
	| BmpType;

export const getImageAssetType = (fileType: ImageFileType) => {
	if (fileType.type === 'gif') {
		return 'gif';
	}

	if (
		fileType.type === 'apng' ||
		(fileType.type === 'webp' && fileType.animated)
	) {
		return 'animated-image';
	}

	return 'image';
};

export const isImageFileType = (
	fileType: FileType,
): fileType is ImageFileType => {
	return (
		fileType.type === 'jpeg' ||
		fileType.type === 'jxl' ||
		fileType.type === 'avif' ||
		fileType.type === 'webp' ||
		fileType.type === 'gif' ||
		fileType.type === 'png' ||
		fileType.type === 'apng' ||
		fileType.type === 'bmp'
	);
};

export const detectFileType = (data: Uint8Array): FileType => {
	const jxl = isJxl(data);
	if (jxl) {
		return jxl;
	}

	if (isRiffWave(data)) {
		return {type: 'wav'};
	}

	if (isRiffAvi(data)) {
		return {type: 'riff'};
	}

	if (isAac(data)) {
		return {type: 'aac'};
	}

	if (isFlac(data)) {
		return {type: 'flac'};
	}

	if (isM3u(data)) {
		return {type: 'm3u'};
	}

	const webp = isWebp(data);
	if (webp) {
		return webp;
	}

	if (isWebm(data)) {
		return {type: 'webm'};
	}

	if (isIsoBaseMedia(data)) {
		const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
		const size = view.getUint32(0);
		const end = Math.min(size || data.length, data.length, 65536);
		const decoder = new TextDecoder();
		let isHeif = false;
		for (let offset = 8; offset + 4 <= end; offset += 4) {
			if (offset === 12) {
				// The minor version separates the major brand from compatible brands.
				continue;
			}

			const brand = decoder.decode(data.subarray(offset, offset + 4));
			if (brand === 'avif' || brand === 'avis') {
				return {type: 'avif', dimensions: null};
			}

			if (['mif1', 'msf1', 'heic', 'heix', 'hevc', 'hevx'].includes(brand)) {
				isHeif = true;
			}
		}

		if (isHeif) {
			return {type: 'unknown'};
		}

		return {type: 'iso-base-media'};
	}

	const gif = isGif(data);
	if (gif) {
		return gif;
	}

	if (isTransportStream(data)) {
		return {type: 'transport-stream'};
	}

	if (isMp3(data)) {
		return {type: 'mp3'};
	}

	const imageHeader = scanImageHeader(data, null);
	if (imageHeader) {
		return getImageFromHeader(imageHeader);
	}

	const pdf = isPdf(data);
	if (pdf) {
		return pdf;
	}

	const bmp = isBmp(data);
	if (bmp) {
		return bmp;
	}

	return {type: 'unknown'};
};
