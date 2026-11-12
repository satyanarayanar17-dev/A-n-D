/** Order states that make a customer eligible for After Hours: a settled order, or one already shipped or delivered. */
export const ELIGIBLE_ORDER_STATES = ['PaymentSettled', 'PartiallyShipped', 'Shipped', 'PartiallyDelivered', 'Delivered'] as const;

export const INVITATION_TTL_MS = 30 * 24 * 3_600_000;
/** The hourly sweep only looks at recently placed orders: it is a backstop for a missed event, not a backfill. */
export const SWEEP_ORDER_WINDOW_MS = 48 * 3_600_000;
export const UPLOAD_DIRECTORY_NAME = 'private/uploads';
