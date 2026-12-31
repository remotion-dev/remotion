const fs = require('node:fs');
const path = require('node:path');
const MagicString = require('magic-string').default;
const ts = require('typescript-ast');

const catalogPath = path.join(__dirname, 'zh-CN.json');
const coreEsm = path.resolve(
	fs.realpathSync(require.resolve('remotion')),
	'..',
	'..',
	'esm',
);
const schemaModule = 'core/interactivity-schema.ts';
const sharedSchemas = new Set([
	'transformSchema',
	'backgroundSchema',
	'borderSchema',
	'borderRadiusSchema',
	'cropSchema',
]);
const sharedSchemaFields = new Set([
	'style.transformOrigin',
	'style.translate',
	'style.scale',
	'style.rotate',
	'style.opacity',
	'style.backgroundColor',
	'style.borderWidth',
	'style.borderStyle',
	'style.borderColor',
	'style.borderRadius',
	'cropLeft',
	'cropRight',
	'cropTop',
	'cropBottom',
]);
const studioEsm = path.join(
	path.dirname(fs.realpathSync(require.resolve('@remotion/studio'))),
	'esm',
);
const displayProperties = new Set([
	'defaultLabel',
	'labelValue',
	'quickSwitcherLabel',
	'aria-label',
	'ariaLabel',
	'children',
	'description',
	'emptyText',
	'label',
	'labelText',
	'name',
	'placeholder',
	'text',
	'title',
	'tooltip',
	'tooltipLabel',
	'undo',
	'redo',
	'variable:label',
	'variable:renderLabel',
	'variable:tooltip',
	'interpolation',
	'return',
]);
const settingsCatalogModule = 'components/settings-catalog.ts';
const compositionMenuModule = 'components/composition-menu-items.ts';
const updatesSettingsModule = 'components/UpdatesSettings.tsx';
const timelineNameModule = 'components/Timeline/TimelineSequenceName.tsx';
const timelineClipModule = 'components/Timeline/TimelineSequence.tsx';
const sidebarButtonsModule = 'components/SidebarPanelButtons.tsx';
const sidebarPanels = new Set([
	'components/ExplorerPanel.tsx',
	'components/MobilePanel.tsx',
]);
const schemaFieldInfoModule = 'studio-shared/schema-field-info.ts';
const labelVariables = {
	'components/CheckboardToggle.tsx': 'accessibilityLabel',
	'components/ElementInstallConfirmation.tsx': 'title',
	'components/FullscreenToggle.tsx': 'accessibilityLabel',
	'components/LoopToggle.tsx': 'accessibilityLabel',
	'components/MuteToggle.tsx': 'accessibilityLabel',
	'components/PlaybackRateSelector.tsx': 'accessibilityLabel',
	'components/SizeSelector.tsx': 'accessibilityLabel',
	'components/SnappingToggle.tsx': 'accessibilityLabel',
	'components/Timeline/TimelineKeyframeControls.tsx': 'toggleKeyframeLabel',
	'components/Transcription/TranscriptionModal.tsx': 'title',
	'components/VideoMatting/VideoMattingModal.tsx': 'title',
};
const requiredTimelineNames = [
	'<Sequence>',
	'<Box>',
	'<Bracket>',
	'<Circle>',
	'<CrossedOff>',
	'<Highlight>',
	'<Img>',
	'<Lottie>',
	'<RemotionRiveCanvas>',
	'<StrikeThrough>',
	'<Underline>',
];
const compositionFooterModules = new Set([
	'components/NewComposition/DeleteComposition.tsx',
	'components/NewComposition/DeleteFolder.tsx',
	'components/NewComposition/DuplicateComposition.tsx',
	'components/NewComposition/NewComposition.tsx',
	'components/NewComposition/NewFolder.tsx',
	'components/NewComposition/RenameComposition.tsx',
	'components/NewComposition/RenameFolder.tsx',
	'components/PrecomposeNameModal.tsx',
]);
const compositionFooterProperties = new Set([
	'errorNotification',
	'genericSubmitLabel',
	'loadingNotification',
	'submitLabel',
]);
const createCompositionModule = 'helpers/use-create-composition.ts';
const packageInfoModule = 'studio-shared/package-info.ts';
const sharedEsm = path.join(
	path.dirname(fs.realpathSync(require.resolve('@remotion/studio-shared'))),
	'esm',
	'index.mjs',
);
const requiredProperties = {
	...Object.fromEntries(
		Object.entries(labelVariables).map(([file, variable]) => [
			file,
			['variable:' + variable],
		]),
	),
	...Object.fromEntries(
		[...compositionFooterModules].map((file) => [
			file,
			[...compositionFooterProperties],
		]),
	),
	[createCompositionModule]: ['validationMessage'],
	'components/ElementLibraryDialog.tsx': ['ariaLabel', 'children', 'title'],
	'components/QuickSwitcher/QuickSwitcherContent.tsx': ['variable:placeholder'],
	'components/QuickSwitcher/NoResults.tsx': ['children', 'label'],
	'components/ElementsTab.tsx': ['aria-label', 'children', 'label'],
	'helpers/use-menu-structure.tsx': ['quickSwitcherLabel'],
	'components/folder-menu-items.ts': ['label', 'quickSwitcherLabel'],
	'components/panel-menu-items.ts': ['label'],
	[compositionMenuModule]: ['notification'],
	[schemaFieldInfoModule]: ['label'],
	'components/InspectorSequenceSection.tsx': ['aria-label', 'label'],
	'components/InspectorPanel/SequenceSelectionInspector.tsx': ['label'],
	'components/InspectorPanel/RenderOutputInspector.tsx': ['label'],
	'components/CurrentAsset.tsx': ['label'],
	[schemaModule]: ['description'],
	'components/WelcomeActions.tsx': ['children'],
	'components/ElementLibraryTab.tsx': [
		'children',
		'label',
		'tooltip',
		'aria-label',
	],
	'components/AudioLevels.tsx': ['aria-label'],
	'components/use-audio-levels-menu-item.tsx': ['label', 'quickSwitcherLabel'],
	'components/RenderModal/ScaleSetting.tsx': ['name', 'children'],
	[settingsCatalogModule]: ['name', 'description'],
	[updatesSettingsModule]: [
		'aria-label',
		'children',
		'message',
		'variable:updateActionType',
	],
	'components/InstallablePackage.tsx': ['children'],
	'components/ModelManager.tsx': ['aria-label', 'label'],
	'components/ModelsSettings.tsx': ['children', 'label'],
	'components/AssetSelectorItem.tsx': [
		'aria-label',
		'label',
		'quickSwitcherLabel',
	],
	'components/AssetSelectorModal.tsx': ['children', 'label'],
	'components/CaptionInspector.tsx': [
		'aria-label',
		'children',
		'description',
		'label',
	],
	'components/InspectorPanel/ConnectedCompositionsSection.tsx': ['label'],
	'components/InspectorPanel/SelectedInspector.tsx': ['children'],
	'components/InspectorPanel/SequencePrerenderAction.tsx': ['children'],
	'components/MuteToggle.tsx': ['label', 'variable:accessibilityLabel'],
	'components/PlaybackRateSelector.tsx': [
		'aria-label',
		'variable:accessibilityLabel',
	],
	'components/PreviewToolbarOverflowButton.tsx': ['aria-label', 'label'],
	'components/PreviewViewOptionsDropdown.tsx': ['aria-label', 'label'],
	'components/SnappingToggle.tsx': ['label', 'variable:accessibilityLabel'],
	'components/Timeline/TimelineInOutToggle.tsx': ['aria-label', 'label'],
	'components/AgentPrompt.tsx': ['aria-label', 'children', 'label'],
	'components/ModalHeader.tsx': ['aria-label'],
	'components/Modals.tsx': ['title', 'description'],
	'components/CodingAgentButton.tsx': ['ariaLabel', 'menuAriaLabel'],
	'components/InspectorLocationCopy.tsx': ['aria-label'],
	'components/TimeValue.tsx': ['aria-label', 'label'],
	'components/Timeline/TimelineSequenceRightEdgeDragHandle.tsx': ['aria-label'],
};

