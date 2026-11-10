import { renderTicket } from './ticket-render';

describe('renderTicket (plan decision 2)', () => {
  it('lays out the header, the lines in order, then the barcode marker and text', () => {
    expect(
      renderTicket({
        header: 'FCI DYEING — WEIGHING TICKET',
        lines: ['Batch    B-24187', '', 'ALL WITHIN TOLERANCE'],
        barcode: { symbology: 'CODE128', data: 'B-24187' },
      }),
    ).toBe(
      [
        'FCI DYEING — WEIGHING TICKET',
        'Batch    B-24187',
        '',
        'ALL WITHIN TOLERANCE',
        '[CODE 128: B-24187]',
        'B-24187',
      ].join('\n'),
    );
  });

  it('keeps a ticket of only blank lines and the text exactly as given', () => {
    const out = renderTicket({
      header: 'Ünïcode — kept',
      lines: ['', ''],
      barcode: { symbology: 'CODE128', data: 'X' },
    });
    expect(out.split('\n')).toEqual(['Ünïcode — kept', '', '', '[CODE 128: X]', 'X']);
  });
});
