import type { TicketView } from '../../api/types';
import { t } from '../../i18n/en';

const RULE = /^-{8,}$/;

/**
 * The paper-styled ticket of V3 (prototype L590-610, story 006/006 AC4). Every line is the server's
 * composition from the stored records (story 005/001); a dashed rule stands for a line of dashes.
 * The barcode is the server's Code 128 SVG shown as an image: it is not drawn again here (story
 * technical note), and an image cannot run anything inside the SVG (plan decision 5).
 */
export function TicketPreview({ ticket }: { ticket: TicketView }) {
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ticket.barcode.svg)}`;
  return (
    <div className="ticket" aria-label={t('done.ticket.label')}>
      <div className="c bold">{ticket.header}</div>
      {ticket.lines.map((line, i) =>
        RULE.test(line) ? (
          <hr key={i} />
        ) : (
          <div key={i} className="ln">
            {line}
          </div>
        ),
      )}
      <img
        className="barcode"
        src={src}
        alt={t('done.ticket.barcode', { data: ticket.barcode.data })}
      />
      <div className="c">{ticket.barcode.data}</div>
    </div>
  );
}
