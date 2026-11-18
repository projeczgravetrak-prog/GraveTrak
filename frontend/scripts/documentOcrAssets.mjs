import { createReadStream, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// Serve the engine and language from this application. Certificates never go to an OCR provider.
export function documentOcrAssets() {
  const require = createRequire(import.meta.url);
  const core = dirname(require.resolve('tesseract.js-core/package.json'));
  const assets = new Map([
    ['worker.min.js', require.resolve('tesseract.js/dist/worker.min.js')],
    ['eng.traineddata.gz', join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int/eng.traineddata.gz')],
    ...['tesseract-core', 'tesseract-core-simd', 'tesseract-core-lstm', 'tesseract-core-simd-lstm']
      .flatMap(name => ['.wasm.js', '.wasm'].map(extension => [name + extension, join(core, name + extension)])),
  ]);
  return {
    name: 'gravetrak-document-ocr',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url?.split('?')[0].replace(/^\/document-ocr\//, '');
        if (!assets.has(name)) return next();
        response.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : 'application/gzip');
        createReadStream(assets.get(name)).pipe(response);
      });
    },
    generateBundle() {
      for (const [name, path] of assets) this.emitFile({ type: 'asset', fileName: `document-ocr/${name}`, source: readFileSync(path) });
    },
  };
}
