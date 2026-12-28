import { rm, mkdir, writeFile } from 'node:fs/promises';

await rm( './build', { recursive: true, force: true } );

await mkdir( './build' );

const contents = {
    'truce.core.js': `export * from '../src/Truce.Core.js';`,
    'truce.module.js': `export * from '../src/Truce.js';`,
    'truce.nodes.js': `export * from '../src/Truce.Nodes.js';`,
    'truce.tsl.js': `export * from '../src/Truce.TSL.js';`,
    'truce.webgpu.js': `export * from '../src/Truce.WebGPU.js';`,
}

await Promise.all( Object.entries( contents ).map( ( [ filename, content ] ) => 
    writeFile( `./build/${ filename }`, '// dev build\n' + content + '\n' )
) );
