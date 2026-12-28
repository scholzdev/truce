import * as TRUCE from 'truce';
import * as TSL from 'truce/tsl';
import { EventDispatcher } from 'truce';
import { generateDeclarations } from '../utils/CodeEditorUtils.js';
import { formatCode } from '../code/CodeFormatter.js';

let _monaco;
let _monacoConfigured = false;
let _currentImportedSymbolsStr = '';

const tslConstants = new Set();
const tslFunctions = new Set();
const tslChaining = new Set();

const buildRegex = ( words, prefix = '', suffix = '\\b' ) => {

	const escaped = Array.from( words )
		.map( w => w.replace( /[-\/\\^$*+?.()|[\]{}]/g, '\\$&' ) )
		.sort( ( a, b ) => b.length - a.length );
	return new RegExp( `${prefix}(${escaped.join( '|' )})${suffix}` );

};

const updateTokenizerForCode = async () => {

	try {

		const importedSymbols = new Set();
		const importRegex = /import\s*\{([^}]+)\}\s*from\s*['"](?:truce\/tsl|truce\/addons\/tsl\/[^'"]+)['"]/g;

		// Gather imports from all open models in Monaco
		_monaco.editor.getModels().forEach( model => {

			const langId = model.getLanguageId();
			if ( langId === 'javascript' || langId === 'typescript' ) {

				let match;
				importRegex.lastIndex = 0;
				while ( ( match = importRegex.exec( model.getValue() ) ) !== null ) {

					match[ 1 ].split( ',' ).forEach( s => {

						const trimmed = s.trim();
						if ( trimmed ) importedSymbols.add( trimmed );

					} );

				}

			}

		} );

		const importedSymbolsStr = Array.from( importedSymbols ).sort().join( ',' );
		if ( importedSymbolsStr === _currentImportedSymbolsStr ) {

			return;

		}

		_currentImportedSymbolsStr = importedSymbolsStr;

		const activeConstants = Array.from( tslConstants ).filter( key => importedSymbols.has( key ) );
		const activeFunctions = Array.from( tslFunctions ).filter( key => importedSymbols.has( key ) );

		const allLangs = _monaco.languages.getLanguages();
		for ( const langId of [ 'javascript', 'typescript' ] ) {

			const langDef = allLangs.find( ( { id } ) => id === langId );
			if ( langDef && typeof langDef.loader === 'function' ) {

				const langMod = await langDef.loader();
				const lang = langMod.language;

				if ( lang && lang.tokenizer && lang.tokenizer.root ) {

					// Clean previous rules
					lang.tokenizer.root = lang.tokenizer.root.filter( rule => {

						if ( Array.isArray( rule ) ) {

							const action = rule[ 1 ];
							if ( typeof action === 'string' ) {

								return action !== 'tsl-function-symbol' && action !== 'tsl-constant-symbol';

							} else if ( Array.isArray( action ) ) {

								return ! action.includes( 'tsl-chained-symbol' );

							}

						}

						return true;

					} );

					// Register new rules
					if ( tslChaining.size > 0 ) {

						lang.tokenizer.root.unshift( [ buildRegex( tslChaining, '(\\.)' ), [ 'delimiter', 'tsl-chained-symbol' ]] );

					}

					if ( activeFunctions.length > 0 ) {

						lang.tokenizer.root.unshift( [ buildRegex( activeFunctions, '\\b' ), 'tsl-function-symbol' ] );

					}

					if ( activeConstants.length > 0 ) {

						lang.tokenizer.root.unshift( [ buildRegex( activeConstants, '\\b' ), 'tsl-constant-symbol' ] );

					}

					_monaco.languages.setMonarchTokensProvider( langId, lang );

				}

			}

		}

	} catch ( e ) {

		console.error( 'Failed to update Monaco tokenizer for TSL imports', e );

	}

};

