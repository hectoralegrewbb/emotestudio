// Empaqueta las librerías de terceros en un único ESM por librería dentro de vendor/ (la app corre sin build).
import { build } from 'esbuild';

const libs = [
  ['ag-psd', './node_modules/ag-psd/dist-es/index.js', 'psd.js'],
  ['fflate', 'fflate', 'fflate.js'],
  ['gifenc', './node_modules/gifenc/dist/gifenc.esm.js', 'gifenc.js'],
];
for (const [name, entry, out] of libs) {
  await build({ stdin: { contents: `export * from '${entry}';`, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'browser', outfile: `vendor/${out}`, minify: true, logLevel: 'error' });
  console.log('vendor', name, '→', `vendor/${out}`);
}
