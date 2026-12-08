import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
await mkdir('public/vendor',{recursive:true});
await build({stdin:{contents:`export * as THREE from 'three'; export {SVGRenderer} from 'three/addons/renderers/SVGRenderer.js'; export {OrbitControls} from 'three/addons/controls/OrbitControls.js'; export {TransformControls} from 'three/addons/controls/TransformControls.js'; export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'; export {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'; export {OBJExporter} from 'three/addons/exporters/OBJExporter.js'; export {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'; export * as CANNON from 'cannon-es';`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:['es2022'],minify:true,outfile:'public/vendor/model-engine.js'});
console.log('Model Lab engine bundled.');