const ADDONS_TSL_IMPORTS = {

	// display
	hashBlur: 'truce/addons/tsl/display/hashBlur.js',
	gaussianBlur: 'truce/addons/tsl/display/GaussianBlurNode.js',
	premultipliedGaussianBlur: 'truce/addons/tsl/display/GaussianBlurNode.js',
	boxBlur: 'truce/addons/tsl/display/boxBlur.js',
	radialBlur: 'truce/addons/tsl/display/radialBlur.js',
	depthAwareBlur: 'truce/addons/tsl/display/depthAwareBlur.js',
	depthAwareBlend: 'truce/addons/tsl/display/depthAwareBlend.js',
	bilateralBlur: 'truce/addons/tsl/display/BilateralBlurNode.js',
	afterImage: 'truce/addons/tsl/display/AfterImageNode.js',
	anaglyphPass: 'truce/addons/tsl/display/AnaglyphPassNode.js',
	bleachBypass: 'truce/addons/tsl/display/BleachBypass.js',
	bloom: 'truce/addons/tsl/display/BloomNode.js',
	crt: 'truce/addons/tsl/display/CRT.js',
	chromaticAberration: 'truce/addons/tsl/display/ChromaticAberrationNode.js',
	denoise: 'truce/addons/tsl/display/DenoiseNode.js',
	depthOfField: 'truce/addons/tsl/display/DepthOfFieldNode.js',
	dof: 'truce/addons/tsl/display/DepthOfFieldNode.js',
	dotScreen: 'truce/addons/tsl/display/DotScreenNode.js',
	film: 'truce/addons/tsl/display/FilmNode.js',
	fsr1: 'truce/addons/tsl/display/FSR1Node.js',
	fxaa: 'truce/addons/tsl/display/FXAANode.js',
	godrays: 'truce/addons/tsl/display/GodraysNode.js',
	gtao: 'truce/addons/tsl/display/GTAONode.js',
	importanceSampledEnvironment: 'truce/addons/tsl/display/ImportanceSampledEnvironment.js',
	lensflare: 'truce/addons/tsl/display/LensflareNode.js',
	lut3D: 'truce/addons/tsl/display/Lut3DNode.js',
	motionBlur: 'truce/addons/tsl/display/MotionBlur.js',
	outline: 'truce/addons/tsl/display/OutlineNode.js',
	parallaxBarrierPass: 'truce/addons/tsl/display/ParallaxBarrierPassNode.js',
	pixelationPass: 'truce/addons/tsl/display/PixelationPassNode.js',
	recurrentDenoise: 'truce/addons/tsl/display/RecurrentDenoiseNode.js',
	retroPass: 'truce/addons/tsl/display/RetroPassNode.js',
	rgbShift: 'truce/addons/tsl/display/RGBShiftNode.js',
	sepia: 'truce/addons/tsl/display/Sepia.js',
	shape: 'truce/addons/tsl/display/Shape.js',
	sharpen: 'truce/addons/tsl/display/SharpenNode.js',
	smaa: 'truce/addons/tsl/display/SMAANode.js',
	sobelOperator: 'truce/addons/tsl/display/SobelOperatorNode.js',
	ssaaPass: 'truce/addons/tsl/display/SSAAPassNode.js',
	ssao: 'truce/addons/tsl/display/SSAONode.js',
	ssgi: 'truce/addons/tsl/display/SSGINode.js',
	ssr: 'truce/addons/tsl/display/SSRNode.js',
	sss: 'truce/addons/tsl/display/SSSNode.js',
	stereoCompositePass: 'truce/addons/tsl/display/StereoCompositePassNode.js',
	stereoPass: 'truce/addons/tsl/display/StereoPassNode.js',
	taau: 'truce/addons/tsl/display/TAAUNode.js',
	temporalReproject: 'truce/addons/tsl/display/TemporalReprojectNode.js',
	traa: 'truce/addons/tsl/display/TRAANode.js',
	transition: 'truce/addons/tsl/display/TransitionNode.js',

	// math
	bayer16: 'truce/addons/tsl/math/Bayer.js',
	bayerDither: 'truce/addons/tsl/math/Bayer.js',
	curlNoise: 'truce/addons/tsl/math/curlNoise.js',
	snoise: 'truce/addons/tsl/math/curlNoise.js',
	snoiseVec3: 'truce/addons/tsl/math/curlNoise.js',

	// utils
	getGroundProjectedNormal: 'truce/addons/tsl/utils/GroundedSkybox.js',
	RaymarchingBox: 'truce/addons/tsl/utils/Raymarching.js',
	bindAnalyticNoise: 'truce/addons/tsl/utils/RNoise.js',
	softParticles: 'truce/addons/tsl/utils/SoftParticles.js'
};

