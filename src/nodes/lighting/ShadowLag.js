import { Box3 } from '../../math/Box3.js';
import { Frustum } from '../../math/Frustum.js';
import { Matrix3 } from '../../math/Matrix3.js';
import { Matrix4 } from '../../math/Matrix4.js';
import { Sphere } from '../../math/Sphere.js';
import { Vector2 } from '../../math/Vector2.js';
import { Vector3 } from '../../math/Vector3.js';
import { getInstance, getInstanceCount, getLightRays } from './ShadowMotion.js';

// checking more pairs of casters and receivers than this would cost as much as drawing the shadow map

const MAX_PAIRS = 5000;

// surfaces that the light hits at a flatter angle are not told apart, the shadows on them get endlessly long

const MIN_COSINE = 0.1;

const _movers = [];
const _receivers = [];
const _movedReceivers = [];

const _box = /*@__PURE__*/ new Box3();
const _receiverBox = /*@__PURE__*/ new Box3();
const _sphere = /*@__PURE__*/ new Sphere();
const _frustum = /*@__PURE__*/ new Frustum();
const _size = /*@__PURE__*/ new Vector2();
const _center = /*@__PURE__*/ new Vector3();
const _direction = /*@__PURE__*/ new Vector3();
const _origin = /*@__PURE__*/ new Vector3();
const _localDirection = /*@__PURE__*/ new Vector3();
const _normal = /*@__PURE__*/ new Vector3();
const _point = /*@__PURE__*/ new Vector3();
const _ray = /*@__PURE__*/ new Vector3();
const _hitNow = /*@__PURE__*/ new Vector3();
const _hitThen = /*@__PURE__*/ new Vector3();
const _cameraPosition = /*@__PURE__*/ new Vector3();
const _projection = /*@__PURE__*/ new Matrix4();
const _inverse = /*@__PURE__*/ new Matrix4();
const _inverseThen = /*@__PURE__*/ new Matrix4();
const _receiverMotion = /*@__PURE__*/ new Matrix4();
const _matrixThen = /*@__PURE__*/ new Matrix4();
const _matrixNow = /*@__PURE__*/ new Matrix4();
const _normalMatrix = /*@__PURE__*/ new Matrix3();
const _instanceMatrix = /*@__PURE__*/ new Matrix4();

// the points of the current caster, where they were when the shadow map was drawn and where they are

const _then = [];
const _now = [];

const _light = { isPerspective: false, position: /*@__PURE__*/ new Vector3(), direction: /*@__PURE__*/ new Vector3(), angle: 0 };
const _check = { motion: null, shadow: null, camera: null, scene: null, cursor: 0, hasReceivers: false, receiverDistance: 0, receiverTurn: 0, maxLag: 0, pairs: 0, lightMoved: false, lightTurned: false, start: 0, end: 0 };
const _hit = { enter: 0, leave: 0, enterAxis: - 1, leaveAxis: - 1 };

/**
 * Returns `true` if somebody could see that a shadow map is out of date: if the shadow of a caster that
 * has moved, appeared or vanished since would be more than {@link LightShadow#maxLag} pixels away from
 * its place, on a surface that the camera can see.
 *
 * @private
 * @param {ShadowMotion} motion - Where the objects were when the shadow map was drawn.
 * @param {LightShadow} shadow - The light shadow.
 * @param {Light} light - The light.
 * @param {NodeFrame} frame - The current node frame.
 * @return {boolean} Whether the shadow map has to be drawn again.
 */
