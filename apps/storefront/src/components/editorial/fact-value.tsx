import { getFact, type FactId } from '@/content/facts';

/**
 * The value of a business fact on its own, for rows that already show the fact's label
 * (a definition list). While the fact is to be confirmed it renders the same visible chip as
 * <Fact>, without repeating the label.
 */
export function FactValue({ id }: { id: FactId }) {
  const fact = getFact(id);
  if (fact.status === 'confirmed' && fact.value) return <>{fact.value}</>;
  return <span className="ad-chip" data-fact={id} title={fact.hint}>To be confirmed</span>;
}

export interface FactRowInput { id: FactId; note?: string }

/** A definition list of facts: the label on the left, the value (or its "to be confirmed" chip) on the right. */
export function FactRows({ items }: { items: readonly FactRowInput[] }) {
  return (
    <dl className="ed-facts">
      {items.map(item => (
        <div key={item.id}>
          <dt>{getFact(item.id).label}</dt>
          <dd><FactValue id={item.id} />{item.note && <span className="ed-facts-note">{item.note}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
