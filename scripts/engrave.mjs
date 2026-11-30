import fs from 'node:fs';
import createVerovioModule from 'verovio/wasm';
import {VerovioToolkit} from 'verovio/esm';

const directory = process.argv[2];
const width = Number(process.argv[3]);
const toolkit = new VerovioToolkit(await createVerovioModule());
toolkit.setOptions({
  adjustPageHeight: true,
  breaks: 'encoded',
  footer: 'none',
  header: 'none',
  pageHeight: 50000,
  pageWidth: width,
  pageMarginBottom: 65,
  pageMarginTop: 32,
  pageMarginLeft: 30,
  pageMarginRight: 40,
  spacingSystem: 15,
  svgViewBox: true,
});
if (!toolkit.loadData(fs.readFileSync(directory + '/score.musicxml', 'utf8'))) {
  throw new Error('Cannot engrave the generated MusicXML');
}
if (toolkit.getPageCount() !== 1) throw new Error('Score exceeds the template page limit');
fs.writeFileSync(directory + '/engraved.svg', toolkit.renderToSVG(1));