export function isShadowLate( motion, shadow, light, frame ) {

	if ( shadow.maxLag === Infinity || motion.frameId === frame.frameId ) return false;

	// the objects were not remembered when the shadow map was drawn

	if ( motion.frameId === - 1 ) return true;

	const { camera, renderer, scene } = frame;

	// what has changed?

	getLightRays( light, shadow, _light );

	const hasTurned = _light.direction.distanceToSquared( motion.light.direction ) > 1e-16;
	const lightMoved = _light.isPerspective ? _light.position.equals( motion.light.position ) === false : hasTurned;

	// a spot light that turns shines on things that are not in the shadow map

	const lightTurned = light.isSpotLight === true && ( hasTurned || _light.angle !== motion.light.angle );

	const checkId = ++ motion.checkId;

	_check.cursor = 0;
	_check.receiverDistance = 0;
	_check.receiverTurn = 0;

	const count = collectMovers( scene, motion, camera.layers, lightMoved || lightTurned, checkId );

	if ( count < motion.records.length ) {

		for ( let i = 0; i < motion.records.length; i ++ ) {

			const record = motion.records[ i ];

			if ( record.checkId !== checkId ) _movers.push( record.object );

		}

	}

	if ( _movers.length === 0 ) {

		_movedReceivers.length = 0;

		return false;

	}

	// can one see it?

	_check.motion = motion;
	_check.scene = scene;
	_check.hasReceivers = false;
	_check.shadow = shadow;
	_check.camera = camera;
	_check.maxLag = shadow.maxLag;
	_check.pairs = 0;
	_check.lightMoved = lightMoved;
	_check.lightTurned = lightTurned;

	_cameraPosition.setFromMatrixPosition( camera.matrixWorld );
	_projection.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );
	_frustum.setFromProjectionMatrix( _projection, camera.coordinateSystem, camera.reversedDepth );

	const renderTarget = renderer.getRenderTarget();

	if ( renderTarget !== null ) _size.set( renderTarget.width, renderTarget.height );
	else renderer.getDrawingBufferSize( _size );

	let late = false;

	for ( let i = 0; i < _movers.length && late === false; i ++ ) late = isObjectLate( _movers[ i ], checkId );

	_movers.length = 0;
	_receivers.length = 0;
	_movedReceivers.length = 0;
	_check.motion = _check.shadow = _check.camera = _check.scene = null;

	return late;

}

/**
 * Collects the casters that are not where they were when the shadow map was drawn.
 *
 * @param {Object3D} object - The scene or one of its descendants.
 * @param {ShadowMotion} motion - The shadow motion.
 * @param {Layers} layers - The layers of the camera.
 * @param {boolean} lightMoved - Whether the light has moved, and with it all shadows.
 * @param {number} checkId - The ID of the current check.
 * @return {number} The number of casters that are part of the shadow map.
 */
function collectMovers( object, motion, layers, lightMoved, checkId ) {

	if ( object.visible === false ) return 0;

	let count = 0;

	if ( motion.isCaster( object ) ) {

		// the scene graph has mostly the same order as the records

		let record = _check.cursor < motion.records.length ? motion.records[ _check.cursor ] : null;

		if ( record === null || record.object !== object ) record = motion.getRecord( object );

		if ( record === null ) {

			_movers.push( object );

		} else {

			_check.cursor = record.index + 1;
			record.checkId = checkId;
			count ++;

			const moved = motion.hasMoved( object, record );

			if ( moved ) {

				record.movedId = checkId;

				if ( object.receiveShadow === true && object.layers.test( layers ) && record.matrixWorld.equals( object.matrixWorld ) === false ) {

					_movedReceivers.push( object );
					measureReceiver( record.matrixWorld, object.matrixWorld );

				}

			}

			if ( moved || lightMoved ) _movers.push( object );

		}

	}

	const children = object.children;

	for ( let i = 0, l = children.length; i < l; i ++ ) count += collectMovers( children[ i ], motion, layers, lightMoved, checkId );

	return count;

}

/**
 * Updates how far the receivers have moved and turned at most.
 *
 * @param {Matrix4} matrixThen - The world matrix the receiver had when the shadow map was drawn.
 * @param {Matrix4} matrixNow - The world matrix of the receiver.
 */
