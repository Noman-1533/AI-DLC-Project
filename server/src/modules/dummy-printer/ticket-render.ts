/** The parts of a print-ready ticket the preview needs. */
export interface RenderableTicket {
  header: string;
  lines: readonly string[];
  barcode: { symbology: 'CODE128'; data: string };
}

/**
 * Plan decision 2: the Dummy Printer's plain-text preview. The header, the lines in order (blank
 * lines kept), then a barcode marker and the barcode text below it, as on a printed ticket. The
 * scannable barcode image is drawn where the preview is shown (bolt 015/016), not here.
 */
export function renderTicket(ticket: RenderableTicket): string {
  return [
    ticket.header,
    ...ticket.lines,
    `[CODE 128: ${ticket.barcode.data}]`,
    ticket.barcode.data,
  ].join('\n');
}
