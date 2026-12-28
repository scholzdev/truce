// maps the package names to the sources of the tested worktree
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
export function mapThree( root ) { const src = pathToFileURL( root + '/src/' ).href; registerHooks( { resolve: ( s, c, next ) => s === 'three' || s === 'three/webgpu' ? next( src + 'Three.WebGPU.js', c ) : s === 'three/tsl' ? next( src + 'Three.TSL.js', c ) : next( s, c ) } ); }
