import type { SessionView } from '../../api/types';
import { formatMg, formatWeight } from '../../format';
import { t } from '../../i18n/en';

/** "3 kg precision" → "3 kg" (the rail's short scale name, as in the prototype). */
const shortScale = (label: string) => label.split(' ').slice(0, 2).join(' ');

/**
 * The recipe rail: head and one row per component in sequence. Rows are not selectable:
 * the server enforces strict sequence (bolt 009 plan decision 5). A confirmed row shows the
 * weight the server recorded, "✓ 1241.5" (bolt 011). The swatch is the session's own colour
 * snapshot, else the station recipe's, else neutral grey.
 */
export function RecipeRail({
  session,
  colours,
}: {
  session: SessionView;
  colours: ReadonlyMap<number, string>;
}) {
  const done = session.components.filter((c) => c.state === 'CONFIRMED').length;
  return (
    <aside className="rail" aria-label={t('weigh.recipe', { shade: session.batch.shade })}>
      <div className="rail-head">
        <span className="t">{t('weigh.recipe', { shade: session.batch.shade })}</span>
        <span className="v">{session.batchId}</span>
        <span className="m">{t('weigh.progress', { done, total: session.components.length })}</span>
      </div>
      <ol className="comps">
        {session.components.map((c) => (
          <li
            key={c.seq}
            className="comp"
            data-state={c.state.toLowerCase()}
            data-seq={c.seq}
            data-overridden={c.result === 'OVERRIDDEN' ? 'true' : undefined}
          >
            <span
              className="swatch"
              aria-hidden="true"
              style={{ background: c.colour ?? colours.get(c.seq) ?? 'var(--hmi-dim)' }}
            />
            <span>
              <span className="nm">{c.name}</span>
              <br />
              <span className="sub">
                {c.dyestuffCode} · {shortScale(c.scale.label)}
              </span>
            </span>
            <span>
              <span className="qty">{formatWeight(c.targetMg, c.scale.uom)}</span>
              <br />
              <span className="st">
                {c.state === 'CONFIRMED' && c.actualMg !== null
                  ? t(c.result === 'OVERRIDDEN' ? 'weigh.actualOverridden' : 'weigh.actual', {
                      weight: formatMg(c.actualMg, c.scale.uom),
                    })
                  : t(`weigh.state.${c.state}`)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
