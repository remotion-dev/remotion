export type {
	SourceFileVersion,
	SourceMutationGuard,
} from './source-file-version';
export {getConflictingOutputPaths} from './get-conflicting-output-paths';
export {getConvertOutputPath} from './get-convert-output-path';
export {
	getHistoryEffectLabel,
	getHistoryFieldLabel,
	getHistoryInsertionLabel,
	getHistoryItemLabel,
	getHistoryKeyframeLabel,
} from './history-labels';
export {getOpenTimelineFrameRate} from './get-open-timeline-frame-rate';
export {
	getPortableDownloadFilename,
	validateStudioArtifactFilename,
} from './validate-studio-artifact-filename';
export {studioOperations, type StudioOperationPolicy} from './api-requests';
export {splitAnsi, stripAnsi} from './ansi';
export type {TerminalId} from './terminal';
export type {GitClientId} from './git-client';
export {
	AddEffectKeyframeRequest,
	AddEffectKeyframeResponse,
	AddEffectRequest,
	AddEffectResponse,
	AddCompositionRequest,
	AddFolderRequest,
	AddKeyframesRequest,
	AddKeyframesResponse,
	AddRenderRequest,
	ApiRoutes,
	BatchUpdateEffectKeyframeSettings,
	BatchUpdateKeyframeSettingsRequest,
	BatchUpdateKeyframeSettingsResponse,
	BatchUpdateSequenceKeyframeSettings,
	CanUpdateDefaultPropsResponse,
	CanUpdateSequencePropsRequest,
	CancelRenderRequest,
	CancelRenderResponse,
	CaptionChanges,
	CaptionPatch,
	CompositionComponentInfoRequest,
	CompositionComponentInfoResponse,
	CompositionEditResponse,
	CompositionRename,
	ComponentProp,
	ConvertFigmaClipboardToSvgRequest,
	ConvertFigmaClipboardToSvgResponse,
	CopyRenderOutputToAssetRequest,
	CopyRenderOutputToAssetResponse,
	CopyStillToClipboardRequest,
	DeleteEffectKeyframe,
	DeleteEffectRequest,
	DeleteEffectRequestItem,
	DeleteEffectResponse,
	DeleteCompositionRequest,
	DeleteNodesRequest,
	DeleteNodesRequestItem,
	DeleteNodesResponse,
	DeleteKeyframesRequest,
	DeleteKeyframesResponse,
	KeyframeMutationResult,
	DeleteSequenceKeyframe,
	DeleteStaticFileRequest,
	DeleteStaticFileResponse,
	DownloadRemoteAssetRequest,
	DownloadRemoteAssetResponse,
	DuplicateEffectRequest,
	DuplicateEffectRequestItem,
	DuplicateEffectResponse,
	DuplicateCompositionRequest,
	PrecomposeJsxNodesRequest,
	PrecomposeJsxNodesRequestItem,
	PrecomposeJsxNodesResponse,
	DuplicateNodesRequest,
	DuplicateNodesRequestItem,
	DuplicateNodesResponse,
	MeasuredCanvasSize,
	NodeWrapper,
	UnwrapNodeRequest,
	UnwrapNodeResponse,
	WrapNodeRequest,
	WrapNodeResponse,
	EditorPickerId,
	EffectDefinition,
	ElementInstallDestination,
	ElementInstallExpectedFileState,
	ElementInstallRequest,
	ElementInstallSource,
	FindInFileRequest,
	FindInFileResponse,
	GetAppInfoRequest,
	GetAppInfoResponse,
	GetDefaultCodingAgentInfoRequest,
	GetDefaultCodingAgentInfoResponse,
	GetDefaultEditorInfoRequest,
	GetDefaultEditorInfoResponse,
	GetRemotionSkillsInfoRequest,
	GetRemotionSkillsInfoResponse,
	InstallRemotionSkillRequest,
	RemoveRemotionSkillRequest,
	UpgradeRemotionSkillRequest,
	OpenRemotionSkillRequest,
	GetReleaseNotesRequest,
	GetReleaseNotesResponse,
	GoogleFontSourceEdit,
	InsertElementFileConflict,
	InsertBasicCaptionsRequest,
	InsertBasicCaptionsResponse,
	ReplaceVideoSourceRequest,
	ReplaceVideoSourceResponse,
	PrerenderedSceneInfoRequest,
	PrerenderedSceneInfoResponse,
	RestorePrerenderedSceneRequest,
	RestorePrerenderedSceneResponse,
	InsertElementRequest,
	InsertElementResponse,
	InsertCompositionElementRequest,
	InsertCompositionElementResponse,
	InsertableCompositionElement,
	InsertableCompositionElementPosition,
	InstallableElement,
	InstallPackageRequest,
	InstallPackageResponse,
	LogStudioErrorRequest,
	LogStudioErrorResponse,
	MoveEffectKeyframe,
	MoveCompositionRequest,
	CompositionMoveResponse,
	MoveFolderRequest,
	MoveKeyframesRequest,
	MoveKeyframesResponse,
	MoveSequenceKeyframe,
	OpenInCodingAgentRequest,
	OpenInCodingAgentResponse,
	OpenInEditorRequest,
	OpenInEditorResponse,
	OpenInFileExplorerRequest,
	OpenInGitClientRequest,
	OpenInGitClientResponse,
	OpenInTerminalRequest,
	OpenInTerminalResponse,
	PackageInstallSpec,
	PasteEffectsRequest,
	PasteEffectsResponse,
	PrepareElementInstallRequest,
	PrepareElementInstallResponse,
	PrepareOpenTimelineImportRequest,
	PrepareOpenTimelineImportResponse,
	PickOpenTimelineRequest,
	PickOpenTimelineResponse,
	ProjectInfoRequest,
	ProjectInfoResponse,
	RedoRequest,
	RedoResponse,
	RenameCompositionRequest,
	RenameFolderRequest,
	RemoveRenderRequest,
	RenameStaticFileRequest,
	RenameStaticFileResponse,
	ReorderEffectRequest,
	ReorderEffectResponse,
	ReorderSequencePosition,
	ReorderSequenceRequest,
	TrackMoveTiming,
	ReorderSequenceResponse,
	RestartStudioRequest,
	RestartStudioResponse,
	ShutdownStudioResponse,
	SaveEffectPropsRequest,
	SaveEffectPropsResponse,
	SaveInlineCaptionPatchesRequest,
	SaveMultipleEffectPropsEdit,
	SaveMultipleEffectPropsRequest,
	SaveMultipleEffectPropsResponse,
	SaveMultipleEffectPropsResult,
	SaveSequencePropEdit,
	SaveSequencePropSourceEdit,
	SaveSequencePropsRequest,
	SaveSequencePropsResponse,
	SaveSequencePropsResult,
	SplitSequencesRequest,
	SplitSequencesRequestItem,
	SplitSequencesResponse,
	SplitVideoFromAudioRequest,
	SplitVideoFromAudioResponse,
	SubscribeToDefaultPropsRequest,
	SubscribeToDefaultPropsResponse,
	SubscribeToFileExistenceRequest,
	SubscribeToFileExistenceResponse,
	SubscribeToSequencePropsBatchRequest,
	SubscribeToSequencePropsBatchResponse,
	SubscribeToSequencePropsRequest,
	SubscribeToSequencePropsResponse,
	UndoRedoNavigation,
	UndoRequest,
	UndoResponse,
	UnsubscribeFromDefaultPropsRequest,
	UnsubscribeFromFileExistenceRequest,
	UpdateSequencePropsSubscriptionRequest,
	SequencePropsSubscriptionUpdate,
	UpdateSequencePropsSubscriptionBatchRequest,
	UnsubscribeFromSequencePropsBatchRequest,
	UnsubscribeFromSequencePropsRequest,
	UpdateAvailableRequest,
	UpdateAvailableResponse,
	UpdateCompositionMetadataRequest,
	UpdateConfigRequest,
	UpdateConfigResponse,
	UpdateDefaultPropsRequest,
	UpdateDefaultPropsResponse,
	UpdateElementInstallTargetRequest,
	UpdateElementInstallTargetResponse,
	UnwrapFolderRequest,
	type AddEffectKeyframe,
	type AddSequenceKeyframe,
	type ConfigUpdate,
	type ConfigValue,
	type KeyframeSettings,
} from './api-requests';
export type {
	BrowserStudioKeyframeOperations,
	BrowserStudioEffectOperations,
	BrowserStudioInstallPackagesResponse,
	BrowserStudioOperations,
	BrowserStudioPackageInstallationOperations,
} from './browser-studio-operations';
export type {
	CanvasCaptureData,
	CanvasCaptureMouseMovement,
	CanvasCapturePointerClick,
} from './canvas-capture';
export {
	CANVAS_CAPTURE_METADATA_TAG,
	parseCanvasCaptureData,
} from './canvas-capture';
export type {
	SequenceNodePathMutation,
	SequenceNodePathRemapping,
} from './sequence-node-path-mutation';
export type {
	CompositionDestination,
	CompositionOrFolder,
	NewCompositionAsset,
	NewCompositionOptions,
} from './codemods';
export {
	REACT_REFRESH_FINISHED_EVENT,
	REACT_REFRESH_STARTED_EVENT,
} from './react-refresh-event';
export {hasSequenceTimingTraits} from './has-sequence-timing-traits';
export {
	getConfigFileChangeMessage,
	type ConfigFileChangeType,
} from './config-file-change';
export {
	browserStudioConfigSetters,
	configMethodLifecycles,
} from './config-method-lifecycles';
export {
	studioKeyboardShortcutActions,
	type StudioKeyboardShortcut,
	type StudioKeyboardShortcutAction,
	type StudioKeyboardShortcuts,
	type StudioKeyboardShortcutValue,
	validateStudioKeyboardShortcuts,
} from './keyboard-shortcuts';
export {DEFAULT_BUFFER_STATE_DELAY_IN_MILLISECONDS} from './default-buffer-state-delay-in-milliseconds';
export {
	detectFileType,
	getImageAssetType,
	getImageFromHeader,
	isImageFileType,
	scanImageHeader,
	type FileDimensions,
	type FileType,
	type ImageFileType,
} from './detect-file-type';
export {
	getRemoteAssetElement,
	getRemoteAssetFilename,
	maxRemoteAssetSize,
	remoteAssetAcceptHeader,
	remoteAssetDownloadTimeout,
} from './remote-asset';
export {
	isKeyframeEasing,
	parseEasingClipboardData,
	parseEasingClipboardDataResult,
	type EasingClipboardData,
	type EasingClipboardDataParseResult,
} from './easing-clipboard-data';
export {
	EFFECT_CATALOG,
	getEffectCatalogCategories,
	getEffectDocumentationLink,
	getEffectDocumentationPath,
	getEffectPreviewAlt,
	getEffectPreviewSource,
	type EffectCatalogCategory,
	type EffectCatalogItem,
} from './effect-catalog';
export {
	parseEffectClipboardData,
	parseEffectClipboardDataResult,
	parseEffectPropClipboardData,
	parseEffectPropClipboardDataResult,
	type EffectClipboardClamping,
	type EffectClipboardData,
	type EffectClipboardDataParseResult,
	type EffectClipboardEasing,
	type EffectClipboardExtrapolateType,
	type EffectClipboardInterpolationFunction,
	type EffectClipboardKeyframe,
	type EffectClipboardKeyframedParam,
	type EffectClipboardParam,
	type EffectClipboardPasteType,
	type EffectClipboardSnapshot,
	type EffectClipboardStaticParam,
	type EffectPropClipboardData,
	type EffectPropClipboardDataParseResult,
} from './effect-clipboard-data';
export {
	parseSequencePropClipboardData,
	parseSequencePropClipboardDataResult,
	type SequencePropClipboardData,
	type SequencePropClipboardDataParseResult,
} from './sequence-prop-clipboard-data';
export type {
	EventSourceEvent,
	SourceHistoryEntry,
	SourceHistorySnapshot,
} from './event-source-event';
export {formatBytes} from './format-bytes';
export {getAllSchemaKeys, getAssetSchemaKeys} from './get-all-keys';
export {getDefaultOutLocation} from './get-default-out-name';
export {
	ErrorLocation,
	getLocationFromBuildError,
} from './get-location-from-build-error';
export {getProjectName} from './get-project-name';
export {getPreferredApp, preferredFallbackEditorIds} from './get-preferred-app';
export type {GitSource} from './git-source';
export {
	HotMiddlewareMessage,
	HotMiddlewareOptions,
	ModuleMap,
	hotMiddlewareOptions,
} from './hot-middleware';
export {
	isKeyframeClipboardFieldType,
	parseKeyframeClipboardData,
	parseKeyframeClipboardDataResult,
	type KeyframeClipboardData,
	type KeyframeClipboardDataParseResult,
	type KeyframeClipboardFieldType,
} from './keyframe-clipboard-data';
export {
	CUBIC_KEYFRAME_EASING,
	EASE_KEYFRAME_EASING,
	HOLD_KEYFRAME_EASING,
	KEYFRAME_EASING_PRESETS,
	LINEAR_KEYFRAME_EASING,
	QUAD_KEYFRAME_EASING,
	getBackKeyframeEasing,
	getOutKeyframeEasing,
	getPolyKeyframeEasing,
	type KeyframeEasing,
	type KeyframeEasingPreset,
} from './keyframe-easing-presets';
export {
	canEditEasingForInterpolationFunction,
	getDefaultKeyframeOutput,
	getKeyframeInterpolationFunction,
	getKeyframeInterpolationFunctionForSchemaField,
	getKeyframeOutputTypeForSchemaField,
	isInteractivitySchemaFieldHoldOnly,
	isInteractivitySchemaFieldKeyframable,
	isKeyframeInterpolationFunction,
	isSchemaFieldHoldOnly,
	isSchemaFieldKeyframable,
	keyframeInterpolationFunctions,
	type KeyframeInterpolationFunction,
} from './keyframe-interpolation-function';
export {DEFAULT_TIMELINE_TRACKS} from './max-timeline-tracks';
export {
	Pkgs,
	apiDocs,
	descriptions,
	extraPackages,
	installableMap,
	packages,
	type ExtraPackage,
} from './package-info';
export {
	getMissingPackageDependencies,
	TRANSFORMERS_PACKAGE,
	uniquePackageDependencies,
	withRequiredAuxiliaryPackages,
} from './package-dependencies';
export {PackageManager} from './package-manager';
export {
	DEFAULT_SPRING_EASING,
	parseSpringEasingConfig,
	type SpringKeyframeEasing,
} from './parse-spring-easing-config';
export {ProjectInfo} from './project-info';
export type {RenderDefaults} from './render-defaults';
export {
	AggregateRenderProgress,
	ArtifactProgress,
	BrowserDownloadState,
	BrowserProgressLog,
	BundlingState,
	CopyingState,
	DownloadProgress,
	JobProgressCallback,
	RenderJob,
	RenderJobWithCleanup,
	RenderingProgressInput,
	RequiredChromiumOptions,
	StitchingProgressInput,
	UiOpenGlOptions,
} from './render-job';
export type {CompletedClientRender} from './render-job';
export {
	getRequiredPackageForEffectImportPath,
	getRequiredPackageForInsertableElement,
	isValidPackageName,
} from './required-package';
export {
	SCHEMA_FIELD_GROUPS,
	SCHEMA_FIELD_ROW_HEIGHT,
	getEffectFieldsToShow,
	getFieldsToShow,
	getSchemaFieldGroup,
} from './schema-field-info';
export type {
	AnySchemaFieldInfo,
	DragOverrides,
	EffectSchemaFieldInfo,
	InteractivitySchemaFieldInfo,
	PropStatuses,
	SchemaFieldGroup,
	SchemaFieldGroupInfo,
	SchemaFieldInfo,
	SequenceControls,
} from './schema-field-info';
export {
	ScriptLine,
	SomeStackFrame,
	StackFrame,
	SymbolicatedStackFrame,
} from './stack-types';
export {EnumPath, stringifyDefaultProps} from './stringify-default-props';
export {
	getStudioEntryPoints,
	type StudioEntryPointPaths,
} from './studio-entry-points';
export {studioHtml, type StudioHtmlOptions} from './studio-html';
export type {
	ConfigFileStudioSettings,
	StudioElementLibrary,
	StudioRuntimeConfig,
} from './studio-runtime-config';
export {
	BORDER_RADIUS_LONGHAND_KEYS,
	BORDER_RADIUS_SHORTHAND_KEY,
	getStylePropertyLonghandKeys,
} from './style-property-relations';

