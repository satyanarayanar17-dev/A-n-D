import { DeepPartial, Order, Payment, ProductVariant, VendureEntity } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';

/** One gateway order per payment session. A changed cart supersedes it; a successful payment marks it PAID. */
export type RazorpayOrderStatus = 'CREATED' | 'PAID' | 'SUPERSEDED';
/**
 * CAPTURED  the gateway holds the money, nothing is settled yet (also the row's first state)
 * SETTLED   a Vendure Payment exists and the order is placed
 * FAILED    the gateway reports a failed attempt; no money moved
 * REFUND_PENDING / REFUNDED  settlement was refused, so the whole amount goes back automatically
 */
export type RazorpayPaymentStatus = 'CAPTURED' | 'SETTLED' | 'FAILED' | 'REFUND_PENDING' | 'REFUNDED';
export type RazorpayWebhookStatus = 'RECEIVED' | 'PROCESSED' | 'IGNORED' | 'FAILED';

@Entity('razorpay_order')
@Unique('razorpay_order_razorpayOrderId_unique', ['razorpayOrderId'])
@Index('razorpay_order_orderId_status_idx', ['orderId', 'status'])
@Check('razorpay_order_status_check', `"status" IN ('CREATED', 'PAID', 'SUPERSEDED')`)
export class RazorpayOrder extends VendureEntity {
  constructor(input?: DeepPartial<RazorpayOrder>) { super(input); }
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'razorpay_order_orderId_fkey' }) order: Order;
  @Column({ length: 64 }) razorpayOrderId: string;
  /** Minor units (paise), exactly what was sent to the gateway. */
  @Column({ type: 'integer' }) amountMinor: number;
  @Column({ length: 3 }) currency: string;
  @Column({ length: 16, default: 'CREATED' }) status: RazorpayOrderStatus;
  @Column({ length: 24 }) mode: string;
  @Column({ length: 40 }) receipt: string;
  @Column({ type: 'timestamp' }) expiresAt: Date;
}

@Entity('razorpay_payment')
@Unique('razorpay_payment_razorpayPaymentId_unique', ['razorpayPaymentId'])
@Index('razorpay_payment_orderId_idx', ['orderId'])
@Check('razorpay_payment_status_check', `"status" IN ('CAPTURED', 'SETTLED', 'FAILED', 'REFUND_PENDING', 'REFUNDED')`)
export class RazorpayPayment extends VendureEntity {
  constructor(input?: DeepPartial<RazorpayPayment>) { super(input); }
  /** The idempotency key of settlement: one row per gateway payment, ever. */
  @Column({ length: 64 }) razorpayPaymentId: string;
  @Column() razorpayOrderRowId: number;
  @ManyToOne(() => RazorpayOrder, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'razorpayOrderRowId', foreignKeyConstraintName: 'razorpay_payment_razorpayOrderRowId_fkey' }) razorpayOrder: RazorpayOrder;
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'razorpay_payment_orderId_fkey' }) order: Order;
  @Column({ type: 'integer' }) amountMinor: number;
  @Column({ length: 3 }) currency: string;
  @Column({ length: 16, default: 'CAPTURED' }) status: RazorpayPaymentStatus;
  @Column({ type: 'varchar', length: 32, nullable: true }) method: string | null;
  @Column({ type: 'integer', nullable: true }) vendurePaymentId: number | null;
  @ManyToOne(() => Payment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'vendurePaymentId', foreignKeyConstraintName: 'razorpay_payment_vendurePaymentId_fkey' }) vendurePayment: Payment | null;
  @Column({ type: 'varchar', length: 40, nullable: true }) failureCode: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) refundId: string | null;
  @Column({ type: 'integer', default: 0 }) refundAttempts: number;
  @Column({ type: 'varchar', length: 200, nullable: true }) lastError: string | null;
}

/** Inbox of webhook deliveries: only ids and a body hash are kept, never the payer's details. */
@Entity('razorpay_webhook_event')
@Unique('razorpay_webhook_event_eventId_unique', ['eventId'])
@Check('razorpay_webhook_event_status_check', `"status" IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')`)
export class RazorpayWebhookEvent extends VendureEntity {
  constructor(input?: DeepPartial<RazorpayWebhookEvent>) { super(input); }
  @Column({ length: 80 }) eventId: string;
  @Column({ length: 60 }) eventType: string;
  @Column({ length: 10, default: 'RECEIVED' }) status: RazorpayWebhookStatus;
  @Column({ type: 'varchar', length: 64, nullable: true }) razorpayPaymentId: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) razorpayOrderId: string | null;
  @Column({ type: 'integer', default: 1 }) attempts: number;
  @Column({ type: 'varchar', length: 200, nullable: true }) lastError: string | null;
  @Column({ length: 64 }) bodySha256: string;
  @Column({ type: 'timestamp', nullable: true }) processedAt: Date | null;
}

/** Advisory reservation taken when a payment session starts. Vendure's own allocation is untouched. */
@Entity('payment_stock_hold')
@Unique('payment_stock_hold_order_variant_unique', ['orderId', 'productVariantId'])
@Index('payment_stock_hold_variant_expires_idx', ['productVariantId', 'expiresAt'])
@Check('payment_stock_hold_quantity_check', `"quantity" > 0`)
export class PaymentStockHold extends VendureEntity {
  constructor(input?: DeepPartial<PaymentStockHold>) { super(input); }
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'payment_stock_hold_orderId_fkey' }) order: Order;
  @Column() productVariantId: number;
  @ManyToOne(() => ProductVariant, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productVariantId', foreignKeyConstraintName: 'payment_stock_hold_productVariantId_fkey' }) productVariant: ProductVariant;
  @Column({ type: 'integer' }) quantity: number;
  @Column({ type: 'timestamp' }) expiresAt: Date;
}
