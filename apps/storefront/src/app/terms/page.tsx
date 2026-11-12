import type { Metadata } from 'next';
import { PageShell } from '@/components/site/page-shell';
import { TbcBanner } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { PolicyLayout } from '@/components/editorial/policy';
import { PolicySections } from '@/components/editorial/policy-sections';
import { TERMS } from '@/content/pages/legal';
import type { FactId } from '@/content/facts';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = TERMS.meta;

export default function TermsPage() {
  const policy = TERMS;
  const pending = policy.sections.flatMap(section => [...(section.facts?.map(item => item.id) ?? []), ...(section.clauses ?? [])]) as FactId[];
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={policy.head.eyebrow} title={policy.head.title} lead={policy.head.lead}>
        <div className="ed-banner-wrap"><TbcBanner ids={pending}>{policy.banner}</TbcBanner></div>
      </PageHead>
      <PolicyLayout toc={policy.sections}>
        <PolicySections sections={policy.sections} />
      </PolicyLayout>
    </PageShell>
  );
}
