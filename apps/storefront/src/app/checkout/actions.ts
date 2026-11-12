'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { request } from '@/lib/commerce';
import { getCustomer, getCheckout, getOwnedOrder, type FormState } from '@/lib/customer';
import { address, email, field, person } from '@/lib/customer-validation';
import { idInput } from '@/lib/validation';
import { confirmPayment, createPaymentSession, getPaymentConfig, type ConfirmResult, type PaymentProof, type PaymentSession } from '@/lib/checkout-api';
import { storeReceipt, validOrderCode } from '@/lib/receipt';

const write = { session: true, writeSession: true };
const selection = '__typename ... on Order { id } ... on ErrorResult { errorCode message }';
type Result = { errorCode?: string; id?: string; message?: string };

/** Messages written for the customer. Anything else that goes wrong is shown as a generic "unavailable". */
class UserError extends Error {}
const UNAVAILABLE = 'The shop is unavailable right now. Nothing has been charged. Please try again in a moment.';
function errorState(error: unknown): FormState { return { ok: false, message: error instanceof UserError ? error.message : UNAVAILABLE }; }

async function activeCheckout() {
  const { order, methods, online } = await getCheckout();
  if (!online) throw new UserError(UNAVAILABLE);
  if (!order?.lines.length) throw new UserError('Your bag is empty.');
  return { order, methods };
}

/** Step 1. A guest gives an email and name; a signed-in customer already has them on the order. */
export async function contactAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const { order } = await activeCheckout();
    if (order.state !== 'AddingItems') throw new UserError('This order is already awaiting payment. Review it before making changes.');
    const { customer } = await getCustomer();
    if (customer) return { ok: true, message: 'You are signed in. Your account details are used for this order.' };
    const { firstName, lastName, phoneNumber } = person(form);
    const emailAddress = email(form);
    const data = await request<{ setCustomerForOrder: Result }>(`mutation Contact($input: CreateCustomerInput!) { setCustomerForOrder(input: $input) { ${selection} } }`,
      { input: { emailAddress, firstName, lastName, ...(phoneNumber ? { phoneNumber } : {}) } }, write);
    const result = data.setCustomerForOrder;
    if (result.errorCode === 'EMAIL_ADDRESS_CONFLICT_ERROR') throw new UserError('That email address already has an account. Sign in to continue, or use a different address.');
    if (result.errorCode) throw new UserError('Your contact details could not be saved. Please check them and try again.');
    revalidatePath('/checkout');
    return { ok: true, message: 'Contact details saved.' };
  } catch (error) { return errorState(error); }
}

/** Step 2. Shipping and billing are the same address in this preview. */
export async function checkoutAddressAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const { order } = await activeCheckout();
    if (!order.customer) throw new UserError('Add your contact details first.');
    if (order.state !== 'AddingItems') throw new UserError('This order is already awaiting payment. Review it before making changes.');
    const savedId = idInput(form.get('savedAddressId'));
    let input;
    if (savedId) {
      const { customer } = await getCustomer();
      const saved = customer?.addresses.find(item => item.id === savedId);
      if (!saved) throw new UserError('That address is unavailable.');
      input = { fullName: saved.fullName, streetLine1: saved.streetLine1, streetLine2: saved.streetLine2, city: saved.city, province: saved.province, postalCode: saved.postalCode, phoneNumber: saved.phoneNumber, countryCode: saved.country.code };
    } else input = address(form);
    const shipping = await request<{ setOrderShippingAddress: Result }>(`mutation ShippingAddress($input: CreateAddressInput!) { setOrderShippingAddress(input: $input) { ${selection} } }`, { input }, write);
    if (shipping.setOrderShippingAddress.errorCode) throw new UserError('The delivery address could not be saved. Please check it and try again.');
    const billing = await request<{ setOrderBillingAddress: Result }>(`mutation BillingAddress($input: CreateAddressInput!) { setOrderBillingAddress(input: $input) { ${selection} } }`, { input }, write);
    if (billing.setOrderBillingAddress.errorCode) throw new UserError('The billing address could not be saved. Please check it and try again.');
    revalidatePath('/checkout');
    return { ok: true, message: 'Address saved.' };
  } catch (error) { return errorState(error); }
}

/** Step 3. */
export async function shippingAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const { order, methods } = await activeCheckout();
    const id = idInput(form.get('shippingMethodId'));
    if (!id || !methods.some(method => method.id === id) || !order.shippingAddress?.streetLine1) throw new UserError('Save your address and choose an available delivery method.');
    const data = await request<{ setOrderShippingMethod: Result }>(`mutation Delivery($id: ID!) { setOrderShippingMethod(shippingMethodId: [$id]) { ${selection} } }`, { id }, write);
    if (data.setOrderShippingMethod.errorCode) throw new UserError('This delivery method is no longer available.');
    revalidatePath('/checkout');
    return { ok: true, message: 'Delivery selected.' };
  } catch (error) { return errorState(error); }
}

