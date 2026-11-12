import type { Metadata } from 'next';
import { PageShell } from '@/components/site/page-shell';
import { TbcBanner } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { PolicyLayout } from '@/components/editorial/policy';
import { PolicySections } from '@/components/editorial/policy-sections';
import { PRIVACY } from '@/content/pages/legal';
import type { FactId } from '@/content/facts';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = PRIVACY.meta;

function CookieList() {
  return (
    <ul className="ed-cookies" aria-label="Cookies and similar storage">
      {PRIVACY.cookies.map(row => (
        <li key={row.name} data-kind={row.kind.toLowerCase()}>
          <strong className="ed-cookie-name">{row.name}</strong>
          <span className="ed-cookie-purpose">{row.purpose}</span>
          <span className="ed-tag ed-cookie-kind">{row.kind}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PrivacyPage() {
  const policy = PRIVACY;
  const pending = policy.sections.flatMap(section => [...(section.facts?.map(item => item.id) ?? []), ...(section.clauses ?? [])]) as FactId[];
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={policy.head.eyebrow} title={policy.head.title} lead={policy.head.lead}>
        <div className="ed-banner-wrap"><TbcBanner ids={pending}>{policy.banner}</TbcBanner></div>
      </PageHead>
      <PolicyLayout toc={policy.sections}>
        <PolicySections
          sections={policy.sections}
          extra={{ cookies: <><CookieList /><p className="ed-small" style={{ marginTop: 14 }}>{policy.cookiesNote}</p></> }}
        />
      </PolicyLayout>
    </PageShell>
  );
}
