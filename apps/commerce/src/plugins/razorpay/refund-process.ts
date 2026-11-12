import { defaultRefundProcess } from '@vendure/core';

/**
 * Vendure creates every Refund as Pending and then applies the state the payment handler returned. A gateway that
 * has accepted a refund but not yet paid it out answers "Pending", which the default refund process rejects
 * (Pending may only go to Settled or Failed), and the Dashboard would see an error for a refund that is in fact
 * under way. Allowing Pending to stay Pending lets the gateway's `refund.processed` / `refund.failed` webhook (or the
 * reconcile task) finish it later through the normal Settled / Failed transitions.
 */
export const keepRefundPendingProcess: typeof defaultRefundProcess = {
  // Settled and Failed are listed only because the type wants every state; they add nothing to the default process.
  transitions: { Pending: { to: ['Pending'] }, Settled: { to: [] }, Failed: { to: [] } },
};
