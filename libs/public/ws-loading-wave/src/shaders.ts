/*
 * Public API Surface of @wolsok/loading-wave/shaders: the built-in shaders
 * beside the default. A secondary entry point of their own, so an app that
 * shares the lib's main entry (Native Federation bundles an entry whole)
 * loads none of them until it imports one.
 */
export { circuitTracesShader } from './core/webgl/shaders/circuit-traces.shader';
export { dataBusShader } from './core/webgl/shaders/data-bus.shader';
export { dieScanShader } from './core/webgl/shaders/die-scan.shader';
export { signalTraceShader } from './core/webgl/shaders/signal-trace.shader';
export { sparkFrontShader } from './core/webgl/shaders/spark-front.shader';