function measureReceiver( matrixThen, matrixNow ) {

	const a = matrixThen.elements, b = matrixNow.elements;

	_check.receiverDistance = Math.max( _check.receiverDistance, Math.hypot( a[ 12 ] - b[ 12 ], a[ 13 ] - b[ 13 ], a[ 14 ] - b[ 14 ] ) );

	for ( let i = 0; i < 11; i ++ ) {

		if ( a[ i ] !== b[ i ] ) {

			const e = _receiverMotion.multiplyMatrices( matrixNow, _inverse.copy( matrixThen ).invert() ).elements;

			_check.receiverTurn = Math.max( _check.receiverTurn, Math.hypot( e[ 0 ] - 1, e[ 1 ], e[ 2 ], e[ 4 ], e[ 5 ] - 1, e[ 6 ], e[ 8 ], e[ 9 ], e[ 10 ] - 1 ) );

			break;

		}

	}

}

/**
 * Collects the objects that a shadow can fall on, without the ones that take their shade along.
 *
 * @param {Object3D} object - The scene or one of its descendants.
 * @param {Layers} layers - The layers of the camera.
 * @param {ShadowMotion} motion - The shadow motion.
 */
function collectReceivers( object, layers, motion ) {

	if ( object.visible === false ) return;

	if ( object.receiveShadow === true && object.geometry !== undefined && object.layers.test( layers ) ) {

		const record = motion.getRecord( object );

		if ( record === null || record.movedId !== motion.checkId || record.matrixWorld.equals( object.matrixWorld ) ) _receivers.push( object );

	}

	const children = object.children;

	for ( let i = 0, l = children.length; i < l; i ++ ) collectReceivers( children[ i ], layers, motion );

}

/**
 * Computes the bounding box of the given object in its local space.
 *
 * @param {Object3D} object - The 3D object.
 * @param {Box3} target - The target box.
 * @return {Box3} The bounding box.
 */
function getLocalBox( object, target ) {

	// instanced, batched and skinned meshes have their own bounds, the same that are used for culling

	if ( object.boundingSphere !== undefined ) {

		if ( object.boundingSphere === null ) object.computeBoundingSphere();

		return object.boundingSphere.getBoundingBox( target );

	}

	return getLocalGeometryBox( object.geometry, target );

}

function getLocalGeometryBox( geometry, target ) {

	if ( geometry.boundingBox === null ) geometry.computeBoundingBox();

	return target.copy( geometry.boundingBox );

}

/**
 * Makes sure that there are enough vectors for the points of a caster.
 *
 * @param {number} count - The number of points.
 */
function allocatePoints( count ) {

	while ( _then.length < count ) {

		_then.push( new Vector3() );
		_now.push( new Vector3() );

	}

}

/**
 * Checks the corners of a box that has moved.
 *
 * @param {Object3D} object - The caster.
 * @param {Box3} box - The box.
 * @param {Matrix4} matrixThen - The world matrix the box had when the shadow map was drawn.
 * @param {Matrix4} matrixNow - The world matrix of the box.
 * @param {boolean} [appears=false] - Whether the whole shadow has appeared or vanished.
 * @return {boolean} Whether the shadow is late or not.
 */
function isBoxLate( object, box, matrixThen, matrixNow, appears = false ) {

	if ( box.isEmpty() ) return false;

	allocatePoints( 8 );

	for ( let i = 0; i < 8; i ++ ) {

		_point.set( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z );
		_then[ i ].copy( _point ).applyMatrix4( matrixThen );
		_now[ i ].copy( _point ).applyMatrix4( matrixNow );

	}

	return arePointsLate( object, 8, appears );

}

/**
 * Returns `true` if one could see that the shadow of the given caster is late.
 *
 * @param {Object3D} object - The caster.
 * @param {number} checkId - The ID of the current check.
 * @return {boolean} Whether the shadow is late or not.
 */
