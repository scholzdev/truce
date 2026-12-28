import * as TRUCE from '../../src/Truce.WebGPU.js';

let camera, scene, renderer;

init();

function init() {

	camera = new TRUCE.PerspectiveCamera( 70, window.innerWidth / window.innerHeight, 0.01, 10 );

	scene = new TRUCE.Scene();

	renderer = new TRUCE.WebGPURenderer( { antialias: true } );
	renderer.setSize( window.innerWidth, window.innerHeight );
	renderer.setAnimationLoop( animation );
	document.body.appendChild( renderer.domElement );

}

function animation( ) {

	renderer.render( scene, camera );

}
