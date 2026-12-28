import fs from 'fs';
import path from 'path';
import TurndownService from 'turndown';

// Read package.json to get current version
const packageJson = JSON.parse( fs.readFileSync( 'package.json', 'utf8' ) );
const version = packageJson.version;

// Read the TSL guide; its <page> markers split it into site pages, the flat text uses headings instead.
const tslSpec = fs.readFileSync( 'tsl/content/Guide.md', 'utf8' )
	.replace( /^<page name="([^"]*)">$/gm, '## $1' )
	.replace( /^<\/page>\n?/gm, '' )
	.replace( /\n{3,}/g, '\n\n' );

// Setup Turndown for HTML to Markdown conversion
const turndown = new TurndownService( {
	headingStyle: 'atx',
	codeBlockStyle: 'fenced'
} );

// Code blocks - assume JavaScript
turndown.addRule( 'codeBlocks', {
	filter: [ 'pre' ],
	replacement: function ( content ) {

		return '\n```js\n' + content.trim() + '\n```\n';

	}
} );

// Simplify member/method headings: ".[name](#name)" -> ".name"
turndown.addRule( 'memberHeadings', {
	filter: function ( node ) {

		return node.tagName === 'H3' && node.classList.contains( 'name' );

	},
	replacement: function ( content, node ) {

		// Extract the clean signature without anchor links
		let text = node.textContent.trim();
		// Clean up extra whitespace
		text = text.replace( /\s+/g, ' ' );
		return '\n### ' + text + '\n';

	}
} );

// Simplify type signatures in spans
turndown.addRule( 'typeSignatures', {
	filter: function ( node ) {

		return node.tagName === 'SPAN' && node.classList.contains( 'type-signature' );

	},
	replacement: function ( content, node ) {

		// Just return the text content without links
		return ' : ' + node.textContent.trim();

	}
} );

// Clean up inheritance chain (p.inheritance)
turndown.addRule( 'inheritance', {
	filter: function ( node ) {

		return node.tagName === 'P' && node.classList.contains( 'inheritance' );

	},
	replacement: function ( content, node ) {

		// Convert to simple text chain
		const text = node.textContent.trim();
		if ( ! text ) return '';
		return '*Inheritance: ' + text + '*\n\n';

	}
} );

// Root llms.txt - simple pointer file
const rootLlms = `# Truce

> Truce is a cross-browser JavaScript library for creating 3D graphics using WebGL and WebGPU.

See the full documentation for LLMs at: https://github.com/scholzdev/truce

For complete inline documentation including TSL: https://github.com/scholzdev/truce
`;