function isObjectLate( object, checkId ) {

	const { motion } = _check;
	const record = motion.getRecord( object );

	// new or gone

	if ( record === null ) return isBoxLate( object, getLocalBox( object, _box ), object.matrixWorld, object.matrixWorld, true );
	if ( record.checkId !== checkId ) return isBoxLate( object, getLocalBox( object, _box ), record.matrixWorld, record.matrixWorld, true );

	// bones

	if ( object.isSkinnedMesh === true ) {

		const { bones } = object.skeleton;

		if ( record.bones.length !== bones.length * 3 ) return true;

		allocatePoints( bones.length );

		for ( let i = 0; i < bones.length; i ++ ) {

			_then[ i ].fromArray( record.bones, i * 3 );
			_now[ i ].setFromMatrixPosition( bones[ i ].matrixWorld );

		}

		return arePointsLate( object, bones.length, false );

	}

	// instances

	if ( record.source !== null ) {

		const batched = object.isBatchedMesh === true;
		const array = batched ? object._matricesTexture.image.data : object.instanceMatrix.array;
		const countNow = getInstanceCount( object );
		const moved = _check.lightMoved || _check.lightTurned || record.matrixWorld.equals( object.matrixWorld ) === false;

		for ( let i = 0, l = Math.max( countNow, record.count ); i < l; i ++ ) {

			// the geometry that the instance shows, if it is there

			const then = i >= record.count ? - 1 : ( batched ? record.instances[ i ] : 0 );
			const now = i >= countNow ? - 1 : ( batched ? getInstance( object, i ) : 0 );

			if ( then === - 1 && now === - 1 ) continue;
			if ( then === now && moved === false && equalMatrices( record.matrices, array, i * 16 ) ) continue;

			if ( batched === false ) getLocalGeometryBox( object.geometry, _box );
			else if ( object.getBoundingBoxAt( now !== - 1 ? now : then, _box ) === null ) return true; // the geometry was deleted

			if ( now !== - 1 ) _matrixNow.multiplyMatrices( object.matrixWorld, _instanceMatrix.fromArray( array, i * 16 ) );
			if ( then !== - 1 ) _matrixThen.multiplyMatrices( record.matrixWorld, _instanceMatrix.fromArray( record.matrices, i * 16 ) );

			if ( isBoxLate( object, _box, then !== - 1 ? _matrixThen : _matrixNow, now !== - 1 ? _matrixNow : _matrixThen, then !== now ) ) return true;

		}

		return false;

	}

	return isBoxLate( object, getLocalBox( object, _box ), record.matrixWorld, object.matrixWorld );

}

function equalMatrices( a, b, offset ) {

	for ( let i = offset; i < offset + 16; i ++ ) {

		if ( a[ i ] !== b[ i ] ) return false;

	}

	return true;

}

/**
 * Follows the light through the points of a caster to the surfaces behind them, and measures how far the
 * shadow in the shadow map is from its place.
 *
 * @param {Object3D} object - The caster.
 * @param {number} count - The number of points.
 * @param {boolean} appears - Whether the whole shadow has appeared or vanished.
 * @return {boolean} Whether the shadow is late or not.
 */
function arePointsLate( object, count, appears ) {

	// a sphere around the points then and now

	_center.set( 0, 0, 0 );

	for ( let i = 0; i < count; i ++ ) _center.add( _then[ i ] ).add( _now[ i ] );

	_center.multiplyScalar( 1 / ( count * 2 ) );

	let radius = 0, distance = 0;

	for ( let i = 0; i < count; i ++ ) {

		radius = Math.max( radius, _center.distanceToSquared( _then[ i ] ), _center.distanceToSquared( _now[ i ] ) );
		distance = Math.max( distance, _then[ i ].distanceToSquared( _now[ i ] ) );

	}

	radius = Math.sqrt( radius );
	distance = Math.sqrt( distance );

	const { camera, lightMoved, maxLag } = _check;

	if ( _check.lightTurned && isInShadowMap( radius ) === false ) appears = true;

	if ( appears === false && isShadeLate( object, radius, distance ) ) return true;

	if ( isVisible( radius ) === false ) return false;

	// a shadow that can not be late enough on any surface, wherever that is

	let needsReceivers = true, needsMovedReceivers = true;

	if ( appears === false && lightMoved === false ) {

		// pixels per metre

		let scale = camera.projectionMatrix.elements[ 5 ] * _size.y / 2 / MIN_COSINE;

		if ( _light.isPerspective ) scale *= 1 + ( Math.max( _check.end, 0 ) + radius ) / Math.max( _center.distanceTo( _light.position ) - radius, 1e-6 );

		if ( camera.isPerspectiveCamera ) {

			const nearest = Math.min( Math.max( _point.copy( _cameraPosition ).sub( _center ).dot( _direction ), _check.start ), _check.end );
			scale /= Math.max( _point.copy( _direction ).multiplyScalar( nearest ).add( _center ).distanceTo( _cameraPosition ) - radius, camera.near );

		}

		needsReceivers = distance * scale > maxLag;

		// a receiver that turns also turns the light that falls on it

		const { receiverDistance, receiverTurn } = _check;

		needsMovedReceivers = ( distance + receiverDistance + receiverTurn * 2 * ( Math.max( _check.end, 0 ) + radius ) ) * scale > maxLag;

	}

	if ( needsReceivers ) {

		if ( _check.hasReceivers === false ) {

			_check.hasReceivers = true;
			collectReceivers( _check.scene, camera.layers, _check.motion );

		}

		for ( let i = 0; i < _receivers.length; i ++ ) {

			if ( isLateOn( _receivers[ i ], false, count, radius, appears ) ) return true;

		}

	}

	for ( let i = 0; needsMovedReceivers && i < _movedReceivers.length; i ++ ) {

		if ( isLateOn( _movedReceivers[ i ], true, count, radius, appears ) ) return true;

	}

	return false;

}