// These are display expressions in Bun's Studio bundle. Keep their underlying
// values intact for renaming sequences, selecting assets and saving CSS values.
const presentationRules = {
	'components/InspectorPanel/SequenceInspectorHeader.tsx': {
		'value:sequenceDisplayName': (node, ast, output) => {
			output.appendLeft(
				node.end,
				', localizedTitle: remotionStudioLocaleTimelineNames[sequenceDisplayName] ?? sequenceDisplayName',
			);
		},
	},
	'components/InlineEditableTitle.tsx': {
		'binding:value': (node, ast, output) => {
			output.appendLeft(node.end, ', localizedTitle');
		},
		'aria-label:ariaLabel ?? value': (node, ast, output) => {
			output.overwrite(
				node.initializer.getStart(ast),
				node.end,
				'ariaLabel ?? localizedTitle ?? value',
			);
		},
		'children:value': (node, ast, output) => {
			output.overwrite(
				node.initializer.getStart(ast),
				node.end,
				'localizedTitle ?? value',
			);
		},
	},
	'components/Timeline/TimelineEnumField.tsx': {
		'label:key': (node, ast, output, {schemaOptionLabels}) => {
			output.prepend(
				'const remotionStudioLocaleEnumLabels = ' +
					localizedSchemaMap(schemaOptionLabels) +
					';\n',
			);
			output.overwrite(
				node.initializer.getStart(ast),
				node.end,
				'remotionStudioLocaleEnumLabels.get(field.key)?.get(key) ?? key',
			);
		},
	},
	'components/Timeline/TimelineFontWeightField.tsx': {
		'label:keyword': (node, ast, output, {schemaOptionLabels}) => {
			output.prepend(
				'const remotionStudioLocaleFontWeightLabels = remotionStudioLocaleIsChinese ? new Map(' +
					JSON.stringify(
						Object.entries(schemaOptionLabels['style.fontWeight']),
					) +
					') : new Map();\n',
			);
			output.overwrite(
				node.initializer.getStart(ast),
				node.end,
				'remotionStudioLocaleFontWeightLabels.get(keyword) ?? keyword',
			);
		},
	},
	'components/AssetSelectorModal.tsx': {
		'title:`Replace ${state.assetType}`': (
			node,
			ast,
			output,
			{assetSelector},
		) => {
			writeLocalized(
				output,
				node.initializer.getStart(ast),
				node.end,
				localizedAssetLabel(assetSelector, 'replace'),
			);
		},
		'children:"Replace ",state.assetType': (
			node,
			ast,
			output,
			{assetSelector},
		) => {
			writeLocalized(
				output,
				node.initializer.getStart(ast),
				node.end,
				localizedAssetLabel(assetSelector, 'replace'),
			);
		},
		'children:assetTypeLabel," URL"': (node, ast, output, {assetSelector}) => {
			writeLocalized(
				output,
				node.initializer.getStart(ast),
				node.end,
				localizedAssetLabel(assetSelector, 'url'),
			);
		},
	},
};

function localizedSchemaMap(messages) {
	return (
		'remotionStudioLocaleIsChinese ? new Map(' +
		JSON.stringify(
			Object.entries(messages).map(([field, entries]) => [
				field,
				Object.entries(entries),
			]),
		) +
		'.map(([field, entries]) => [field, new Map(entries)])) : new Map()'
	);
}

function localizedAssetLabel({types, ...messages}, key) {
	const assetType = 'state.assetType';
	const labels = Object.fromEntries(
		Object.entries(types).map(([type, label]) => [
			type,
			messages[key].replace('{0}', label),
		]),
	);
	return (
		'({__proto__: null, ...' +
		JSON.stringify(labels) +
		'}[' +
		assetType +
		'] ?? ' +
		(key === 'replace'
			? '"Replace " + ' + assetType
			: 'assetTypeLabel + " URL"') +
		')'
	);
}

