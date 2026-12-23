import bwipjs from 'bwip-js';

/** The ticket barcode (T-06, story 001 AC2): Code 128 of the batch id, plan decisions 1-2. */
export const BARCODE_SYMBOLOGY = 'CODE128';

/** The rendering options: shared by the preview SVG and the decode test's PNG. */
export function barcodeOptions(data: string) {
  return { bcid: 'code128', text: data, scale: 2, height: 12, paddingwidth: 10, paddingheight: 2 };
}

/** The barcode as SVG for the on-screen preview (the printer receives the data only). */
export function barcodeSvg(data: string): string {
  return bwipjs.toSVG(barcodeOptions(data));
}
