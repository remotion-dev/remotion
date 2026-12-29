import type {BrowserExecutable} from './browser-executable';
import type {OnLog} from './browser/BrowserPage';
import {getPageAndCleanupFn} from './get-browser-instance';
import type {LogLevel} from './log-level';
import type {ChromiumOptions} from './open-browser';
import type {ChromeMode} from './options/chrome-mode';
import type {OnBrowserDownload} from './options/on-browser-download';

type Item = {
	feature: string;
	status: string;
};

// Same labels as chrome://gpu
const featureLabels: Record<string, string> = {
	'2d_canvas': 'Canvas',
	gpu_compositing: 'Compositing',
	webgl: 'WebGL',
	multisampling: 'WebGL multisampling',
	texture_sharing: 'Texture Sharing',
	video_decode: 'Video Decode',
	rasterization: 'Rasterization',
	opengl: 'OpenGL',
	metal: 'Metal',
	vulkan: 'Vulkan',
	multiple_raster_threads: 'Multiple Raster Threads',
	native_gpu_memory_buffers: 'Native GpuMemoryBuffers',
	protected_video_decode: 'Hardware Protected Video Decode',
	surface_control: 'Surface Control',
	vpx_decode: 'VPx Video Decode',
	canvas_oop_rasterization: 'Canvas out-of-process rasterization',
	video_encode: 'Video Encode',
	direct_rendering_display_compositor: 'Direct Rendering Display Compositor',
	webgpu: 'WebGPU',
	skia_graphite: 'Skia Graphite',
	webnn: 'WebNN',
	trees_in_viz: 'TreesInViz',
	webgpu_on_vk_via_gl_interop: 'WebGPU interop',
	// Reported by older Chrome versions
	webgl2: 'WebGL2',
	raw_draw: 'Raw Draw',
};

const statusLabels: Record<string, string> = {
	disabled_software: 'Software only. Hardware acceleration disabled',
	disabled_off: 'Disabled',
	disabled_off_ok: 'Disabled',
	unavailable_software: 'Software only, hardware acceleration unavailable',
	unavailable_off: 'Unavailable',
	unavailable_off_ok: 'Unavailable',
	enabled_readback: 'Hardware accelerated but at reduced performance',
	enabled_force: 'Hardware accelerated on all pages',
	enabled: 'Hardware accelerated',
	enabled_on: 'Enabled',
	enabled_force_on: 'Force enabled',
};

export const getChromiumGpuInformation = async ({
	browserExecutable,
	indent,
	logLevel,
	chromiumOptions,
	onBrowserDownload,
	chromeMode,
	onLog,
}: {
	browserExecutable: BrowserExecutable;
	indent: boolean;
	logLevel: LogLevel;
	chromiumOptions: ChromiumOptions;
	onBrowserDownload: OnBrowserDownload;
	chromeMode: ChromeMode;
	onLog: OnLog;
}) => {
	const {page, cleanupPage: cleanup} = await getPageAndCleanupFn({
		passedInInstance: undefined,
		browserExecutable,
		chromiumOptions,
		forceDeviceScaleFactor: undefined,
		indent,
		logLevel,
		onBrowserDownload,
		chromeMode,
		pageIndex: 0,
		onBrowserLog: null,
		onLog,
	});

	try {
		const {
			value: {gpu},
		} = await page.browser.connection.send('SystemInfo.getInfo');

		const statuses: Item[] = [
			{
				feature: 'GL renderer',
				status: gpu.auxAttributes?.glRenderer || 'Unavailable',
			},
		];

		for (const [feature, status] of Object.entries(gpu.featureStatus ?? {})) {
			statuses.push({
				feature: featureLabels[feature] ?? feature,
				status: statusLabels[status] ?? status,
			});
		}

		return statuses;
	} finally {
		await cleanup();
	}
};
