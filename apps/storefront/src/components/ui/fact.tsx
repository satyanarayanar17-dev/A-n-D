import { getFact, outstandingFacts, type FactId } from '@/content/facts';

/**
 * Renders a business fact, or a visible "to be confirmed" chip while it has not been confirmed.
 * Pages never hard-code delivery times, return windows, measurements or legal clauses.
 */
export function Fact({ id }: { id: FactId }) {
  const fact = getFact(id);
  if (fact.status === 'confirmed' && fact.value) return <>{fact.value}</>;
  return <span className="ad-chip" data-fact={id} title={fact.hint}>{fact.label}: to be confirmed</span>;
}

/** A block-level legal or policy clause: its title, and either the confirmed text or what is still needed. */
export function LegalClause({ id }: { id: FactId }) {
  const fact = getFact(id);
  return (
    <div className="ad-clause" data-fact={id}>
      <h3 className="ad-h3">{fact.label}</h3>
      {fact.status === 'confirmed' && fact.value
        ? <p>{fact.value}</p>
        : <p><span className="ad-chip">To be confirmed</span> <span className="ad-muted">{fact.hint}</span></p>}
    </div>
  );
}

/** One banner for a page that still depends on unconfirmed facts. Renders nothing once they are all confirmed. */
export function TbcBanner({ ids, children }: { ids: readonly FactId[]; children?: React.ReactNode }) {
  const pending = outstandingFacts().filter(fact => ids.includes(fact.id));
  if (!pending.length) return null;
  return (
    <div className="ad-banner" role="note" data-tbc-banner="">
      <span className="ad-chip">To be confirmed</span>
      <p>{children ?? 'Some details on this page are still being confirmed and will be published before launch.'}</p>
    </div>
  );
}
