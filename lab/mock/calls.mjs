// node calls.mjs <worktree> [name]: the numbers of the findings that a comparison of the draws can't see. Exit code 1 if a limit is exceeded
import { execFileSync } from 'node:child_process';
const [ , , root, only ] = process.argv;
const last = ( kind, name, frames = 8 ) => JSON.parse( execFileSync( process.execPath, [ '--expose-gc', '--no-warnings', 'run.mjs', 'x', kind, name, frames ], { env: { ...process.env, ROOT: root }, stdio: [ 0, 'pipe', 'ignore' ] } ).toString().match( /last\s+(\{.*\})/ )[ 1 ] );
const limits = [
	[ 'fixed', 'gpu', { bytes: 0 } ], [ 'fixed', 'gl', { texels: 0 } ], [ 'still', 'gpu', { bytes: 64 } ], [ 'still', 'gl', { texels: 0 } ],
	[ 'replaceGeometry', 'gpu', { createShaderModule: 0, createRenderPipeline: 0 } ], [ 'replaceGeometry', 'gl', { createProgram: 0, linkProgram: 0 } ],
	[ 'replaceGeometry20', 'gpu', { createShaderModule: 0, createRenderPipeline: 0 } ], [ 'replaceGeometry20', 'gl', { createProgram: 0, linkProgram: 0 } ],
	[ 'oneMoves', 'gpu', { bytes: 14336 } ], [ 'oneMoves', 'gl', { texels: 896 } ],
	[ 'nodeMaterials', 'gpu', { bytes: 1120064 } ], [ 'nodeMaterialsStill', 'gpu', { bytes: 64 } ],
	[ 'programs30', 'gpu', { setBindGroup: 3003, writeBuffer: 1 } ], [ 'programs30', 'gl', { bindBufferBase: 3003, bufferSubData: 1 } ], [ 'programs30Shadows', 'gpu', { writeBuffer: 1 } ], [ 'programs30Shadows', 'gl', { bufferSubData: 1 } ]
];
let bad = 0;
for ( const [ name, kind, limit ] of limits ) { if ( only && ! only.split( ',' ).includes( name ) ) continue; const r = last( kind, name ); for ( const k in limit ) { const v = r[ k ] ?? 0; const ok = v <= limit[ k ]; if ( ! ok ) bad ++; console.log( ok ? 'ok  ' : 'FAIL', kind, name, k, v, 'limit', limit[ k ] ); } }
process.exit( bad ? 1 : 0 );
