import {
	addElementLibraryToStudioWithDependencies,
	parseStudioProtocolAddElementLibraryRequest,
	parseStudioProtocolIframeAddElementLibraryRequest,
} from './add-element-library-to-studio';
import {
	makeBrowserStudioUrl,
	openInBrowserStudio,
	parseBrowserStudioHash,
} from './browser-studio-link';
import {
	isStudioProtocolCaptionStyleSubscription,
	parseStudioProtocolCaptionStyleSelection,
} from './caption-style-selection';
import {
	areComponentProps,
	isComponentIdentifier,
	isComponentImportPath,
} from './component-drag-data';
import {makeDragData, parseDragData} from './drag-data';
import {getDragPreviewMetadata} from './drag-preview-metadata';
import {elementLibraryFrameName} from './drag-transport';
import {
	assertElementAssetReferences,
	assertElementAssets,
	isStaticFileRef,
	getElementComponentNameFromSourceCode,
	makeElementFileNameFromSlug,
} from './element-drag-data';
import {parseStudioElementPayload} from './element-payload';
import {parseElementPayloadsFromHtml} from './element-payload-html';
import {
	installInStudioWithDependencies,
	isAllowedStudioProtocolPageOrigin,
	parseStudioProtocolIframeInstallRequest,
	parseStudioProtocolInstallRequest,
} from './install-in-studio';
import {parseLibraryNavigationMessage} from './library-navigation';
import {isValidPublicLicenseKey} from './license-key';
import {resolveElementAssets} from './resolve-element-assets';
import {
	parseStudioProtocolSetLicenseKeyRequest,
	setLicenseKeyInStudio,
} from './set-license-key-in-studio';
import {parseStudioProtocolDescriptor} from './studio-discovery';

export {
	addElementLibraryToStudio,
	type AddElementLibraryToStudioErrorCode,
	type AddElementLibraryToStudioInput,
	type AddElementLibraryToStudioResult,
} from './add-element-library-to-studio';

export type {AssetDragData} from './asset-drag-data';

export type {StudioCaptionStyleSelection} from './caption-style-selection';

export {buildOpenInRemotionNewUrl} from './browser-studio-link';

export type {
	ComponentDimensions,
	ComponentDragData,
	ComponentProp,
} from './component-drag-data';

export type {
	ConstructedDragData,
	DragDataTransfer,
	MakeAssetDragDataInput,
	MakeComponentDragDataInput,
	MakeDragDataInput,
	MakeEffectDragDataInput,
	MakeElementDragDataInput,
	MakeRenderOutputDragDataInput,
	MakeSfxDragDataInput,
	ParsedDragData,
	RemotionDragData,
	SerializedDragData,
} from './drag-data';

export type {
	AssetDragPreviewMetadata,
	ComponentDragPreviewMetadata,
	DragPreviewMetadata,
	DragPreviewMetadataWithMimeType,
	EffectDragPreviewMetadata,
	ElementDragPreviewMetadata,
	RenderOutputDragPreviewMetadata,
	SfxDragPreviewMetadata,
} from './drag-preview-metadata';

export {setStudioDragData} from './drag-transport';

export type {
	EffectConfig,
	EffectConfigValue,
	EffectDragData,
} from './effect-drag-data';

export {staticFileRef} from './element-drag-data';

export type {
	ElementAsset,
	StaticFileRef,
	ElementDependency,
	ElementDragData,
	ElementInitialProps,
	ElementInitialPropValue,
	ElementInstallationMode,
} from './element-drag-data';

export {
	createElementPayload,
	type CreateElementPayloadInput,
	type StudioElementPayload,
} from './element-payload';

export {
	ELEMENT_PAYLOAD_MIME_TYPE,
	serializeElementPayloadForHtml,
} from './element-payload-html';

export {
	installInStudio,
	type InstallInStudioErrorCode,
	type InstallInStudioResult,
} from './install-in-studio';

export {isInsideStudio} from './is-inside-studio';

export {registerBackHandler, reportLibraryUrl} from './library-navigation';

export {subscribeToCaptionStyleSelection} from './subscribe-to-caption-style-selection';

export type {RenderOutputDragData} from './render-output-drag-data';

export type {SfxDragData} from './sfx-drag-data';

export type {
	StudioProtocolDescriptor,
	StudioProtocolInstallTarget,
} from './studio-discovery';

export const StudioProtocolInternals = {
	addElementLibraryToStudioWithDependencies,
	areComponentProps,
	assertElementAssetReferences,
	assertElementAssets,
	elementLibraryFrameName,
	isStaticFileRef,
	getDragPreviewMetadata,
	getElementComponentNameFromSourceCode,
	isComponentIdentifier,
	isComponentImportPath,
	installInStudioWithDependencies,
	isAllowedStudioProtocolPageOrigin,
	isStudioProtocolCaptionStyleSubscription,
	isValidPublicLicenseKey,
	makeBrowserStudioUrl,
	makeDragData,
	makeElementFileNameFromSlug,
	openInBrowserStudio,
	parseBrowserStudioHash,
	parseDragData,
	parseElementPayloadsFromHtml,
	parseLibraryNavigationMessage,
	parseStudioElementPayload,
	parseStudioProtocolAddElementLibraryRequest,
	parseStudioProtocolIframeAddElementLibraryRequest,
	parseStudioProtocolIframeInstallRequest,
	parseStudioProtocolCaptionStyleSelection,
	parseStudioProtocolDescriptor,
	parseStudioProtocolInstallRequest,
	parseStudioProtocolSetLicenseKeyRequest,
	resolveElementAssets,
	setLicenseKeyInStudio,
};