// ------------------------------------------------------------------ payment

export type PaymentState = FormState & { declined?: boolean; pending?: boolean; proof?: PaymentProof };

/** Friendly wording for the API's result codes; unknown codes fall back to the API's own (already customer-safe) message. */
function paymentMessage(code: string, fallback: string): string {
  switch (code) {
    case 'EMPTY_ORDER': return 'Your bag is empty.';
    case 'CONTACT_MISSING': case 'ADDRESS_INCOMPLETE': case 'SHIPPING_MISSING': return 'Complete your contact details, delivery address and delivery method first.';
    case 'UNSUPPORTED_CURRENCY': return 'This order cannot be paid in its currency.';
    case 'GATEWAY_UNAVAILABLE': case 'TRANSIENT_ERROR': return 'The payment service is unavailable right now. You have not been charged. Please try again in a moment.';
    case 'RATE_LIMITED': return 'Too many attempts in a short time. Please wait a moment and try again.';
    case 'INVALID_SIGNATURE': case 'UNKNOWN_SESSION': case 'PAYMENT_NOT_FOUND': return 'We could not verify this payment, so the order has not been placed.';
    default: return fallback || UNAVAILABLE;
  }
}

/** Only ever call a gateway on this machine from a development server. */
function loopbackOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.username || url.password) throw new UserError('The mock payment gateway is not available.');
  return url.origin;
}

/** The order the visitor is paying for must be their own active bag. */
async function payableOrder(orderId: string | null, orderCode: string) {
  if (!orderId || !validOrderCode(orderCode)) throw new UserError('This payment attempt is invalid. Reload checkout and try again.');
  const { order } = await activeCheckout();
  if (order.id !== orderId || order.code !== orderCode) throw new UserError('This order is no longer your active bag. Reload checkout and try again.');
  return order;
}

/** Turns the API's verdict into either a redirect target or a state for the panel. */
async function settle(result: ConfirmResult, proof: PaymentProof): Promise<{ destination: string } | PaymentState> {
  if (result.status === 'PAID' && result.order) {
    await storeReceipt(result.order.code, result.receipt);
    return { destination: `/order/${encodeURIComponent(result.order.code)}` };
  }
  if (result.status === 'PENDING') return { ok: false, pending: true, proof, message: 'Your payment has reached the gateway and is being confirmed. Please do not pay again: this page will complete as soon as it is.' };
  if (result.status === 'REFUND_INITIATED') return { ok: false, declined: true, message: 'Your payment was received, but the order could no longer be completed (stock or price changed). A refund has been started automatically.' };
  return { ok: false, declined: true, message: paymentMessage(result.code, result.message) };
}
const isDestination = (value: { destination: string } | PaymentState): value is { destination: string } => 'destination' in value;

function finish(outcome: { destination: string } | PaymentState): PaymentState {
  if (isDestination(outcome)) {
    revalidatePath('/cart'); revalidatePath('/checkout'); revalidatePath('/account');
    redirect(outcome.destination);
  }
  return outcome;
}

/** The development simulator (no gateway involved). Kept as the local fallback and for the test suite. */
export async function paymentAction(_previous: PaymentState, form: FormData): Promise<PaymentState> {
  let outcome: { destination: string } | PaymentState;
  try {
    const orderCode = field(form, 'orderCode', 80), outcomeName = field(form, 'outcome', 10), idempotencyKey = field(form, 'idempotencyKey', 100);
    const order = await payableOrder(idInput(form.get('orderId')), orderCode);
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(idempotencyKey) || !['success', 'decline'].includes(outcomeName)) throw new UserError('The simulation attempt is invalid. Reload checkout and try again.');
    const data = await request<{ simulateLocalPayment: { success: boolean; errorCode?: string; message: string; order: { id: string; code: string; state: string } | null; receipt: string | null } }>(
      'mutation LocalPayment($orderId: ID!, $outcome: String!, $key: String!) { simulateLocalPayment(orderId: $orderId, outcome: $outcome, idempotencyKey: $key) { success errorCode message receipt order { id code state } } }',
      { orderId: order.id, outcome: outcomeName, key: idempotencyKey }, write);
    const result = data.simulateLocalPayment;
    if (!result.success) {
      revalidatePath('/checkout');
      const declined = result.errorCode === 'PAYMENT_DECLINED_ERROR';
      return { ok: false, declined, message: declined ? 'The simulator declined this attempt. No money moved. Start a new attempt to try the successful path.' : result.errorCode === 'INSUFFICIENT_STOCK' ? 'Stock changed. Return to your bag and reduce the quantity or choose another size.' : 'The simulation could not confirm this order. No real money is involved. Please try again.' };
    }
    if (!result.order || !['PaymentSettled', 'PaymentAuthorized'].includes(result.order.state)) throw new UserError('The order is not confirmed yet. Please try again.');
    await storeReceipt(result.order.code, result.receipt);
    outcome = { destination: `/order/${encodeURIComponent(result.order.code)}` };
  } catch (error) { return errorState(error); }
  return finish(outcome);
}

