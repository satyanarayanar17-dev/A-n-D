import { readEnvironment } from '../../environment';
import { RazorpayClient } from './client';

let cached: { key: string; client: RazorpayClient } | undefined;

/** One client per distinct configuration, shared by the service and the payment handler. Throws in simulator mode. */
export function gatewayClient(): RazorpayClient {
  const settings = readEnvironment().razorpay;
  if (!settings) throw new Error('Razorpay is not enabled (PAYMENT_MODE=simulator).');
  const key = `${settings.apiBase}|${settings.keyId}|${settings.keySecret}`;
  if (cached?.key !== key) cached = { key, client: new RazorpayClient(settings) };
  return cached.client;
}
