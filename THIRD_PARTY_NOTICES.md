# Third-party notices

The bundled `public/vendor/model-engine.js` includes:

- Three.js 0.180.0, MIT license. License text: `THIRD_PARTY_LICENSES/three-LICENSE.txt`.
- cannon-es 0.20.0, MIT license. License text: `THIRD_PARTY_LICENSES/cannon-es-LICENSE.txt`.

esbuild 0.28.0 is an optional development tool for rebuilding the bundled engine, licensed under MIT. Its license is in `THIRD_PARTY_LICENSES/esbuild-LICENSE.txt`.

The campaign reference cards link to work published by the brands and creative teams identified in `docs/reference-sources.json`. The local application loads campaign previews from the publishers’ image hosts. The distribution includes attribution, primary-source links, short excerpts, and editorial reference notes. It does not include third-party campaign image files. Copyright remains with the respective rights holders. The original site link on each card also works independently of the preview.

The generated packaging and cultural concept illustrations are distinguishable from uploaded images and AI API results. This distribution does not grant rights to third-party reference imagery, brand names or user-uploaded material. No license for the author's own application source is selected by this packaging step; the author can choose a license when publishing the repository.

Optional frontend test dependencies: jsdom 26.1.0 (MIT) and fake-indexeddb 6.0.0 (Apache-2.0). Their license texts are included in `THIRD_PARTY_LICENSES/`; transitive dependency licenses remain in the respective packages installed through the locked npm dependency file. These packages are not needed to run the Python application.

Optional local embedding uses BAAI/bge-small-zh-v1.5 (MIT), downloaded explicitly by the user; model weights are not redistributed in this package. Model card and license: https://huggingface.co/BAAI/bge-small-zh-v1.5 . The optional sentence-transformers package and its dependencies retain their respective upstream licenses.
