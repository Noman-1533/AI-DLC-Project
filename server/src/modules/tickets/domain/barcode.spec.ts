import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import bwipjs from 'bwip-js';
import { PNG } from 'pngjs';
import { BARCODE_SYMBOLOGY, barcodeOptions, barcodeSvg } from './barcode';

/**
 * Story 001 AC2 / T-06: the barcode is a real Code 128 of the batch id. Round trip: the encoder's
 * own rendering (same options as the preview SVG) is decoded by ZXing, an independent decoder.
 */
async function decode(data: string): Promise<{ text: string; format: BarcodeFormat }> {
  const png = PNG.sync.read(await bwipjs.toBuffer(barcodeOptions(data)));
  const luminance = new Uint8ClampedArray(png.width * png.height);
  for (let i = 0; i < luminance.length; i++) {
    const [r, g, b, a] = png.data.subarray(i * 4, i * 4 + 4);
    // Transparent background → white; otherwise the grey level.
    luminance[i] = a < 128 ? 255 : Math.round((r + g + b) / 3);
  }
  const reader = new MultiFormatReader();
  reader.setHints(new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]]]));
  const result = reader.decode(
    new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, png.width, png.height))),
  );
  return { text: result.getText(), format: result.getBarcodeFormat() };
}

describe('ticket barcode: Code 128 (plan decisions 1-2)', () => {
  it('decodes to "B-24187" as CODE_128', async () => {
    await expect(decode('B-24187')).resolves.toEqual({
      text: 'B-24187',
      format: BarcodeFormat.CODE_128,
    });
  });

  it.each(['B-24188', 'b-x/42 Q', 'TKT-000001'])('round-trips %s', async (data) => {
    expect((await decode(data)).text).toBe(data);
  });

  it('the preview SVG is a drawn symbol (bars), the printer gets the symbology name', () => {
    const svg = barcodeSvg('B-24187');
    expect(svg).toMatch(/^<svg viewBox="0 0 \d+ \d+" xmlns="http:\/\/www\.w3\.org\/2000\/svg">/);
    expect((svg.match(/M\d+ \d+L\d+ \d+/g) ?? []).length).toBeGreaterThan(10);
    expect(svg).not.toBe(barcodeSvg('B-24188'));
    expect(BARCODE_SYMBOLOGY).toBe('CODE128');
  });
});