// Bun's shared ESM chunks retain source-module markers. Use the source paths
// as catalog keys so a new chunk name or a reordered bundle needs no edits.
function visitMessages(
	resource,
	source,
	include,
	onMessage,
	onTimelineName,
	onSchemaDescription,
	onPresentation,
) {
	const shared = resource === sharedEsm;
	const core = path.dirname(resource) === coreEsm;
	const prefix = shared ? 'studio-shared/' : core ? 'core/' : '';
	const markers = [...source.matchAll(/^\/\/ src\/([^\r\n]+)\r?$/gm)];
	if (
		!markers.some(
			(marker) =>
				include(prefix + marker[1]) ||
				(!prefix &&
					sidebarPanels.has(marker[1]) &&
					include(sidebarButtonsModule)) ||
				(marker[1] === 'components/InspectorOpenInEditor.tsx' &&
					include('components/InspectorLocationCopy.tsx')) ||
				(onTimelineName &&
					!prefix &&
					(marker[1] === timelineNameModule ||
						marker[1] === timelineClipModule ||
						marker[1] === 'components/OptionsPanel.tsx' ||
						marker[1] === 'components/Timeline/TimelineLayerEye.tsx')) ||
				(onSchemaDescription && prefix + marker[1] === schemaFieldInfoModule) ||
				(onPresentation &&
					!prefix &&
					Object.hasOwn(presentationRules, marker[1])),
		)
	) {
		return;
	}

	const ast = ts.createSourceFile(
		resource,
		source,
		ts.ScriptTarget.Latest,
		true,
	);
	let markerIndex = -1;
	function visit(node) {
		const isText = ts.isStringLiteral(node) || ts.isTemplateLiteral(node);
		const isArray = ts.isArrayLiteralExpression(node);
		const isSidebarLabel =
			ts.isIdentifier(node) &&
			node.text === 'selectedSidebarPanel' &&
			ts.isPropertyAssignment(node.parent) &&
			node.parent.initializer === node &&
			node.parent.name.getText(ast) === '"aria-label"';
		const isTimelineName =
			onTimelineName &&
			((ts.isIdentifier(node) &&
				['displayName', 'editableDisplayName'].includes(node.text)) ||
				(ts.isBinaryExpression(node) &&
					node.getText(ast) ===
						'track?.sequence.controls?.componentName ?? "<Sequence>"') ||
				(ts.isPropertyAccessExpression(node) &&
					ts.isIdentifier(node.expression) &&
					node.expression.text === 's' &&
					node.name.text === 'displayName'));
		const isSchemaDescription =
			onSchemaDescription &&
			ts.isPropertyAccessExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === 'fieldSchema' &&
			node.name.text === 'description' &&
			ts.isPropertyAssignment(node.parent) &&
			node.parent.initializer === node &&
			node.parent.name.getText(ast) === 'description' &&
			ts.isObjectLiteralExpression(node.parent.parent) &&
			node.parent.parent.properties.some(
				(property) =>
					ts.isPropertyAssignment(property) &&
					property.name.getText(ast) === 'kind' &&
					ts.isStringLiteral(property.initializer) &&
					['sequence-field', 'effect-field'].includes(
						property.initializer.text,
					),
			);
		const isPresentation =
			onPresentation &&
			(ts.isPropertyAssignment(node) || ts.isBindingElement(node));
		if (
			isText ||
			isArray ||
			isSidebarLabel ||
			isTimelineName ||
			isPresentation ||
			isSchemaDescription
		) {
			const start = node.getStart(ast);
			while (markers[markerIndex + 1]?.index < start) {
				markerIndex++;
			}

			const marker = markers[markerIndex]?.[1];
			const modulePath = marker && prefix + marker;
			if (isPresentation && Object.hasOwn(presentationRules, modulePath)) {
				const key = ts.isPropertyAssignment(node)
					? node.name.getText(ast).replace(/^["']|["']$/g, '') +
						':' +
						(ts.isArrayLiteralExpression(node.initializer)
							? node.initializer.elements
									.map((element) => element.getText(ast))
									.join(',')
							: node.initializer.getText(ast))
					: node.parent.parent.parent?.parent?.kind ===
								ts.SyntaxKind.VariableDeclaration &&
						  node.parent.parent.parent.parent.name.getText(ast) ===
								'InlineEditableTitle'
						? 'binding:' + node.name.getText(ast)
						: null;
				if (Object.hasOwn(presentationRules[modulePath], key)) {
					onPresentation(modulePath, key, node, ast);
					return;
				}
			}
			if (
				isSidebarLabel &&
				sidebarPanels.has(modulePath) &&
				include(sidebarButtonsModule)
			) {
				onMessage({
					modulePath,
					key: 'aria-label',
					message: 'selectedSidebarPanel',
					node,
					ast,
					spans: [],
				});
			}
			if (
				isTimelineName &&
				((modulePath === 'components/OptionsPanel.tsx' &&
					ts.isReturnStatement(node.parent)) ||
					(modulePath === 'components/Timeline/TimelineLayerEye.tsx' &&
						ts.isTemplateSpan(node.parent)))
			) {
				onTimelineName(modulePath, node, ast);
			}
			if (isSchemaDescription && modulePath === schemaFieldInfoModule) {
				onSchemaDescription(node, ast);
			}
			if (
				isTimelineName &&
				((modulePath === timelineClipModule &&
					ts.isPropertyAccessExpression(node)) ||
					(modulePath === timelineNameModule &&
						ts.isIdentifier(node) &&
						((ts.isPropertyAssignment(node.parent) &&
							node.parent.initializer === node &&
							node.parent.name.getText(ast) === 'label') ||
							(ts.isCallExpression(node.parent) &&
								node.parent.arguments[0] === node &&
								node.parent.expression.getText(ast) ===
									'getTruncatedDisplayName'))))
			) {
				onTimelineName(modulePath, node, ast);
			}
			if (
				modulePath === 'components/InspectorOpenInEditor.tsx' &&
				ts.isStringLiteral(node) &&
				node.text === '[aria-label="Inspector source location"]' &&
				ts.isCallExpression(node.parent) &&
				ts.isPropertyAccessExpression(node.parent.expression) &&
				node.parent.expression.name.text === 'closest'
			) {
				onMessage({
					modulePath: 'components/InspectorLocationCopy.tsx',
					key: 'aria-label',
					message: 'Inspector source location',
					node,
					ast,
					spans: [],
					selector: true,
				});
			}
			if (modulePath && include(modulePath)) {
				if (
					modulePath === 'components/CodingAgentButton.tsx' &&
					isArray &&
					ts.isPropertyAssignment(node.parent) &&
					node.parent.name.getText(ast) === 'children'
				) {
					const [, action, space, name] = node.elements;
					if (
						action &&
						space &&
						name &&
						action.getText(ast) === 'label' &&
						ts.isStringLiteral(space) &&
						space.text === ' ' &&
						name.getText(ast) === 'defaultCodingAgent.name'
					) {
						onMessage({
							modulePath,
							key: 'children',
							message: '{0} {1}',
							node: action,
							end: name.end,
							ast,
							spans: [],
							agentName: name,
						});
					}
				}
				if (
					modulePath === 'components/InstallPackage.tsx' &&
					isArray &&
					ts.isPropertyAssignment(node.parent) &&
					node.parent.name.getText(ast) === 'children'
				) {
					const [first, count, unit, plural] = node.elements;
					if (
						ts.isStringLiteral(first) &&
						[
							'This will install ',
							'Installed package',
							'Installing package',
						].includes(first.text)
					) {
						const footer = first.text === 'This will install ';
						const last = footer ? plural : count;
						if (
							!last ||
							!ts.isConditionalExpression(last) ||
							(footer &&
								(!ts.isStringLiteral(unit) ||
									unit.text !== ' package' ||
									count.getText(ast) !== 'selectedPackages.length'))
						) {
							throw new Error('Unexpected package count message');
						}
						onMessage({
							modulePath,
							key: 'children',
							message: footer ? 'This will install {0} package(s)' : first.text,
							node: first,
							ast,
							spans: [],
							end: last.end,
							packageCount: footer ? count.getText(ast) : null,
						});
						for (const child of node.elements.slice(footer ? 4 : 2)) {
							visit(child);
						}
						return;
					}
				}
				if (
					modulePath === updatesSettingsModule &&
					isArray &&
					ts.isPropertyAssignment(node.parent) &&
					node.parent.name.getText(ast) === 'children'
				) {
					// JSX can split one sentence into adjacent strings around an apostrophe.
					for (let index = 0; index < node.elements.length; index++) {
						const first = node.elements[index];
						let last = first;
						let message = '';
						if (ts.isStringLiteral(first)) {
							message = first.text;
							while (index + 1 < node.elements.length) {
								const next = node.elements[index + 1];
								if (!ts.isStringLiteral(next)) {
									break;
								}
								index++;
								last = next;
								message += next.text;
							}
						}
						if (first === last) {
							visit(first);
						} else {
							onMessage({
								modulePath,
								key: 'children',
								message,
								node: first,
								ast,
								spans: [],
								end: last.end,
							});
						}
					}
					return;
				}
				if (!isText) {
					ts.forEachChild(node, visit);
					return;
				}
				let value = node;
				while (
					ts.isParenthesizedExpression(value.parent) ||
					(ts.isArrowFunction(value.parent) &&
						value.parent.body === value &&
						ts.isPropertyAssignment(value.parent.parent) &&
						value.parent.parent.name.getText(ast) === 'submitLabel' &&
						compositionFooterModules.has(modulePath)) ||
					(ts.isConditionalExpression(value.parent) &&
						value.parent.condition !== value) ||
					(ts.isArrayLiteralExpression(value.parent) &&
						value.parent.elements.includes(value)) ||
					(ts.isBinaryExpression(value.parent) &&
						((value.parent.left === value &&
							value.parent.operatorToken.kind === ts.SyntaxKind.PlusToken) ||
							(value.parent.right === value &&
								(value.parent.operatorToken.kind ===
									ts.SyntaxKind.AmpersandAmpersandToken ||
									value.parent.operatorToken.kind ===
										ts.SyntaxKind.QuestionQuestionToken ||
									value.parent.operatorToken.kind ===
										ts.SyntaxKind.BarBarToken))))
				) {
					value = value.parent;
				}

				const parent = value.parent;
				let key = null;
				if (ts.isPropertyAssignment(parent) && parent.initializer === value) {
					key = parent.name.getText(ast).replace(/^["']|["']$/g, '');
					if (
						modulePath ===
							'components/InspectorPanel/CompositionMetadata.tsx' &&
						ts.isVariableDeclaration(parent.parent.parent) &&
						parent.parent.parent.name.getText(ast) === 'fieldLabels'
					) {
						key = 'aria-label';
					}
					if (
						modulePath === 'components/QuickSwitcher/NoResults.tsx' &&
						ts.isObjectLiteralExpression(parent.parent) &&
						ts.isVariableDeclaration(parent.parent.parent) &&
						parent.parent.parent.name.getText(ast) === 'MODE_TO_STRING'
					) {
						key = 'label';
					}
					if (
						modulePath === schemaModule &&
						!(
							key === 'description' &&
							ts.isVariableDeclaration(parent.parent.parent) &&
							parent.parent.parent.name.getText(ast) === 'playbackRateField'
						)
					) {
						const field = parent.parent.parent;
						const declaration = field?.parent?.parent;
						if (
							key !== 'description' ||
							!field ||
							!ts.isPropertyAssignment(field) ||
							!(
								ts.isStringLiteral(field.name) || ts.isIdentifier(field.name)
							) ||
							!sharedSchemaFields.has(field.name.text) ||
							!declaration ||
							!ts.isVariableDeclaration(declaration) ||
							!sharedSchemas.has(declaration.name.getText(ast))
						) {
							return;
						}
					}
					if (
						modulePath === packageInfoModule &&
						ts.isObjectLiteralExpression(parent.parent) &&
						ts.isVariableDeclaration(parent.parent.parent) &&
						parent.parent.parent.name.getText(ast) === 'descriptions'
					) {
						key = 'descriptions';
					}
				} else if (
					ts.isVariableDeclaration(parent) &&
					parent.initializer === value
				) {
					const variable = parent.name.getText(ast);
					const labelVariable = labelVariables[modulePath];
					const isKeyframeToggle =
						modulePath === 'components/Timeline/TimelineKeyframeControls.tsx' &&
						variable.startsWith('toggleKeyframeLabel');
					// Bun appends numeric suffixes to colliding bindings in a shared chunk.
					key = isKeyframeToggle
						? 'variable:toggleKeyframeLabel'
						: labelVariable &&
							  variable.startsWith(labelVariable) &&
							  /^\d*$/.test(variable.slice(labelVariable.length))
							? 'variable:' + labelVariable
							: 'variable:' + variable;
				} else if (ts.isTemplateSpan(parent) && parent.expression === value) {
					key = 'interpolation';
				} else if (
					ts.isReturnStatement(parent) &&
					parent.expression === value
				) {
					key = 'return';
				} else if (
					modulePath === 'components/keyboard-shortcuts.ts' &&
					ts.isCallExpression(parent) &&
					ts.isIdentifier(parent.expression) &&
					parent.arguments[0] === value &&
					(parent.expression.text === 'shortcut' ||
						parent.expression.text === 'fixedShortcut')
				) {
					key = 'shortcut:action';
				}
				if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression)) {
					if (
						modulePath === 'components/panel-menu-items.ts' &&
						parent.expression.text === 'panelItem' &&
						parent.arguments[1] === value
					) {
						key = 'label';
					}
					if (
						modulePath === 'components/CurrentCompositionSideEffects.tsx' &&
						parent.expression.text === 'setCurrentCanvasContentId' &&
						parent.arguments[0] === value
					) {
						key = 'title';
					}
					if (
						modulePath === compositionMenuModule &&
						parent.expression.text === 'showNotification' &&
						parent.arguments[0] === value
					) {
						key = 'notification';
					}
				}
				if (
					displayProperties.has(key) ||
					key === 'notification' ||
					(compositionFooterModules.has(modulePath) &&
						compositionFooterProperties.has(key)) ||
					(modulePath === createCompositionModule &&
						key === 'validationMessage') ||
					(modulePath === 'components/QuickSwitcher/QuickSwitcherContent.tsx' &&
						key === 'variable:placeholder') ||
					(modulePath === 'components/Modals.tsx' &&
						(key === 'confirmLabel' || key === 'cancelLabel')) ||
					(modulePath === 'components/CodingAgentButton.tsx' &&
						key === 'menuAriaLabel') ||
					(modulePath === packageInfoModule && key === 'descriptions') ||
					(modulePath === 'components/StudioSettings.tsx' &&
						(key === 'suffix' || key === 'variable:defaultLabel')) ||
					(modulePath === 'components/ExplorerPanelFooter.tsx' &&
						key === 'variable:sortDescription') ||
					(modulePath === 'components/panel-menu-items.ts' &&
						key === 'variable:destination') ||
					(Object.hasOwn(labelVariables, modulePath) &&
						key === 'variable:' + labelVariables[modulePath]) ||
					(modulePath === 'components/SkillsSettings.tsx' &&
						key === 'variable:installedLocation') ||
					key === 'shortcut:action' ||
					(modulePath === updatesSettingsModule &&
						(key === 'message' || key === 'variable:updateActionType')) ||
					(modulePath === 'components/SkillsSettings.tsx' &&
						key === 'variable:actionLabel')
				) {
					const spans = ts.isTemplateExpression(node) ? node.templateSpans : [];
					const message = ts.isTemplateExpression(node)
						? node.head.text +
							spans
								.map((span, index) => '{' + index + '}' + span.literal.text)
								.join('')
						: node.text;
					onMessage({modulePath, key, message, node, ast, spans});
				}
			}
		}

		ts.forEachChild(node, visit);
	}
	visit(ast);
}

function writeLocalized(output, start, end, translation, arrayRange = false) {
	const english = output.original.slice(start, end);
	output.overwrite(
		start,
		end,
		arrayRange
			? '...(remotionStudioLocaleIsChinese ? [' +
					translation +
					'] : [' +
					english +
					'])'
			: '(remotionStudioLocaleIsChinese ? ' +
					translation +
					' : ' +
					english +
					')',
	);
}

function translateMessage(
	translation,
	node,
	ast,
	spans,
	output,
	end = node.end,
	packageCount = null,
	translationForZero = null,
) {
	const start = node.getStart(ast);
	if (packageCount) {
		const [prefix, suffix, extra] = translation.split('{0}');
		if (suffix === undefined || extra !== undefined || !translationForZero) {
			throw new Error('Expected one package count placeholder');
		}
		const empty = translationForZero;
		if (!output) {
			return;
		}
		writeLocalized(
			output,
			start,
			end,
			packageCount +
				' === 0 ? ' +
				JSON.stringify(empty) +
				' : ' +
				JSON.stringify(prefix) +
				' + ' +
				packageCount +
				' + ' +
				JSON.stringify(suffix),
			true,
		);
		return;
	}
	if (spans.length === 0) {
		if (output) {
			writeLocalized(
				output,
				start,
				end,
				JSON.stringify(translation),
				end !== node.end,
			);
		}
		return;
	}

	const parts = translation.split(/\{(\d+)\}/g);
	const placeholders = parts.filter((_, index) => index % 2 === 1);
	if (
		placeholders.length !== spans.length ||
		placeholders.some((position, index) => position !== String(index))
	) {
		throw new Error(
			'Translation must retain the source placeholders in order: ' +
				translation,
		);
	}

	if (!output) {
		return;
	}

	output.appendLeft(start, '(remotionStudioLocaleIsChinese ? ');
	output.prependLeft(end, ' : ' + node.getText(ast) + ')');
	const literals = [node.head, ...spans.map((span) => span.literal)];
	for (const [index, literal] of literals.entries()) {
		const part = parts[index * 2];
		if (part === literal.text) {
			continue;
		}
		const start = literal.getStart(ast) + 1;
		const end = literal.end - (ts.isTemplateTail(literal) ? 1 : 2);
		const escaped = JSON.stringify(part).slice(1, -1).replace(/[`$]/g, '\\$&');
		if (start === end) {
			output.appendLeft(start, escaped);
		} else {
			output.overwrite(start, end, escaped);
		}
	}
}

module.exports = function translateStudio(source, inputMap) {
	this.addDependency(catalogPath);
	const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
	const {timelineDisplayNames, schemaDescriptions} = catalog;
	const output = new MagicString(source);
	let hasTimelineNames = false;
	let hasSchemaDescriptions = false;
	visitMessages(
		this.resourcePath,
		source,
		(file) => Object.hasOwn(catalog, file),
		({
			modulePath,
			key,
			message,
			node,
			ast,
			spans,
			end,
			packageCount,
			selector,
			agentName,
		}) => {
			if (sidebarPanels.has(modulePath) && message === 'selectedSidebarPanel') {
				const buttons = catalog[sidebarButtonsModule];
				const labels = {
					compositions: buttons.children.Compositions[0],
					assets: buttons.label.Assets[0],
					renders: buttons.label.Renders[0],
				};
				writeLocalized(
					output,
					node.getStart(ast),
					node.end,
					JSON.stringify(labels) + '[selectedSidebarPanel]',
				);
				return;
			}
			const messages = catalog[modulePath][key];
			const entry =
				messages && Object.hasOwn(messages, message) ? messages[message] : null;
			if (entry) {
				if (
					modulePath === 'components/InspectorPanel/GuideInspector.tsx' &&
					message === 'Add {0} guide'
				) {
					const orientation = spans[0].expression;
					const labels = catalog[modulePath].interpolation;
					output.overwrite(
						orientation.getStart(ast),
						orientation.end,
						JSON.stringify({
							horizontal: labels.Horizontal[0],
							vertical: labels.Vertical[0],
						}) +
							'[' +
							orientation.getText(ast) +
							']',
					);
				}
				if (
					modulePath === 'components/LicenseExplanation.tsx' &&
					message.startsWith('If used in an organization')
				) {
					const siblings = node.parent.elements;
					const space = siblings[siblings.indexOf(node) + 1];
					const period = siblings[siblings.indexOf(node) + 3];
					if (space?.text === ' ' && period?.text === '.') {
						writeLocalized(output, space.getStart(ast), space.end, '""');
						writeLocalized(output, period.getStart(ast), period.end, '"。"');
					}
				}
				if (
					(modulePath === 'components/RenderModal/ServerRenderModal.tsx' &&
						message === 'Render {0}') ||
					(modulePath === 'components/RenderModal/WebRenderModal.tsx' &&
						message === 'Render ')
				) {
					const mode =
						spans[0]?.expression ??
						node.parent.elements[node.parent.elements.indexOf(node) + 1];
					if (mode?.getText(ast) !== 'renderMode') {
						throw new Error('Unexpected render button');
					}
					const labels = catalog[modulePath].label;
					const modes = {
						video: labels.Video[0],
						audio: labels.Audio[0],
						still: labels.Still[0],
						sequence: labels['Image sequence']?.[0],
					};
					writeLocalized(
						output,
						node.getStart(ast),
						spans.length ? node.end : mode.end,
						JSON.stringify(entry[0].replace('{0}', '').trim()) +
							' + ' +
							JSON.stringify(modes) +
							'[renderMode]',
						spans.length === 0,
					);
					return;
				}
				if (
					modulePath === 'components/Timeline/TimelineLayerChildren.tsx' &&
					spans.length === 2
				) {
					const name = spans[1].expression;
					output.overwrite(
						name.getStart(ast),
						name.end,
						'((name) => name ? (remotionStudioLocaleTimelineNames[name] ?? name) + "的" : "")(sequence.displayName.trim() || sequence.controls?.componentName)',
					);
					hasTimelineNames = true;
				}
				if (
					modulePath === 'components/CodingAgentButton.tsx' &&
					(agentName || key === 'ariaLabel' || key === 'menuAriaLabel')
				) {
					const name =
						agentName ?? (key === 'menuAriaLabel' ? null : spans[1].expression);
					const action = agentName
						? node.getText(ast)
						: spans[0].expression.getText(ast);
					const open =
						catalog['components/AgentPrompt.tsx'].label['Open in'][0];
					const format = (value) =>
						name
							? JSON.stringify(value).replace(
									'{0}',
									'" + ' + name.getText(ast) + ' + "',
								)
							: JSON.stringify(value);
					writeLocalized(
						output,
						node.getStart(ast),
						end ?? node.end,
						'(' +
							action +
							' === ' +
							JSON.stringify(open) +
							' ? ' +
							format(entry[0]) +
							' : ' +
							format(entry[2]) +
							')',
						Boolean(agentName),
					);
					return;
				}
				if (
					modulePath === 'components/SidebarCollapserControls.tsx' &&
					message === '{0} {1} sidebar'
				) {
					const side = spans[1].expression;
					output.overwrite(
						side.getStart(ast),
						side.end,
						side.getText(ast) +
							' === "left" ? ' +
							JSON.stringify(entry[2]) +
							' : ' +
							JSON.stringify(entry[3]),
					);
				}
				translateMessage(
					selector ? `[aria-label=${JSON.stringify(entry[0])}]` : entry[0],
					node,
					ast,
					spans,
					output,
					end,
					packageCount,
					entry[2],
				);
				if (
					modulePath === settingsCatalogModule &&
					key === 'name' &&
					ts.isPropertyAssignment(node.parent) &&
					ts.isObjectLiteralExpression(node.parent.parent)
				) {
					const keywords = node.parent.parent.properties.find(
						(property) =>
							ts.isPropertyAssignment(property) &&
							property.name.getText(ast) === 'keywords',
					)?.initializer;
					if (keywords && ts.isStringLiteral(keywords)) {
						writeLocalized(
							output,
							keywords.getStart(ast),
							keywords.end,
							JSON.stringify(keywords.text + ' ' + message),
						);
					}
				}
			}
		},
		(_modulePath, node, ast) => {
			hasTimelineNames = true;
			const name = node.getText(ast);
			output.overwrite(
				node.getStart(ast),
				node.end,
				'(remotionStudioLocaleTimelineNames[' + name + '] ?? ' + name + ')',
			);
		},
		(node, ast) => {
			hasSchemaDescriptions = true;
			const description = node.getText(ast);
			output.overwrite(
				node.getStart(ast),
				node.end,
				'(remotionStudioLocaleSchemaDescriptions.get(key)?.get(' +
					description +
					') ?? ' +
					description +
					')',
			);
		},
		(modulePath, key, node, ast) => {
			if (key === 'value:sequenceDisplayName') {
				hasTimelineNames = true;
			}
			presentationRules[modulePath][key](node, ast, output, catalog);
		},
	);

	if (hasTimelineNames) {
		output.prepend(
			'const remotionStudioLocaleTimelineNames = remotionStudioLocaleIsChinese ? {__proto__: null, ...' +
				JSON.stringify(timelineDisplayNames) +
				'} : {__proto__: null};\n',
		);
	}
	if (hasSchemaDescriptions) {
		output.prepend(
			'const remotionStudioLocaleSchemaDescriptions = ' +
				localizedSchemaMap(schemaDescriptions) +
				';\n',
		);
	}

	if (!output.hasChanged()) {
		this.callback(null, source, inputMap);
		return;
	}

	output.prepend(
		'const remotionStudioLocaleIsChinese = typeof document !== "undefined" && document.documentElement.lang === "zh-CN";\n',
	);
	this.callback(
		null,
		output.toString(),
		JSON.parse(
			output
				.generateMap({
					source: this.resourcePath,
					includeContent: true,
					hires: 'boundary',
				})
				.toString(),
		),
	);
};

function checkSchemaCoverage(
	schemaDescriptions,
	schemaOptionLabels,
	staticDescriptions,
) {
	for (const file of [
		'core/src/interactivity-schema.ts',
		'core/src/canvas-image/CanvasImage.tsx',
		'effects/src/curves.ts',
		'rive/src/RemotionRiveCanvas.tsx',
		'rough-notation/src/Annotation.tsx',
		'studio/src/components/Timeline/TimelineFontWeightField.tsx',
	]) {
		const ast = ts.createSourceFile(
			file,
			fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'),
			ts.ScriptTarget.Latest,
			true,
		);
		const declarations = ast.statements
			.filter(ts.isVariableStatement)
			.flatMap((statement) => statement.declarationList.declarations);
		const requireTranslation = (node, key, message, dictionary) => {
			const entries = dictionary[key] ?? {};
			const translation = Object.hasOwn(entries, message)
				? entries[message]
				: null;
			if (
				typeof translation !== 'string' ||
				translation.trim() === '' ||
				/\?\?|\uFFFD/.test(translation)
			) {
				const {line} = ast.getLineAndCharacterOfPosition(node.getStart(ast));
				console.error(
					file +
						':' +
						(line + 1) +
						' / ' +
						key +
						' / ' +
						JSON.stringify(message) +
						': missing or invalid translation',
				);
				process.exitCode = 1;
			}
		};
		const visit = (node, schemaName) => {
			if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
				schemaName = node.name.text;
			}
			if (
				schemaName === 'FONT_WEIGHT_KEYWORDS' &&
				ts.isArrayLiteralExpression(node)
			) {
				for (const value of node.elements.filter(ts.isStringLiteral)) {
					requireTranslation(
						value,
						'style.fontWeight',
						value.text,
						schemaOptionLabels,
					);
				}
			}
			if (ts.isObjectLiteralExpression(node)) {
				let owner = node.parent;
				while (ts.isAsExpression(owner) || ts.isSatisfiesExpression(owner)) {
					owner = owner.parent;
				}
				const field =
					ts.isPropertyAssignment(owner) || ts.isVariableDeclaration(owner)
						? owner.name
						: null;
				if (field && (ts.isIdentifier(field) || ts.isStringLiteral(field))) {
					const key = ts.isVariableDeclaration(owner)
						? field.text.replace(/Field$/, '')
						: field.text;
					for (const property of node.properties.filter(
						ts.isPropertyAssignment,
					)) {
						const name = property.name.getText(ast);
						const value = property.initializer;
						if (name === 'description' && ts.isStringLiteral(value)) {
							const isStatic =
								file === 'core/src/interactivity-schema.ts' &&
								(schemaName === 'playbackRateField' ||
									(sharedSchemas.has(schemaName) &&
										sharedSchemaFields.has(key))) &&
								Object.hasOwn(staticDescriptions, value.text);
							if (!isStatic)
								requireTranslation(value, key, value.text, schemaDescriptions);
						}
						if (name !== 'variants') continue;
						const variants = ts.isIdentifier(value)
							? declarations.find(
									(declaration) =>
										ts.isIdentifier(declaration.name) &&
										declaration.name.text === value.text,
								)?.initializer
							: value;
						if (variants && ts.isObjectLiteralExpression(variants)) {
							for (const variant of variants.properties.filter(
								ts.isPropertyAssignment,
							)) {
								if (
									ts.isIdentifier(variant.name) ||
									ts.isStringLiteral(variant.name)
								) {
									requireTranslation(
										variant,
										key,
										variant.name.text,
										schemaOptionLabels,
									);
								}
							}
						}
					}
				}
			}
			ts.forEachChild(node, (child) => visit(child, schemaName));
		};
		visit(ast, null);
	}
}

if (require.main === module) {
	const {
		timelineDisplayNames,
		schemaDescriptions,
		assetSelector,
		schemaOptionLabels,
		...catalog
	} = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
	if (
		!timelineDisplayNames ||
		Object.keys(timelineDisplayNames).length === 0 ||
		Object.values(timelineDisplayNames).some(
			(label) => typeof label !== 'string' || label.trim() === '',
		)
	) {
		throw new Error('Expected non-empty timeline display names');
	}
	for (const name of requiredTimelineNames) {
		if (!Object.hasOwn(timelineDisplayNames, name)) {
			throw new Error('Missing Studio timeline display name: ' + name);
		}
	}
	const list = process.argv[2] === '--list';
	const missingOnly = list && process.argv.includes('--missing', 3);
	const filter = process.argv
		.slice(3)
		.filter((argument) => argument !== '--missing');
	const counts = new Map();
	const timelineNameCounts = new Map();
	const presentationCounts = new Map();
	let schemaDescriptionCount = 0;
	// Follow current entry points so stale hashed chunks from earlier builds are ignored.
	const files = new Set([sharedEsm]);
	for (const dir of [studioEsm, coreEsm]) {
		for (const name of fs.readdirSync(dir)) {
			if (name.endsWith('.mjs') && !/-[a-z0-9]{8}\.mjs$/.test(name)) {
				files.add(path.join(dir, name));
			}
		}
	}
	for (const file of files) {
		const source = fs.readFileSync(file, 'utf8');
		if (file !== sharedEsm) {
			for (const [, chunk] of source.matchAll(
				/(?:from\s*|import\s*\(?\s*)["']\.\/([^"'\/]+\.mjs)["']/g,
			)) {
				files.add(path.join(path.dirname(file), chunk));
			}
		}
		visitMessages(
			file,
			source,
			(modulePath) =>
				list
					? filter.length === 0 ||
						filter.some((pattern) => modulePath.includes(pattern))
					: Object.hasOwn(catalog, modulePath) ||
						Object.hasOwn(requiredProperties, modulePath),
			({modulePath, key, message, node, ast, spans, packageCount}) => {
				const id = JSON.stringify([modulePath, key, message]);
				const messages = catalog[modulePath]?.[key];
				const entry =
					messages && Object.hasOwn(messages, message)
						? messages[message]
						: null;
				if (entry && modulePath === 'components/CodingAgentButton.tsx') {
					const placeholders = key === 'menuAriaLabel' ? 0 : 1;
					for (const translation of [entry[0], entry[2]]) {
						if (
							typeof translation !== 'string' ||
							(translation.match(/\{0\}/g)?.length ?? 0) !== placeholders
						) {
							throw new Error(
								'Invalid coding agent button translation: ' + message,
							);
						}
					}
				} else if (entry) {
					translateMessage(
						entry[0],
						node,
						ast,
						spans,
						null,
						node.end,
						packageCount,
						entry[2],
					);
				} else if (
					!list &&
					requiredProperties[modulePath]?.includes(key) &&
					/[a-z]{2}/i.test(message)
				) {
					console.error(
						`${modulePath} / ${key} / ${JSON.stringify(message)}: missing translation`,
					);
					process.exitCode = 1;
				}
				counts.set(id, (counts.get(id) ?? 0) + 1);
			},
			list
				? null
				: (modulePath) => {
						timelineNameCounts.set(
							modulePath,
							(timelineNameCounts.get(modulePath) ?? 0) + 1,
						);
					},
			list
				? null
				: () => {
						schemaDescriptionCount++;
					},
			(modulePath, key) => {
				const id = JSON.stringify([modulePath, key]);
				presentationCounts.set(id, (presentationCounts.get(id) ?? 0) + 1);
			},
		);
	}

	if (list) {
		for (const [id, count] of [...counts].sort()) {
			const [modulePath, key, message] = JSON.parse(id);
			const messages = catalog[modulePath]?.[key];
			const isTranslated = messages && Object.hasOwn(messages, message);
			if (/[a-z]{2}/i.test(message) && (!missingOnly || !isTranslated)) {
				console.log(JSON.stringify([modulePath, key, message, count]));
			}
		}
	} else {
		if (schemaDescriptionCount !== 2) {
			console.error(
				`Expected 2 Studio schema description lookups, found ${schemaDescriptionCount}`,
			);
			process.exitCode = 1;
		}
		for (const [modulePath, expected] of [
			[timelineNameModule, 3],
			[timelineClipModule, 5],
		]) {
			const count = timelineNameCounts.get(modulePath) ?? 0;
			if (count < expected) {
				console.error(
					`${modulePath}: expected ${expected} timeline name lookups, found ${count}`,
				);
				process.exitCode = 1;
			}
		}
		for (const [modulePath, rules] of Object.entries(presentationRules)) {
			for (const key of Object.keys(rules)) {
				const count =
					presentationCounts.get(JSON.stringify([modulePath, key])) ?? 0;
				// Both the inspector title group and its rename input have an aria-label.
				const expected = key === 'aria-label:ariaLabel ?? value' ? 2 : 1;
				if (count !== expected) {
					console.error(
						`${modulePath} / ${key}: expected ${expected} display expressions, found ${count}`,
					);
					process.exitCode = 1;
				}
			}
		}
		checkSchemaCoverage(
			schemaDescriptions,
			schemaOptionLabels,
			catalog[schemaModule].description,
		);
		let total = 0;
		for (const [file, properties] of Object.entries(catalog)) {
			for (const [key, messages] of Object.entries(properties)) {
				for (const [message, [translation, expected = 1]] of Object.entries(
					messages,
				)) {
					if (/\?\?|\uFFFD/.test(translation)) {
						throw new Error(
							`Invalid translation in ${file} / ${key} / ${message}`,
						);
					}
					const count = counts.get(JSON.stringify([file, key, message])) ?? 0;
					total++;
					if (count !== expected) {
						console.error(
							`${file} / ${key} / ${JSON.stringify(message)}: expected ${expected}, found ${count}`,
						);
						process.exitCode = 1;
					}
				}
			}
		}
		if (!process.exitCode) {
			console.log(`Checked ${total} Studio translation entries.`);
		}
	}
}
