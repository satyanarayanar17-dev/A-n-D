import { BrandMark } from './brand/brand-mark';
import '@/styles/pages/account.css';

/** The sign-in / register side panel: abstract light and the emblem, no figures and no garments. */
export function AccountCampaign() {
  return (
    <aside className="account-campaign ad-account-art" aria-label="Angels and Demons: both are you">
      <div className="ad-account-art-field" aria-hidden="true" />
      <BrandMark className="ad-account-art-mark" />
      <div className="account-campaign-caption"><p className="eyebrow">Angels &amp; Demons</p><p>Come as<br /><em>you are.</em></p></div>
    </aside>
  );
}