/**
 * Returns `true` if one could see that the current caster has moved while it keeps the shade
 * of something that stands still.
 *
 * @param {Object3D} object - The caster.
 * @param {number} radius - The radius of the caster.
 * @param {number} distance - How far the caster has moved.
 * @return {boolean} Whether the shade is late or not.
 */
function isShadeLate( object, radius, distance ) {

	const { camera, motion } = _check;

	if ( object.receiveShadow === false || object.layers.test( camera.layers ) === false ) return false;
	if ( _frustum.intersectsSphere( _sphere.set( _center, radius ) ) === false ) return false;

	let scale = camera.projectionMatrix.elements[ 5 ] * _size.y / 2;

	if ( camera.isPerspectiveCamera ) scale /= Math.max( _center.distanceTo( _cameraPosition ) - radius, camera.near );

	if ( distance * scale <= _check.maxLag ) return false;

	getRay( _light, _center, _direction );

	for ( let i = 0; i < motion.records.length; i ++ ) {

		const record = motion.records[ i ];

		if ( record.movedId === motion.checkId || record.checkId !== motion.checkId ) continue;

		if ( ++ _check.pairs > MAX_PAIRS ) return true;

		// what is between the light and the caster?

		if ( intersectBox( getLocalBox( record.object, _receiverBox ), record.matrixWorld, radius, - 1e9, 0 ) ) return true;

	}

	return false;

}

/**
 * Returns `true` if the current caster was completely inside the frustum of the shadow map.
 *
 * @param {number} radius - The radius of the caster.
 * @return {boolean} Whether the caster was inside or not.
 */
function isInShadowMap( radius ) {

	const { planes } = _check.shadow._frustum;

	for ( let i = 0; i < 6; i ++ ) if ( planes[ i ].distanceToPoint( _center ) < radius ) return false;

	return true;

}

/**
 * Computes which part of the light behind the current caster is inside the shadow map and the view.
 *
 * @param {number} radius - The radius of the caster.
 * @return {boolean} Whether there is such a part or not.
 */
function isVisible( radius ) {

	const { shadow } = _check;

	getRay( _light, _center, _direction );

	_check.start = - radius;
	_check.end = 1e9;

	if ( shadow.isPointLightShadow === true ) {

		// the frustum is the one of the last cube face

		_check.end = shadow.camera.far - _center.distanceTo( _light.position ) + radius;

	} else if ( _check.lightTurned ) {

		// the cone where the light shines now, not the one of the shadow map

		const size = Math.asin( Math.min( radius / _center.distanceTo( _light.position ), 1 ) );

		if ( _direction.angleTo( _light.direction ) > _light.angle + size ) return false;

	} else if ( shadow.getViewportCount() === 1 ) {

		if ( shadow._frustum.intersectsSphere( _sphere.set( _center, radius ) ) === false ) return false;

		clip( shadow._frustum, radius );

	}

	clip( _frustum, radius );

	return _check.start <= _check.end;

}