// Docs llms.txt - main documentation index with instructions
const docsLlms = `# Truce

> Truce is a cross-browser JavaScript library for creating 3D graphics using WebGL and WebGPU.

## Instructions for Large Language Models

When generating Truce code, follow these guidelines:

### 1. Use Import Maps (Not Old CDN Patterns)

WRONG - outdated pattern:
\`\`\`html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
\`\`\`

CORRECT - modern pattern (\`./truce/\` is a clone of https://github.com/scholzdev/truce. There is no CDN, and \`truce\` in the npm registry is another package):
\`\`\`html
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.module.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
<script type="module">
import * as TRUCE from 'truce';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';
</script>
\`\`\`

### 2. Choosing Between WebGLRenderer and WebGPURenderer

Truce maintains both renderers:

**Use WebGLRenderer** (default, mature):
- Maximum browser compatibility
- Well-established, many years of development
- Most examples and tutorials use this

\`\`\`js
import * as TRUCE from 'truce';
const renderer = new TRUCE.WebGLRenderer();
\`\`\`

**Use WebGPURenderer** (automatically falls back to WebGL 2) when you need:
- Custom shaders/materials using TSL (Truce Shading Language)
- Compute shaders
- Advanced node-based materials
- Modern post-processing via \`RenderPipeline\` and TSL display nodes (for ambient occlusion, \`GTAOPass\`, \`SAOPass\`, and \`SSAOPass\` have been removed; use \`ao()\` from \`truce/addons/tsl/display/GTAONode.js\` or \`ssao()\` from \`truce/addons/tsl/display/SSAONode.js\` fed from an opaque pre-pass into \`builtinAOContext()\`, as in \`examples/webgpu_postprocessing_ao.html\`)

With import maps, WebGPURenderer pages map \`truce\` to the WebGPU build and add the \`truce/webgpu\` and \`truce/tsl\` entries:
\`\`\`html
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.webgpu.js",
    "truce/webgpu": "./truce/build/truce.webgpu.js",
    "truce/tsl": "./truce/build/truce.tsl.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
\`\`\`

\`\`\`js
import * as TRUCE from 'truce/webgpu';
const renderer = new TRUCE.WebGPURenderer();
await renderer.init();
\`\`\`

### 3. TSL (Truce Shading Language)

When using WebGPURenderer, use TSL instead of raw GLSL for custom materials:

\`\`\`js
import * as TRUCE from 'truce/webgpu';
import { texture, uv, color } from 'truce/tsl';

const material = new TRUCE.MeshStandardNodeMaterial();
material.colorNode = texture( myTexture ).mul( color( 0xff0000 ) );
\`\`\`

TSL benefits:
- Works with both WebGL and WebGPU backends
- No string manipulation or onBeforeCompile hacks
- Type-safe, composable shader nodes
- Automatic optimization

### 4. NodeMaterial Classes (for WebGPU/TSL)

When using TSL, use node-based materials:
- MeshBasicNodeMaterial
- MeshStandardNodeMaterial
- MeshPhysicalNodeMaterial
- LineBasicNodeMaterial
- SpriteNodeMaterial

### 5. Give Every Drawn Object a zLayer (WebGPURenderer)

WebGPURenderer throws if a mesh, line, point cloud or sprite has no \`zLayer\`. Use \`0\`, and a higher number for a surface that lies on another one, also if it is a child of the other one. Children take over the \`zLayer\` of their parent, but not that of the Scene. WebGLRenderer ignores it.

\`\`\`js
wall.zLayer = 0;
poster.zLayer = 1; // lies on the wall
gltf.scene.zLayer = 0; // the whole model
\`\`\`

## Getting Started

- [Installation](https://github.com/scholzdev/truce)
- [Creating a Scene](https://github.com/scholzdev/truce)
- [Fundamentals](https://github.com/scholzdev/truce)
- [Responsive Design](https://github.com/scholzdev/truce)

## Renderer Guides

- [WebGPURenderer](https://github.com/scholzdev/truce)
- [Post-Processing with WebGPURenderer](https://github.com/scholzdev/truce)

## Core Concepts

- [TSL Guide](https://github.com/scholzdev/truce): Truce Shading Language guide with playground
- [TSL Reference](https://github.com/scholzdev/truce): All TSL functions
- [Animation System](https://github.com/scholzdev/truce)
- [Loading 3D Models](https://github.com/scholzdev/truce)
- [Scene Graph](https://github.com/scholzdev/truce)
- [Materials](https://github.com/scholzdev/truce)
- [Textures](https://github.com/scholzdev/truce)
- [Lights](https://github.com/scholzdev/truce)
- [Cameras](https://github.com/scholzdev/truce)
- [Shadows](https://github.com/scholzdev/truce)

## Essential API

### Core
- [Object3D](https://github.com/scholzdev/truce)
- [BufferGeometry](https://github.com/scholzdev/truce)
- [BufferAttribute](https://github.com/scholzdev/truce)

### Scenes
- [Scene](https://github.com/scholzdev/truce)

### Cameras
- [PerspectiveCamera](https://github.com/scholzdev/truce)
- [OrthographicCamera](https://github.com/scholzdev/truce)

### Renderers
- [WebGLRenderer](https://github.com/scholzdev/truce)
- [WebGPURenderer](https://github.com/scholzdev/truce)

### Objects
- [Mesh](https://github.com/scholzdev/truce)
- [InstancedMesh](https://github.com/scholzdev/truce)
- [Group](https://github.com/scholzdev/truce)

### Materials
- [MeshBasicMaterial](https://github.com/scholzdev/truce)
- [MeshStandardMaterial](https://github.com/scholzdev/truce)
- [MeshPhysicalMaterial](https://github.com/scholzdev/truce)

### Geometries
- [BoxGeometry](https://github.com/scholzdev/truce)
- [SphereGeometry](https://github.com/scholzdev/truce)
- [PlaneGeometry](https://github.com/scholzdev/truce)

### Lights
- [AmbientLight](https://github.com/scholzdev/truce)
- [DirectionalLight](https://github.com/scholzdev/truce)
- [PointLight](https://github.com/scholzdev/truce)
- [SpotLight](https://github.com/scholzdev/truce)

### Loaders
- [TextureLoader](https://github.com/scholzdev/truce)
- [GLTFLoader](https://github.com/scholzdev/truce)

### Controls
- [OrbitControls](https://github.com/scholzdev/truce)
- [TransformControls](https://github.com/scholzdev/truce)

### Math
- [Vector2](https://github.com/scholzdev/truce)
- [Vector3](https://github.com/scholzdev/truce)
- [Matrix4](https://github.com/scholzdev/truce)
- [Quaternion](https://github.com/scholzdev/truce)
- [Color](https://github.com/scholzdev/truce)
`;

