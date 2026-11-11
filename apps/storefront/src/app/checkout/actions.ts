'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { request } from '@/lib/commerce';
import { getCustomer, getCheckout, getOwnedOrder, type FormState, type CheckoutOrder } from '@/lib/customer';
import { address, field } from '@/lib/customer-validation';
import { idInput } from '@/lib/validation';

const write = { session: true, writeSession: true };
const selection = '__typename ... on Order { id } ... on ErrorResult { errorCode }';
type Result = { errorCode?: string; id?: string };
async function authenticated() { const { customer } = await getCustomer(); if (!customer?.user?.verified) throw new Error('Sign in with a verified account to check out.'); return customer; }
function errorState(error: unknown): FormState { return { ok: false, message: error instanceof Error && !error.message.startsWith('Commerce') ? error.message : 'The shop is unavailable. Your payment result has not been confirmed; retry with the same attempt.' }; }

export async function checkoutAddressAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const customer = await authenticated();
    const { order } = await getCheckout(); if (!order?.lines.length) throw new Error('Your bag is empty.');
    if (order.state !== 'AddingItems') throw new Error('This order is already awaiting a payment result. Review it before making changes.');
    const savedId = idInput(form.get('savedAddressId'));
    let input;
    if (savedId) {
      const saved = customer.addresses.find(item => item.id === savedId); if (!saved) throw new Error('That address is unavailable.');
      input = { fullName: saved.fullName, streetLine1: saved.streetLine1, streetLine2: saved.streetLine2, city: saved.city, province: saved.province, postalCode: saved.postalCode, phoneNumber: saved.phoneNumber, countryCode: saved.country.code };
    } else input = address(form);
    const shipping = await request<{ setOrderShippingAddress: Result }>(`mutation ShippingAddress($input: CreateAddressInput!) { setOrderShippingAddress(input: $input) { ${selection} } }`, { input }, write);
    if (shipping.setOrderShippingAddress.errorCode) throw new Error('The shipping address could not be saved.');
    const billing = await request<{ setOrderBillingAddress: Result }>(`mutation BillingAddress($input: CreateAddressInput!) { setOrderBillingAddress(input: $input) { ${selection} } }`, { input }, write);
    if (billing.setOrderBillingAddress.errorCode) throw new Error('The billing address could not be saved.');
    revalidatePath('/checkout'); return { ok: true, message: 'Shipping and billing address saved. Choose your delivery method below.' };
  } catch (error) { return errorState(error); }
}
export async function shippingAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    await authenticated(); const id = idInput(form.get('shippingMethodId')); const { methods, order } = await getCheckout();
    if (!id || !methods.some(method => method.id === id) || !order?.shippingAddress?.streetLine1) throw new Error('Save your address and choose an available delivery method.');
    const data = await request<{ setOrderShippingMethod: Result }>(`mutation Delivery($id: ID!) { setOrderShippingMethod(shippingMethodId: [$id]) { ${selection} } }`, { id }, write);
    if (data.setOrderShippingMethod.errorCode) throw new Error('This delivery method is no longer available.');
    revalidatePath('/checkout'); return { ok: true, message: 'Delivery selected. Review the server-calculated total below.' };
  } catch (error) { return errorState(error); }
}
export type PaymentState = FormState & { declined?: boolean };
export async function paymentAction(_previous: PaymentState, form: FormData): Promise<PaymentState> {
  let destination: string | null = null;
  try {
    const customer = await authenticated();
    const code = field(form, 'orderCode', 80), orderId = idInput(form.get('orderId')), outcome = field(form, 'outcome', 10), idempotencyKey = field(form, 'idempotencyKey', 100);
    if (!orderId || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(idempotencyKey) || !['success', 'decline'].includes(outcome)) throw new Error('The simulation attempt is invalid. Reload checkout and try again.');
    const owned = await getOwnedOrder(code, customer.id); if (!owned || owned.id !== orderId) throw new Error('This order is unavailable for your account.');
    if (!owned.active && ['PaymentSettled', 'PaymentAuthorized', 'Shipped', 'Delivered', 'PartiallyShipped', 'PartiallyDelivered'].includes(owned.state)) destination = `/account/orders/${encodeURIComponent(owned.code)}`;
    else {
      const data = await request<{ simulateLocalPayment: { success: boolean; errorCode?: string; message: string; order: CheckoutOrder | null } }>('mutation LocalPayment($orderId: ID!, $outcome: String!, $key: String!) { simulateLocalPayment(orderId: $orderId, outcome: $outcome, idempotencyKey: $key) { success errorCode message order { id code state } } }', { orderId, outcome, key: idempotencyKey }, write);
      if (!data.simulateLocalPayment.success) {
        revalidatePath('/checkout');
        const declined = data.simulateLocalPayment.errorCode === 'PAYMENT_DECLINED_ERROR';
        return { ok: false, declined, message: declined ? 'The local simulator declined this attempt. No money moved. Start a new attempt to try the successful path.' : data.simulateLocalPayment.errorCode === 'INSUFFICIENT_STOCK' ? 'Stock changed. Return to your bag and reduce the quantity or choose another size.' : 'The simulation could not confirm this order. No real money is involved. Retry this attempt or check your order history.' };
      }
      if (!data.simulateLocalPayment.order || !['PaymentSettled', 'PaymentAuthorized'].includes(data.simulateLocalPayment.order.state)) throw new Error('The order is not confirmed yet. Check your order history before retrying.');
      destination = `/account/orders/${encodeURIComponent(data.simulateLocalPayment.order.code)}?confirmed=local`;
    }
  } catch (error) { return errorState(error); }
  revalidatePath('/account'); revalidatePath('/cart'); revalidatePath('/checkout'); redirect(destination!);
}

export async function returnAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const customer = await authenticated(); const code = field(form, 'orderCode', 80), reason = field(form, 'reason', 1000);
    if (reason.length < 10) throw new Error('Please explain your return request in at least 10 characters.');
    const order = await getOwnedOrder(code, customer.id); if (!order) throw new Error('Order not found.');
    await request('mutation ReturnRequest($id: ID!, $reason: String!) { requestLocalReturn(orderId: $id, reason: $reason) { id status } }', { id: order.id, reason }, write);
    revalidatePath(`/account/orders/${code}`); return { ok: true, message: 'Your local return request was submitted for administrator review. A request does not confirm a refund.' };
  } catch (error) { return errorState(error); }
}