/**
 * Cuts off the part of the light behind the current caster that is outside of the given frustum.
 *
 * @param {Frustum} frustum - The frustum.
 * @param {number} radius - The radius of the caster.
 */
function clip( frustum, radius ) {

	for ( let i = 0; i < 6; i ++ ) {

		const plane = frustum.planes[ i ];
		const distance = plane.distanceToPoint( _center ) + radius;
		const slope = plane.normal.dot( _direction );

		if ( Math.abs( slope ) < 1e-9 ) {

			if ( distance < 0 ) _check.end = - Infinity;

		} else if ( slope > 0 ) {

			_check.start = Math.max( _check.start, - distance / slope );

		} else {

			_check.end = Math.min( _check.end, - distance / slope );

		}

	}

}

function getRay( light, point, target ) {

	return light.isPerspective ? target.copy( point ).sub( light.position ).normalize() : target.copy( light.direction );

}

/**
 * Computes where the light through the current caster enters and leaves a box, with room for the size of the caster.
 *
 * @param {Box3} box - The box.
 * @param {Matrix4} matrixWorld - The world matrix of the box.
 * @param {number} radius - The radius of the caster.
 * @param {number} start - The start of the light, as distance from the caster.
 * @param {number} end - The end of the light.
 * @return {boolean} Whether the light goes through the box or not.
 */
function intersectBox( box, matrixWorld, radius, start, end ) {

	if ( matrixWorld.determinant() === 0 ) return false;

	_inverse.copy( matrixWorld ).invert();
	_origin.copy( _center ).applyMatrix4( _inverse );

	const e = _inverse.elements;
	const { x, y, z } = _direction;
	_localDirection.set( e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z, e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z, e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z );

	let enter = start, leave = end;
	let enterAxis = - 1, leaveAxis = - 1;

	for ( let axis = 0; axis < 3; axis ++ ) {

		const origin = _origin.getComponent( axis );
		const slope = _localDirection.getComponent( axis );
		const room = radius * Math.hypot( e[ axis ], e[ axis + 4 ], e[ axis + 8 ] );
		const min = box.min.getComponent( axis ) - room - origin;
		const max = box.max.getComponent( axis ) + room - origin;

		if ( Math.abs( slope ) < 1e-12 ) {

			if ( min > 0 || max < 0 ) return false;

			continue;

		}

		const first = ( slope > 0 ? min : max ) / slope;
		const last = ( slope > 0 ? max : min ) / slope;

		if ( first > enter ) {

			enter = first;
			enterAxis = axis;

		}

		if ( last < leave ) {

			leave = last;
			leaveAxis = axis;

		}

	}

	_hit.enter = enter;
	_hit.leave = leave;
	_hit.enterAxis = enterAxis;
	_hit.leaveAxis = leaveAxis;

	return enter <= leave;

}

/**
 * Measures the lag on one receiver, whose surface is somewhere in its bounding box.
 *
 * @param {Object3D} receiver - The receiver.
 * @param {boolean} moved - Whether the receiver has moved. It takes its shade along, see {@link ShadowMotion}.
 * @param {number} count - The number of points.
 * @param {number} radius - The radius of the caster.
 * @param {boolean} appears - Whether the whole shadow has appeared or vanished.
 * @return {boolean} Whether the shadow is late or not.
 */
function isLateOn( receiver, moved, count, radius, appears ) {

	if ( ++ _check.pairs > MAX_PAIRS ) return true;

	const { matrixWorld } = receiver;
	const box = getLocalBox( receiver, _receiverBox );

	if ( intersectBox( box, matrixWorld, radius, _check.start, _check.end ) === false ) return false;

	if ( moved ) _receiverMotion.multiplyMatrices( matrixWorld, _inverseThen.copy( _check.motion.getMatrixWorld( receiver ) ).invert() );

	_normalMatrix.getNormalMatrix( matrixWorld );

	return isLateAt( box, _hit.enterAxis, _hit.enter, false, matrixWorld, moved, count, appears ) || isLateAt( box, _hit.leaveAxis, _hit.leave, true, matrixWorld, moved, count, appears );

}