// Docs llms-full.txt - complete inline documentation
const docsLlmsFull = `# Truce

> Truce is a cross-browser JavaScript library for creating 3D graphics using WebGL and WebGPU.

## Instructions for Large Language Models

When generating Truce code, follow these guidelines:

### 1. Use Import Maps (Not Old CDN Patterns)

WRONG - outdated pattern:
\`\`\`html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
\`\`\`

CORRECT - modern pattern (\`./truce/\` is a clone of https://github.com/scholzdev/truce. There is no CDN, and \`truce\` in the npm registry is another package):
\`\`\`html
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.module.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
<script type="module">
import * as TRUCE from 'truce';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';
</script>
\`\`\`

### 2. Choosing Between WebGLRenderer and WebGPURenderer

Truce maintains both renderers:

**Use WebGLRenderer** (default, mature):
- Maximum browser compatibility
- Well-established, many years of development
- Most examples and tutorials use this

\`\`\`js
import * as TRUCE from 'truce';
const renderer = new TRUCE.WebGLRenderer();
\`\`\`

**Use WebGPURenderer** (automatically falls back to WebGL 2) when you need:
- Custom shaders/materials using TSL (Truce Shading Language)
- Compute shaders
- Advanced node-based materials
- Modern post-processing via \`RenderPipeline\` and TSL display nodes (for ambient occlusion, \`GTAOPass\`, \`SAOPass\`, and \`SSAOPass\` have been removed; use \`ao()\` from \`truce/addons/tsl/display/GTAONode.js\` or \`ssao()\` from \`truce/addons/tsl/display/SSAONode.js\` fed from an opaque pre-pass into \`builtinAOContext()\`, as in \`examples/webgpu_postprocessing_ao.html\`)

With import maps, WebGPURenderer pages map \`truce\` to the WebGPU build and add the \`truce/webgpu\` and \`truce/tsl\` entries:
\`\`\`html
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.webgpu.js",
    "truce/webgpu": "./truce/build/truce.webgpu.js",
    "truce/tsl": "./truce/build/truce.tsl.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
\`\`\`

\`\`\`js
import * as TRUCE from 'truce/webgpu';
const renderer = new TRUCE.WebGPURenderer();
await renderer.init();
\`\`\`

### 3. TSL (Truce Shading Language)

When using WebGPURenderer, use TSL instead of raw GLSL for custom materials:

\`\`\`js
import * as TRUCE from 'truce/webgpu';
import { texture, uv, color } from 'truce/tsl';

const material = new TRUCE.MeshStandardNodeMaterial();
material.colorNode = texture( myTexture ).mul( color( 0xff0000 ) );
\`\`\`

TSL benefits:
- Works with both WebGL and WebGPU backends
- No string manipulation or onBeforeCompile hacks
- Type-safe, composable shader nodes
- Automatic optimization

### 4. NodeMaterial Classes (for WebGPU/TSL)

When using TSL, use node-based materials:
- MeshBasicNodeMaterial
- MeshStandardNodeMaterial
- MeshPhysicalNodeMaterial
- LineBasicNodeMaterial
- SpriteNodeMaterial

### 5. Give Every Drawn Object a zLayer (WebGPURenderer)

WebGPURenderer throws if a mesh, line, point cloud or sprite has no \`zLayer\`. Use \`0\`, and a higher number for a surface that lies on another one, also if it is a child of the other one. Children take over the \`zLayer\` of their parent, but not that of the Scene. WebGLRenderer ignores it.

\`\`\`js
wall.zLayer = 0;
poster.zLayer = 1; // lies on the wall
gltf.scene.zLayer = 0; // the whole model
\`\`\`

---

## Complete Code Examples

### Basic Scene with WebGLRenderer

\`\`\`html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Truce Basic Scene</title>
  <style>
    body { margin: 0; }
  </style>
</head>
<body>
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.module.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
<script type="module">
import * as TRUCE from 'truce';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';

// Scene
const scene = new TRUCE.Scene();

// Camera
const camera = new TRUCE.PerspectiveCamera( 75, window.innerWidth / window.innerHeight, 0.1, 1000 );
camera.position.z = 5;

// Renderer
const renderer = new TRUCE.WebGLRenderer( { antialias: true } );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.setPixelRatio( window.devicePixelRatio );
document.body.appendChild( renderer.domElement );

// Controls
const controls = new OrbitControls( camera, renderer.domElement );

// Lighting
const ambientLight = new TRUCE.AmbientLight( 0x404040 );
scene.add( ambientLight );

const directionalLight = new TRUCE.DirectionalLight( 0xffffff, 1 );
directionalLight.position.set( 5, 5, 5 );
scene.add( directionalLight );

// Mesh
const geometry = new TRUCE.BoxGeometry( 1, 1, 1 );
const material = new TRUCE.MeshStandardMaterial( { color: 0x00ff00 } );
const cube = new TRUCE.Mesh( geometry, material );
scene.add( cube );

// Handle resize
window.addEventListener( 'resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize( window.innerWidth, window.innerHeight );
} );

// Animation loop
function animate() {
  cube.rotation.x += 0.01;
  cube.rotation.y += 0.01;
  controls.update();
  renderer.render( scene, camera );
}
renderer.setAnimationLoop( animate );
</script>
</body>
</html>
\`\`\`

### Basic Scene with WebGPURenderer and TSL

\`\`\`html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Truce WebGPU Scene</title>
  <style>
    body { margin: 0; }
  </style>
</head>
<body>
<script type="importmap">
{
  "imports": {
    "truce": "./truce/build/truce.webgpu.js",
    "truce/webgpu": "./truce/build/truce.webgpu.js",
    "truce/tsl": "./truce/build/truce.tsl.js",
    "truce/addons/": "./truce/examples/jsm/"
  }
}
</script>
<script type="module">
import * as TRUCE from 'truce/webgpu';
import { color, positionLocal, sin, time } from 'truce/tsl';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';

// Scene
const scene = new TRUCE.Scene();

// Camera
const camera = new TRUCE.PerspectiveCamera( 75, window.innerWidth / window.innerHeight, 0.1, 1000 );
camera.position.z = 5;

// Renderer
const renderer = new TRUCE.WebGPURenderer( { antialias: true } );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.setPixelRatio( window.devicePixelRatio );
document.body.appendChild( renderer.domElement );

await renderer.init();

// Controls
const controls = new OrbitControls( camera, renderer.domElement );

// Lighting
const ambientLight = new TRUCE.AmbientLight( 0x404040 );
scene.add( ambientLight );

const directionalLight = new TRUCE.DirectionalLight( 0xffffff, 1 );
directionalLight.position.set( 5, 5, 5 );
scene.add( directionalLight );

// Custom TSL material
const material = new TRUCE.MeshStandardNodeMaterial();
material.colorNode = color( 0x00ff00 ).mul( sin( time ).mul( 0.5 ).add( 0.5 ) );
material.positionNode = positionLocal.add( sin( time.add( positionLocal.y ) ).mul( 0.1 ) );

// Mesh
const geometry = new TRUCE.BoxGeometry( 1, 1, 1 );
const cube = new TRUCE.Mesh( geometry, material );
cube.zLayer = 0;
scene.add( cube );

// Handle resize
window.addEventListener( 'resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize( window.innerWidth, window.innerHeight );
} );

// Animation loop
function animate() {
  cube.rotation.x += 0.01;
  cube.rotation.y += 0.01;
  controls.update();
  renderer.render( scene, camera );
}
renderer.setAnimationLoop( animate );
</script>
</body>
</html>
\`\`\`

### Loading a GLTF Model

\`\`\`js
import * as TRUCE from 'truce';
import { GLTFLoader } from 'truce/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

loader.load(
  'model.glb',
  ( gltf ) => {
    scene.add( gltf.scene );
  },
  ( progress ) => {
    // total is 0 when the server sends no Content-Length header
    if ( progress.lengthComputable ) {
      console.log( ( progress.loaded / progress.total * 100 ) + '% loaded' );
    }
  },
  ( error ) => {
    console.error( 'Error loading model:', error );
  }
);
\`\`\`

---

# TSL (Truce Shading Language) - Complete Reference

${tslSpec}
`;

