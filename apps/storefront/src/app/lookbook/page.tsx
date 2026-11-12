import type { Metadata } from 'next';
import { pairIndex } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { PageHead } from '@/components/editorial/page-head';
import { ClosingCta, Note } from '@/components/editorial/blocks';
import { LookSpread } from '@/components/lookbook/look-spread';
import { LookbookFilterNav } from '@/components/lookbook/side-filter';
import { LOOKBOOK_PAGE } from '@/content/pages/lookbook';
import lookbookData from '@/content/lookbook.json';
import { LOOKBOOK_FILTERS, hasStandIns, looksFor, parseLookbookFilter, type LookbookFile, type LookbookFilter } from '@/lib/lookbook';
import '@/styles/pages/editorial.css';
import '@/styles/pages/lookbook.css';

export const metadata: Metadata = LOOKBOOK_PAGE.meta;

const lookbook = lookbookData as unknown as LookbookFile;

/** /lookbook?side=all|angels|demons. The filter is a plain query string, so it works without script. */
export default async function LookbookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filter = parseLookbookFilter((await searchParams).side);
  const looks = looksFor(lookbook, filter);
  const counts = Object.fromEntries(LOOKBOOK_FILTERS.map(item => [item, looksFor(lookbook, item).length])) as Record<LookbookFilter, number>;
  const page = LOOKBOOK_PAGE;
  return (
    <PageShell side="both" className="ed-page lb-page">
      <PageHead eyebrow={page.head.eyebrow} title={page.head.title} lead={page.head.lead}>
        <LookbookFilterNav active={filter} counts={counts} />
        {hasStandIns(looks) && (
          <div className="lb-intro">
            <Note title={page.notice.title}>{page.notice.text}</Note>
          </div>
        )}
      </PageHead>

      <div className="ad-container" data-lookbook-filter={filter}>
        {looks.length ? (
          <ol className="lb-looks" aria-label="Looks">
            {looks.map((look, index) => (
              <LookSpread key={look.id} look={look} index={index} position={index + 1} priority={index === 0} pairIndex={pairIndex} />
            ))}
          </ol>
        ) : (
          <p className="ed-small" style={{ paddingBlock: 64 }}>{page.empty}</p>
        )}
      </div>

      <Section className="ed-closing">
        <ClosingCta line={page.closing.line} lead={page.closing.lead} actions={page.closing.actions} />
      </Section>
    </PageShell>
  );
}