/**
 * Measures the lag on one side of a bounding box, or inside of it if the view ends there.
 *
 * @param {Box3} box - The bounding box of the receiver.
 * @param {number} axis - The axis of the side, `-1` if the view ends inside of the box.
 * @param {number} t - The distance from the caster.
 * @param {boolean} back - Whether it is the side where the light leaves the box.
 * @param {Matrix4} matrixWorld - The world matrix of the receiver.
 * @param {boolean} moved - Whether the receiver has moved.
 * @param {number} count - The number of points.
 * @param {boolean} appears - Whether the whole shadow has appeared or vanished.
 * @return {boolean} Whether the shadow is late or not.
 */
function isLateAt( box, axis, t, back, matrixWorld, moved, count, appears ) {

	if ( axis !== - 1 ) {

		_normal.set( 0, 0, 0 ).setComponent( axis, 1 ).applyMatrix3( _normalMatrix ).normalize();

	}

	if ( axis === - 1 || Math.abs( _normal.dot( _direction ) ) < MIN_COSINE ) {

		_normal.copy( _direction );
		_point.copy( _direction ).multiplyScalar( t ).add( _center );

	} else {

		const side = ( _localDirection.getComponent( axis ) > 0 ) === back ? box.max : box.min;

		_point.copy( _origin ).setComponent( axis, side.getComponent( axis ) ).applyMatrix4( matrixWorld );

	}

	const { motion, maxLag } = _check;

	let minX = Infinity, minY = Infinity, maxX = - Infinity, maxY = - Infinity;

	for ( let i = 0; i < count; i ++ ) {

		// where the shadow of the point belongs

		getRay( _light, _now[ i ], _ray );

		if ( project( _now[ i ], _hitNow ) === false ) continue;

		if ( appears ) {

			minX = Math.min( minX, _hitNow.x );
			minY = Math.min( minY, _hitNow.y );
			maxX = Math.max( maxX, _hitNow.x );
			maxY = Math.max( maxY, _hitNow.y );

			if ( maxX - minX > maxLag || maxY - minY > maxLag ) return true;

			continue;

		}

		// where it is in the shadow map

		getRay( motion.light, _then[ i ], _ray );
		_hitThen.copy( _then[ i ] );

		if ( moved ) {

			_hitThen.applyMatrix4( _receiverMotion );
			_ray.transformDirection( _receiverMotion );

		}

		if ( project( _hitThen, _hitThen ) === false ) continue;

		if ( Math.hypot( _hitNow.x - _hitThen.x, _hitNow.y - _hitThen.y ) > maxLag ) return true;

	}

	return false;

}

/**
 * Follows the current ray from the given point to the current surface, and projects the hit to the screen.
 *
 * @param {Vector3} point - The point.
 * @param {Vector3} target - The position on the screen in pixels.
 * @return {boolean} Whether there is a position on the screen or not.
 */
function project( point, target ) {

	const slope = _normal.dot( _ray );

	if ( Math.abs( slope ) < 1e-6 ) return false;

	const t = ( _normal.dot( _point ) - _normal.dot( point ) ) / slope;
	const x = point.x + _ray.x * t, y = point.y + _ray.y * t, z = point.z + _ray.z * t;

	const e = _projection.elements;
	const w = e[ 3 ] * x + e[ 7 ] * y + e[ 11 ] * z + e[ 15 ];

	if ( w <= 0 ) return false;

	// what happens far outside of the screen does not count

	target.x = Math.min( Math.max( ( e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ] ) / w, - 1.5 ), 1.5 ) * _size.x / 2;
	target.y = Math.min( Math.max( ( e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ] ) / w, - 1.5 ), 1.5 ) * _size.y / 2;

	return true;

}
