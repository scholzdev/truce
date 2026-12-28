import Node from '../core/Node.js';
import { addMethodChaining, nodeArray, nodeObject, nodeObjects } from '../tsl/TSLCore.js';
import NodeError from '../core/NodeError.js';

/**
 * This module represents the call of a {@link FunctionNode}. Developers are usually not confronted
 * with this module since they use the predefined TSL syntax `wgslFn` and `glslFn` which encapsulate
 * this logic.
 *
 * @augments Node
 */
class FunctionCallNode extends Node {

	static get type() {

		return 'FunctionCallNode';

	}

	/**
	 * Constructs a new function call node.
	 *
	 * @param {?FunctionNode} functionNode - The function node.
	 * @param {Object<string, Node>} [parameters={}] - The parameters for the function call.
	 */
	constructor( functionNode = null, parameters = {} ) {

		super();

		/**
		 * The function node.
		 *
		 * @type {?FunctionNode}
		 * @default null
		 */
		this.functionNode = functionNode;

		/**
		 * The parameters of the function call.
		 *
		 * @type {Object<string, Node>}
		 * @default {}
		 */
		this.parameters = parameters;

		/**
		 * This flag can be used for type testing.
		 *
		 * @type {boolean}
		 * @readonly
		 * @default true
		 */
		this.isFunctionCallNode = true;

	}

	/**
	 * Whether this call has been set up in the current build.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @return {boolean} Whether this call has been set up.
	 */
	isSetup( builder ) {

		return builder.getNodeProperties( this ).initialized === true;

	}

	/**
	 * Whether the called function is pure, see {@link FunctionNode#isPure}.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @return {boolean} Whether the called function is pure.
	 */
	isPure( builder ) {

		return this.functionNode.isPure( builder );

	}

	setup( builder ) {

		// a call of a function that is not pure is not pure, see StackNode#isPure()

		if ( this.isPure( builder ) === false ) builder.getNodeProperties( this ).callsFunction = true;

		return super.setup( builder );

	}

	/**
	 * Sets the parameters of the function call node.
	 *
	 * @param {Object<string, Node>} parameters - The parameters to set.
	 * @return {FunctionCallNode} A reference to this node.
	 */
	setParameters( parameters ) {

		this.parameters = parameters;

		return this;

	}

	/**
	 * Returns the parameters of the function call node.
	 *
	 * @return {Object<string, Node>} The parameters of this node.
	 */
	getParameters() {

		return this.parameters;

	}

	/**
	 * Returns the type of this function call node.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @returns {string} The type of this node.
	 */
	generateNodeType( builder ) {

		return this.functionNode.getNodeType( builder );

	}

	/**
	 * Returns the function node of this function call node.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @param {string} [name] - The name of the member.
	 * @returns {string} The type of the member.
	 */
	getMemberType( builder, name ) {

		return this.functionNode.getMemberType( builder, name );

	}

	generate( builder, output ) {

		const type = this.getNodeType( builder );
		const isStatement = output === 'void' || type === 'void';

		// a statement is generated once, e.g. a call added to the stack again with `toStack()`

		const nodeData = builder.getDataFromNode( this );

		if ( isStatement && nodeData.statementGenerated === true ) return '';

		const params = [];

		const functionNode = builder.getFunctionNode( this.functionNode );

		const inputs = functionNode.getInputs( builder );
		const parameters = this.parameters;

		const generateInput = ( node, inputNode ) => {

			const type = inputNode.type;
			const pointer = type === 'pointer';

			let output;

			if ( pointer ) output = '&' + node.build( builder );
			else output = node.build( builder, type );

			return output;

		};

		if ( Array.isArray( parameters ) ) {

			if ( parameters.length !== inputs.length ) {

				throw new NodeError( `THREE.TSL: A function with ${ inputs.length } inputs${ inputs.length > 0 ? ` (${ inputs.map( ( { name } ) => name ).join( ', ' ) })` : '' } got ${ parameters.length } parameters.`, this.stackTrace );

			}

			for ( let i = 0; i < parameters.length; i ++ ) {

				params.push( generateInput( parameters[ i ], inputs[ i ] ) );

			}

		} else {

			for ( const inputNode of inputs ) {

				const node = parameters[ inputNode.name ];

				if ( node === undefined ) throw new NodeError( `THREE.TSL: The input "${ inputNode.name }" of a function is missing.`, this.stackTrace );

				params.push( generateInput( node, inputNode ) );

			}

		}

		const functionName = functionNode.build( builder, 'property' );

		const snippet = `${ functionName }( ${ params.join( ', ' ) } )`;

		if ( isStatement ) {

			// a call whose value is not used is a statement, separated from the other ones like a block

			builder.addFlowCode( `\n${ builder.tab }${ snippet };\n\n` );

			nodeData.statementGenerated = true;

			return '';

		}

		return builder.format( snippet, type, output );

	}

}

export default FunctionCallNode;

export const call = ( func, ...params ) => {

	params = params.length > 1 || ( params[ 0 ] && params[ 0 ].isNode === true ) ? nodeArray( params ) : nodeObjects( params[ 0 ] );

	return new FunctionCallNode( nodeObject( func ), params );

};

addMethodChaining( 'call', call );