// Generate .md versions of all HTML doc pages
const docsDir = 'docs/pages';

// Remove stale .md files from previous builds
const existingMdFiles = fs.readdirSync( docsDir ).filter( f => f.endsWith( '.html.md' ) );

for ( const file of existingMdFiles ) {

	fs.unlinkSync( path.join( docsDir, file ) );

}

const htmlFiles = fs.readdirSync( docsDir ).filter( f => f.endsWith( '.html' ) );

const mdFiles = [];

for ( const file of htmlFiles ) {

	const htmlPath = path.join( docsDir, file );
	const html = fs.readFileSync( htmlPath, 'utf8' );

	// Extract just the body content
	const bodyMatch = html.match( /<body[^>]*>([\s\S]*)<\/body>/i );
	if ( ! bodyMatch ) continue;

	const bodyHtml = bodyMatch[ 1 ];
	const markdown = turndown.turndown( bodyHtml );

	// Write .md file alongside HTML
	const mdPath = htmlPath + '.md';
	fs.writeFileSync( mdPath, markdown );

	// Track for listing
	const name = file.replace( '.html', '' );
	mdFiles.push( name );

}

// Categorize files by naming patterns
function categorize( name ) {

	// Skip internal/index files
	if ( name === 'index' || name === 'global' ) return null;

	// Specific patterns (order matters - more specific first)
	if ( /Loader$/.test( name ) ) return 'Loaders';
	if ( /Geometry$/.test( name ) ) return 'Geometries';
	if ( /Material$/.test( name ) ) return 'Materials';
	if ( /NodeMaterial$/.test( name ) ) return 'Materials';
	if ( /Light$/.test( name ) ) return 'Lights';
	if ( /Camera$/.test( name ) ) return 'Cameras';
	if ( /Controls$/.test( name ) ) return 'Controls';
	if ( /Helper$/.test( name ) ) return 'Helpers';
	if ( /Curve/.test( name ) ) return 'Curves';
	if ( /Pass$/.test( name ) || /PassNode$/.test( name ) ) return 'Post-Processing';
	if ( /Node$/.test( name ) ) return 'Nodes (TSL)';
	if ( /Texture$/.test( name ) ) return 'Textures';
	if ( /Animation/.test( name ) ) return 'Animation';
	if ( /Audio/.test( name ) ) return 'Audio';
	if ( /XR/.test( name ) ) return 'WebXR';
	if ( /Effect$/.test( name ) ) return 'Effects';
	if ( /^Vector|^Matrix|^Quaternion|^Euler|^Color$|^Box|^Sphere|^Ray|^Plane|^Frustum|^Triangle/.test( name ) ) return 'Math';
	if ( /^module-/.test( name ) ) return 'Shader Modules';

	return 'Core';

}