export {
	addKeyframeToPropStatus,
	optimisticAddEffectKeyframe,
	optimisticAddSequenceKeyframe,
} from './optimistic-add-keyframe';
export {
	optimisticDeleteEffectKeyframe,
	optimisticDeleteEffectKeyframes,
	optimisticDeleteSequenceKeyframe,
	optimisticDeleteSequenceKeyframes,
	removeKeyframeFromPropStatus,
} from './optimistic-delete-keyframe';
export {
	canMoveKeyframesWithoutCollisions,
	moveKeyframesInPropStatus,
	optimisticMoveEffectKeyframes,
	optimisticMoveSequenceKeyframes,
	type OptimisticKeyframeMove,
} from './optimistic-move-keyframe';
export {optimisticUpdateForEffectPropStatuses} from './optimistic-update-for-effect-prop-statuses';
export {optimisticUpdateForPropStatuses} from './optimistic-update-for-prop-statuses';
export {
	applyKeyframeSettingsToStatus,
	optimisticUpdateEffectKeyframeSettings,
	optimisticUpdateSequenceKeyframeSettings,
} from './optimistic-update-keyframe-settings';
export {
	stringifySequenceExpandedRowKey,
	stringifySequenceSubscriptionKey,
} from './stringify-sequence-subscription-key';
export {elementLibraries, type ElementLibraryEntry} from './element-libraries';
export {isUrl, normalizeHttpUrl} from './url';

export {emptyCompositionComponent} from './empty-composition-component';
export {assetCompositionComponent} from './asset-composition-component';