let _monacoLoaderPromise = null;

function ensureMonaco() {

	if ( _monaco ) return Promise.resolve( _monaco );
	if ( _monacoLoaderPromise ) return _monacoLoaderPromise;

	_monacoLoaderPromise = new Promise( ( resolve, reject ) => {

		const script = document.createElement( 'script' );
		script.src = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs/loader.js';
		script.onload = () => {

			require.config( { paths: { 'vs': 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs' } } );
			require( [ 'vs/editor/editor.main' ], () => {

				_monaco = window.monaco;

				resolve( _monaco );

			}, reject );

		};

		script.onerror = reject;
		document.head.appendChild( script );

	} );

	return _monacoLoaderPromise;

}

class CodeEditor extends EventDispatcher {

	constructor( { container, value = '', readOnly = false, language = 'javascript', scrollable = true } = {} ) {

		super();

		this.container = container;
		this.value = value;
		this.readOnly = readOnly;
		this.language = language;
		this.scrollable = scrollable;

		this.editor = null;
		this.isProgrammaticChange = false;

		this._initMonaco();

	}

	_initMonaco() {

		ensureMonaco().then( () => {

			if ( ! _monacoConfigured ) {

				_monaco.editor.defineTheme( 'chatgpt-dark', {
					base: 'vs-dark',
					inherit: true,
					rules: [
						{ token: 'tsl-constant-symbol', foreground: '#00aeff' },
						{ token: 'tsl-function-symbol', foreground: '#dcdcaa' },
						{ token: 'tsl-chained-symbol', foreground: '#59d592' }
					],
					colors: {
						'editor.background': '#15151a',
						'editor.lineHighlightBackground': '#2a2a33'
					}
				} );

				// Gather TSL keywords dynamically once on configuration
				try {

					// 1. Gather keys from TSL
					Object.keys( TSL ).forEach( key => {

						if ( /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test( key ) ) {

							const val = TSL[ key ];
							if ( typeof val === 'function' ) {

								tslFunctions.add( key );

							} else {

								tslConstants.add( key );

							}

						}

					} );

					// 2. Gather only methods (functions) from TRUCE.Node.prototype to support chaining
					if ( TRUCE.Node && TRUCE.Node.prototype ) {

						let proto = TRUCE.Node.prototype;
						while ( proto && proto !== Object.prototype ) {

							Object.getOwnPropertyNames( proto ).forEach( name => {

								if ( name === 'constructor' || name.startsWith( '_' ) ) return;

								if ( /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test( name ) ) {

									const desc = Object.getOwnPropertyDescriptor( proto, name );
									if ( desc && ! desc.get && ! desc.set && typeof desc.value === 'function' ) {

										tslChaining.add( name );

									}

								}

							} );
							proto = Object.getPrototypeOf( proto );

						}

					}

					// 3. Gather keys from TSL Addons
					Object.keys( ADDONS_TSL_IMPORTS ).forEach( key => {

						if ( /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test( key ) ) {

							tslFunctions.add( key );

						}

					} );

				} catch ( e ) {

					console.error( 'Failed to populate TSL keyword sets', e );

				}

				// Register completion provider for TSL and TRUCE auto-imports
				const suggestionsTemplates = [];

				const customSnippets = [
					{
						label: 'Fn',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Function (Object parameters)',
						insertText: 'Fn( ( { ${1:arg} } ) => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'Fn',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Function (Array parameters)',
						insertText: 'Fn( ( [ ${1:arg} ] ) => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'If',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Conditional branch',
						insertText: 'If( ${1:condition}, () => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'ElseIf',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL ElseIf chain',
						insertText: 'ElseIf( ${1:condition}, () => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
					},
					{
						label: 'Else',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Else chain',
						insertText: 'Else( () => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
					},
					{
						label: 'Loop',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Loop (count)',
						insertText: 'Loop( ${1:count}, ( { i } ) => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'Loop',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Loop (range)',
						insertText: 'Loop( { start: ${1:int( 0 )}, end: ${2:int( 10 )}, type: \'int\' }, ( { i } ) => {\n\t${0}\n} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'Switch',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL Switch-Case',
						insertText: 'Switch( ${1:value} )\n\t.Case( ${2:0}, () => {\n\t\t${3}\n\t} )\n\t.Default( () => {\n\t\t${4}\n\t} );',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					},
					{
						label: 'uniform',
						kind: _monaco.languages.CompletionItemKind.Snippet,
						detail: 'TSL uniform variable',
						insertText: 'uniform( ${1:value} )',
						insertTextRules: _monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
						moduleName: 'truce/tsl'
					}
				];

				const overriddenKeys = new Set( customSnippets.map( snippet => snippet.label ) );

				customSnippets.forEach( snippet => suggestionsTemplates.push( snippet ) );

				suggestionsTemplates.push( {
					label: 'TRUCE',
					kind: _monaco.languages.CompletionItemKind.Module,
					detail: 'Auto-import TRUCE namespace',
					insertText: 'TRUCE',
					moduleName: 'truce-namespace'
				} );

				Object.keys( TSL ).forEach( key => {

					if ( /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test( key ) ) {

						if ( overriddenKeys.has( key ) ) return;

						const val = TSL[ key ];
						let kind = _monaco.languages.CompletionItemKind.Variable;
						if ( typeof val === 'function' ) {

							kind = _monaco.languages.CompletionItemKind.Function;

						}

						suggestionsTemplates.push( {
							label: key,
							kind: kind,
							detail: 'Auto-import from truce/tsl',
							insertText: key,
							moduleName: 'truce/tsl'
						} );

					}

				} );

				Object.keys( TRUCE ).forEach( key => {

					if ( /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test( key ) ) {

						const val = TRUCE[ key ];
						let kind = _monaco.languages.CompletionItemKind.Variable;
						if ( typeof val === 'function' ) {

							if ( key[ 0 ] === key[ 0 ].toUpperCase() ) {

								kind = _monaco.languages.CompletionItemKind.Class;

							} else {

								kind = _monaco.languages.CompletionItemKind.Function;

							}

						}

						suggestionsTemplates.push( {
							label: key,
							kind: kind,
							detail: 'Auto-import from truce',
							insertText: key,
							moduleName: 'truce'
						} );

					}

				} );

				Object.entries( ADDONS_TSL_IMPORTS ).forEach( ( [ key, modulePath ] ) => {

					let kind = _monaco.languages.CompletionItemKind.Function;
					if ( key[ 0 ] === key[ 0 ].toUpperCase() ) {

						kind = _monaco.languages.CompletionItemKind.Class;

					}

					suggestionsTemplates.push( {
						label: key,
						kind: kind,
						detail: `Auto-import from ${modulePath}`,
						insertText: key,
						moduleName: modulePath
					} );

				} );

				_monaco.languages.registerCompletionItemProvider( 'javascript', {

					provideCompletionItems: ( model, position ) => {

						const word = model.getWordUntilPosition( position );
						const range = {
							startLineNumber: position.lineNumber,
							endLineNumber: position.lineNumber,
							startColumn: word.startColumn,
							endColumn: word.endColumn
						};

						const hasImportForSymbol = ( code, symbol, moduleName ) => {

							const baseSymbol = symbol.split( '.' )[ 0 ];
							const escapedModule = moduleName.replace( /[-\/\\^$*+?.()|[\]{}]/g, '\\$&' );
							const regex = new RegExp( `import\\s+\\{([^\\}]*\\b${baseSymbol}\\b[^\\}]*)\\}\\s+from\\s+['"]${escapedModule}['"]` );
							return regex.test( code );

						};

						const getAdditionalTextEdits = ( model, symbol, moduleName ) => {

							const code = model.getValue();

							if ( symbol === 'TRUCE' || moduleName === 'truce-namespace' ) {

								const hasTruceImport = /import\s+\*\s+as\s+TRUCE\s+from\s+['"](?:three|truce)(?:|\/webgpu)['"];?/.test( code );
								if ( hasTruceImport ) return [];

								return [
									{
										range: new _monaco.Range( 1, 1, 1, 1 ),
										text: 'import * as TRUCE from \'truce\';\n'
									}
								];

							}

							const baseSymbol = symbol.split( '.' )[ 0 ];
							if ( hasImportForSymbol( code, baseSymbol, moduleName ) ) {

								return [];

							}

							const escapedModule = moduleName.replace( /[-\/\\^$*+?.()|[\]{}]/g, '\\$&' );
							const importRegex = new RegExp( `import\\s+\\{([^\\}]*)\\}\\s+from\\s+['"]${escapedModule}['"];?`, 'g' );
							const match = importRegex.exec( code );

							if ( match ) {

								const existingImportsStr = match[ 1 ];
								const startIdx = match.index;
								const endIdx = importRegex.lastIndex;

								const symbolList = existingImportsStr.split( ',' ).map( s => s.trim() ).filter( Boolean );
								if ( ! symbolList.includes( baseSymbol ) ) {

									symbolList.push( baseSymbol );

								}

								const newImportStatement = `import { ${symbolList.join( ', ' )} } from '${moduleName}';`;

								const startPos = model.getPositionAt( startIdx );
								const endPos = model.getPositionAt( endIdx );

								return [
									{
										range: new _monaco.Range( startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column ),
										text: newImportStatement
									}
								];

							} else {

								return [
									{
										range: new _monaco.Range( 1, 1, 1, 1 ),
										text: `import { ${baseSymbol} } from '${moduleName}';\n`
									}
								];

							}

						};

						const lineContent = model.getLineContent( position.lineNumber );
						const textBeforeCursor = lineContent.substring( 0, position.column - 1 );
						const isNewKeyword = /\bnew\s+[a-zA-Z0-9_$]*$/.test( textBeforeCursor );

						let filteredTemplates = suggestionsTemplates;
						if ( isNewKeyword ) {

							filteredTemplates = suggestionsTemplates.filter( item => item.moduleName !== 'truce/tsl' );

						}

						const suggestions = filteredTemplates.map( item => ( {
							label: item.label,
							kind: item.kind,
							detail: item.detail,
							insertText: item.insertText,
							insertTextRules: item.insertTextRules,
							range: range,
							additionalTextEdits: item.moduleName ? getAdditionalTextEdits( model, item.label, item.moduleName ) : []
						} ) );

						return { suggestions };

					}

				} );

				// Configure TypeScript/JavaScript language service settings
				const typescriptDefaults = _monaco.languages.typescript.javascriptDefaults;

				typescriptDefaults.setCompilerOptions( {
					target: _monaco.languages.typescript.ScriptTarget.ES2020,
					allowNonTsExtensions: true,
					checkJs: true,
					moduleResolution: _monaco.languages.typescript.ModuleResolutionKind.NodeJs,
					allowSyntheticDefaultImports: true,
					autoImportSuggestions: false
				} );

				typescriptDefaults.setDiagnosticsOptions( {
					noSemanticValidation: true,
					noSyntaxValidation: false
				} );

				// Procedurally generate and register type definitions
				const dtsContent = generateDeclarations( TRUCE, TSL, ADDONS_TSL_IMPORTS );

				typescriptDefaults.addExtraLib( dtsContent, 'ts:three-tsl.d.ts' );

				// Register formatting provider
				_monaco.languages.registerDocumentFormattingEditProvider( 'javascript', {

					provideDocumentFormattingEdits: ( model ) => {

						const formatted = formatCode( model.getValue() );

						return [
							{
								range: model.getFullModelRange(),
								text: formatted
							}
						];

					}

				} );

				_monacoConfigured = true;

			}

			let options;

			if ( this.readOnly ) {

				options = {
					value: this.value,
					language: this.language,
					theme: 'chatgpt-dark',
					automaticLayout: true,
					readOnly: true,
					minimap: { enabled: false },
					scrollBeyondLastLine: false,
					renderLineHighlight: 'none',
					hideCursorInOverviewRuler: true,
					overviewRulerBorder: false,
					fontSize: 13,
					fontFamily: '\'Fira Code\', monospace',
					tabSize: 4,
					insertSpaces: false,
					detectIndentation: false,
					padding: { top: 12, bottom: 12 },
					scrollbar: {
						vertical: 'hidden',
						horizontal: 'auto'
					},
					bracketPairColorization: { enabled: true },
					cursorBlinking: 'smooth',
					smoothScrolling: true
				};

			} else {

				options = {
					value: this.value,
					language: this.language,
					theme: 'chatgpt-dark',
					minimap: { enabled: false },
					automaticLayout: true,
					fixedOverflowWidgets: true,
					fontSize: 13,
					fontFamily: '\'Fira Code\', monospace',
					tabSize: 4,
					padding: { top: 16, bottom: 16 },
					insertSpaces: false,
					detectIndentation: false,
					snippetSuggestions: 'top',
					bracketPairColorization: { enabled: true },
					cursorBlinking: 'smooth',
					smoothScrolling: true
				};

			}

			if ( ! this.scrollable ) {

				options.scrollBeyondLastLine = false;
				options.scrollbar = {
					vertical: 'hidden',
					horizontal: 'auto',
					handleMouseWheel: false,
					alwaysConsumeMouseWheel: false
				};

			}

			this.editor = _monaco.editor.create( this.container, options );

			const model = this.editor.getModel();
			if ( model ) {

				model.updateOptions( {
					tabSize: 4,
					insertSpaces: false,
					detectIndentation: false,
					trimAutoWhitespace: true
				} );

			}

			// Dynamic TSL syntax highlighting updates based on file imports
			const updateHighlights = () => {

				if ( this.language === 'javascript' || this.language === 'typescript' ) {

					updateTokenizerForCode();

				}

			};

			if ( ! this.readOnly ) {

				this.editor.onDidChangeModelContent( () => {

					updateHighlights();

					if ( this.readOnly || this.isProgrammaticChange ) return;

					this.dispatchEvent( { type: 'change', value: this.editor.getValue() } );

				} );

			}

			updateHighlights();

			if ( ! this.scrollable ) {

				const updateHeight = () => {

					const contentHeight = this.editor.getContentHeight();
					this.container.style.height = `${contentHeight}px`;
					this.editor.layout();

				};

				this.editor.onDidContentSizeChange( updateHeight );
				updateHeight();

				this._wheelListener = ( event ) => {

					const scrollParent = this.container.closest( '#content-area' ) || this.container.closest( '.custom-scrollbar' ) || document.documentElement;
					if ( scrollParent ) {

						scrollParent.scrollTop += event.deltaY;
						event.preventDefault();

					}

				};

				this.container.addEventListener( 'wheel', this._wheelListener, { passive: false } );

				let startX = 0;
				let startY = 0;
				let lastY = 0;
				let isScrolling = false;

				this._touchStartListener = ( event ) => {

					if ( event.touches.length === 1 ) {

						startX = event.touches[ 0 ].clientX;
						startY = event.touches[ 0 ].clientY;
						lastY = startY;
						isScrolling = false;

					}

				};

				this._touchMoveListener = ( event ) => {

					if ( event.touches.length === 1 ) {

						const currentX = event.touches[ 0 ].clientX;
						const currentY = event.touches[ 0 ].clientY;
						const totalDeltaY = Math.abs( currentY - startY );
						const totalDeltaX = Math.abs( currentX - startX );

						if ( isScrolling || ( totalDeltaY > 5 && totalDeltaY > totalDeltaX ) ) {

							isScrolling = true;

							const deltaY = lastY - currentY;
							lastY = currentY;

							const scrollParent = this.container.closest( '#content-area' ) || this.container.closest( '.custom-scrollbar' ) || document.documentElement;
							if ( scrollParent ) {

								scrollParent.scrollTop += deltaY;

							}

							event.preventDefault();
							event.stopPropagation();

						}

					}

				};

				this.container.addEventListener( 'touchstart', this._touchStartListener, { capture: true, passive: true } );
				this.container.addEventListener( 'touchmove', this._touchMoveListener, { capture: true, passive: false } );

			}

			document.fonts.ready.then( () => {

				_monaco.editor.remeasureFonts();
				if ( ! this.scrollable && this.editor ) {

					const contentHeight = this.editor.getContentHeight();
					this.container.style.height = `${contentHeight}px`;
					this.editor.layout();

				}

			} );

			this.dispatchEvent( { type: 'init' } );

		} );

	}

	getValue() {

		if ( ! this.editor ) return this.value;
		return this.editor.getValue();

	}

	setValue( value ) {

		if ( ! this.editor ) {

			this.value = value;
			return;

		}

		this.isProgrammaticChange = true;

		try {

			this.editor.setValue( value );

			const model = this.editor.getModel();
			if ( model ) {

				model.updateOptions( {
					tabSize: 4,
					insertSpaces: false,
					detectIndentation: false,
					trimAutoWhitespace: true
				} );

			}

			this.editor.setScrollTop( 0 );
			this.editor.setScrollLeft( 0 );
			this.editor.setPosition( { lineNumber: 1, column: 1 } );

		} finally {

			this.isProgrammaticChange = false;

		}

		// Update highlights after setting the value
		if ( this.language === 'javascript' || this.language === 'typescript' ) {

			updateTokenizerForCode();

		}

	}

	setReadOnly( readOnly ) {

		this.readOnly = readOnly;

		if ( this.editor ) {

			this.editor.updateOptions( {
				readOnly: readOnly,
				renderLineHighlight: readOnly ? 'none' : 'line',
				hideCursorInOverviewRuler: readOnly,
				overviewRulerBorder: ! readOnly
			} );

		}

	}

	format( formatted ) {

		if ( ! this.editor || this.readOnly ) return;
		const model = this.editor.getModel();
		this.isProgrammaticChange = true;
		try {

			this.editor.executeEdits( 'clean-and-format', [ {
				range: model.getFullModelRange(),
				text: formatted,
				forceMoveMarkers: true
			} ] );

		} finally {

			this.isProgrammaticChange = false;

		}

	}

	layout() {

		if ( this.editor ) this.editor.layout();

	}

	focus() {

		if ( this.editor ) this.editor.focus();

	}

	revealLine( line, column = 1 ) {

		if ( ! this.editor ) return;
		this.editor.revealLineInCenter( line );
		this.editor.setPosition( { lineNumber: line, column: column } );
		this.editor.focus();

	}

	clearMarkers() {

		if ( ! this.editor || ! _monaco ) return;
		_monaco.editor.setModelMarkers( this.editor.getModel(), 'tsl', [] );

	}

	setErrorMarker( line, column, message ) {

		if ( ! this.editor || ! _monaco ) return;
		const lineCount = this.editor.getModel().getLineCount();
		if ( line <= lineCount ) {

			_monaco.editor.setModelMarkers( this.editor.getModel(), 'tsl', [ {
				startLineNumber: line,
				startColumn: column || 1,
				endLineNumber: line,
				endColumn: ( column || 1 ) + 100,
				message: message,
				severity: _monaco.MarkerSeverity.Error
			} ] );

		}

	}

	dispose() {

		if ( this._wheelListener ) {

			this.container.removeEventListener( 'wheel', this._wheelListener );
			this._wheelListener = null;

		}

		if ( this._touchStartListener ) {

			this.container.removeEventListener( 'touchstart', this._touchStartListener, { capture: true } );
			this._touchStartListener = null;

		}

		if ( this._touchMoveListener ) {

			this.container.removeEventListener( 'touchmove', this._touchMoveListener, { capture: true } );
			this._touchMoveListener = null;

		}

		if ( this.editor ) {

			this.editor.dispose();
			this.editor = null;

		}

	}

}

export { CodeEditor };