/**
 * The mock gateway, end to end on the server: create the payment session, let the mock "customer" pay inside its hosted
 * checkout, then confirm with the three values Razorpay Checkout would hand the browser. Development only.
 */
export async function mockPaymentAction(_previous: PaymentState, form: FormData): Promise<PaymentState> {
  let outcome: { destination: string } | PaymentState;
  try {
    const orderCode = field(form, 'orderCode', 80), choice = field(form, 'outcome', 10), method = field(form, 'method', 10);
    const order = await payableOrder(idInput(form.get('orderId')), orderCode);
    if (!['success', 'failed'].includes(choice) || !['card', 'upi'].includes(method)) throw new UserError('This payment attempt is invalid. Reload checkout and try again.');
    const config = await getPaymentConfig();
    if (config?.mode !== 'razorpay-mock' || !config.mockOrigin) throw new UserError('The mock payment gateway is not enabled.');
    const origin = loopbackOrigin(config.mockOrigin);
    const created = await createPaymentSession(order.id);
    if (!created.ok || !created.session) return { ok: false, declined: true, message: paymentMessage(created.code, created.message) };
    const paid = await fetch(`${origin}/__mock/pay?${new URLSearchParams({ orderId: created.session.razorpayOrderId, outcome: choice, deliver: 'client', method })}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    const body = await paid.json().catch(() => null) as { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string | null } | null;
    if (!body?.razorpay_payment_id || !body.razorpay_signature || !body.razorpay_order_id) return { ok: false, declined: true, message: 'The mock gateway declined this payment. No money moved. You can try again.' };
    const proof: PaymentProof = { orderCode, razorpayOrderId: body.razorpay_order_id, razorpayPaymentId: body.razorpay_payment_id, razorpaySignature: body.razorpay_signature };
    outcome = await settle(await confirmPayment(proof), proof);
  } catch (error) { return errorState(error); }
  return finish(outcome);
}

/** A real Razorpay Checkout session (test mode): the browser opens the gateway with these values. */
export async function startPaymentSession(orderId: string, orderCode: string): Promise<{ ok: boolean; message: string; session?: PaymentSession }> {
  try {
    const order = await payableOrder(idInput(orderId), orderCode);
    const created = await createPaymentSession(order.id);
    if (!created.ok || !created.session) return { ok: false, message: paymentMessage(created.code, created.message) };
    return { ok: true, message: '', session: created.session };
  } catch (error) { return { ok: false, message: error instanceof UserError ? error.message : UNAVAILABLE }; }
}

/** Confirms a payment with the proof the gateway handed the browser (Razorpay Checkout, or a retry while pending). */
export async function confirmPaymentAction(_previous: PaymentState, form: FormData): Promise<PaymentState> {
  let outcome: { destination: string } | PaymentState;
  try {
    const orderCode = field(form, 'orderCode', 80), razorpayOrderId = field(form, 'razorpayOrderId', 60), razorpayPaymentId = field(form, 'razorpayPaymentId', 60), razorpaySignature = field(form, 'razorpaySignature', 128);
    if (!validOrderCode(orderCode) || !/^order_[A-Za-z0-9]{6,40}$/.test(razorpayOrderId) || !/^pay_[A-Za-z0-9]{6,40}$/.test(razorpayPaymentId) || !/^[0-9a-f]{64}$/i.test(razorpaySignature)) throw new UserError('This payment could not be verified. Reload checkout and try again.');
    const proof: PaymentProof = { orderCode, razorpayOrderId, razorpayPaymentId, razorpaySignature };
    outcome = await settle(await confirmPayment(proof), proof);
  } catch (error) { return errorState(error); }
  return finish(outcome);
}

// ------------------------------------------------------------------ account: returns

/** Return requests belong to signed-in, verified accounts (a guest asks through the order's contact details instead). */
export async function returnAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const { customer } = await getCustomer();
    if (!customer?.user?.verified) throw new UserError('Sign in with a verified account to request a return.');
    const code = field(form, 'orderCode', 80), reason = field(form, 'reason', 1000);
    if (reason.length < 10) throw new UserError('Please explain your return request in at least 10 characters.');
    const order = await getOwnedOrder(code, customer.id);
    if (!order) throw new UserError('Order not found.');
    await request('mutation ReturnRequest($id: ID!, $reason: String!) { requestLocalReturn(orderId: $id, reason: $reason) { id status } }', { id: order.id, reason }, write);
    revalidatePath(`/account/orders/${code}`);
    return { ok: true, message: 'Your return request was submitted for review. A request does not confirm a refund.' };
  } catch (error) { return errorState(error); }
}
