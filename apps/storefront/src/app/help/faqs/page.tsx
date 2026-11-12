import type { Metadata } from 'next';
import { PageShell } from '@/components/site/page-shell';
import { PageHead } from '@/components/editorial/page-head';
import { HelpNav } from '@/components/editorial/help-nav';
import { FaqList } from '@/components/editorial/faq-list';
import { FAQ_GROUPS } from '@/content/pages/faqs';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = {
  title: 'FAQs',
  description: 'Answers to the questions people ask first about Angels & Demons: sides, pairs, fit, ordering, delivery, returns and After Hours.',
};

export default function FaqsPage() {
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow="Help · FAQs" title="The questions *people ask first.*" lead="Short answers about sides, pairs, fit, ordering and the community. Where a detail is still being confirmed, you will see it marked.">
        <HelpNav current="faqs" />
      </PageHead>
      <div className="ad-container" style={{ paddingBlock: 'clamp(40px, 6vw, 88px)' }}>
        <FaqList groups={FAQ_GROUPS} />
      </div>
    </PageShell>
  );
}