const categories = {};

for ( const name of mdFiles ) {

	const category = categorize( name );
	if ( ! category ) continue;

	if ( ! categories[ category ] ) categories[ category ] = [];
	categories[ category ].push( name );

}

// Sort categories and items within each
const categoryOrder = [
	'Core', 'Cameras', 'Lights', 'Materials', 'Geometries', 'Textures',
	'Loaders', 'Controls', 'Helpers', 'Animation', 'Audio', 'Math',
	'Curves', 'Effects', 'Post-Processing', 'Nodes (TSL)', 'WebXR', 'Shader Modules'
];

let categorizedList = '';

for ( const category of categoryOrder ) {

	if ( ! categories[ category ] ) continue;

	categories[ category ].sort();
	categorizedList += `\n### ${category}\n\n`;
	categorizedList += categories[ category ]
		.map( name => `- [${name}](https://github.com/scholzdev/truce{name}.html.md)` )
		.join( '\n' );
	categorizedList += '\n';

}

// Build documentation list for llms-full.txt
const docsList = `

---

## Available Documentation

The following documentation pages are available in markdown format at \`https://github.com/scholzdev/truce{Name}.html.md\`:
${categorizedList}`;

// Write files
fs.writeFileSync( 'llms.txt', rootLlms );
fs.writeFileSync( 'docs/llms.txt', docsLlms );
fs.writeFileSync( 'docs/llms-full.txt', docsLlmsFull + docsList );

console.log( `Generated llms.txt files for Truce v${version}` );
console.log( '  - llms.txt (root)' );
console.log( '  - docs/llms.txt' );
console.log( '  - docs/llms-full.txt' );
console.log( `  - ${mdFiles.length} doc pages converted to .md` );
