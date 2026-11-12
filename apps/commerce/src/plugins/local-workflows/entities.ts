import { Channel, Customer, DeepPartial, Order, User, VendureEntity } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';

@Entity('local_payment_attempt')
@Unique('local_attempt_order_key_unique', ['orderId', 'idempotencyKey'])
export class LocalPaymentAttempt extends VendureEntity {
  constructor(input?: DeepPartial<LocalPaymentAttempt>) { super(input); }
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'local_payment_attempt_orderId_fkey' }) order: Order;
  @Column({ length: 100 }) idempotencyKey: string;
  @Column({ length: 16 }) outcome: string;
  @Column() success: boolean;
  @Column({ type: 'varchar', nullable: true }) errorCode: string | null;
  @Column({ type: 'text' }) message: string;
}

@Entity('local_return_request')
@Unique('local_return_order_unique', ['orderId'])
export class LocalReturnRequest extends VendureEntity {
  constructor(input?: DeepPartial<LocalReturnRequest>) { super(input); }
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'local_return_request_orderId_fkey' }) order: Order;
  @Column() channelId: number;
  @ManyToOne(() => Channel, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'channelId', foreignKeyConstraintName: 'local_return_request_channelId_fkey' }) channel: Channel;
  @Column() orderCode: string;
  @Column() customerId: number;
  @ManyToOne(() => Customer, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customerId', foreignKeyConstraintName: 'local_return_request_customerId_fkey' }) customer: Customer;
  @Column({ type: 'text' }) reason: string;
  @Column({ default: 'REQUESTED' }) status: string;
  @Column({ type: 'text', nullable: true }) staffNote: string | null;
}

/** Who performed an audited action. A guest has a Customer but no User; the gateway and the system have neither. */
export type AuditActorKind = 'USER' | 'GUEST' | 'SYSTEM' | 'WEBHOOK';

@Entity('local_workflow_audit')
@Index('local_workflow_audit_orderId_idx', ['orderId'])
@Check('local_workflow_audit_actorKind_check', `"actorKind" IN ('USER', 'GUEST', 'SYSTEM', 'WEBHOOK')`)
@Check('local_workflow_audit_actor_check', `"actorKind" <> 'USER' OR "actorUserId" IS NOT NULL`)
export class LocalWorkflowAudit extends VendureEntity {
  constructor(input?: DeepPartial<LocalWorkflowAudit>) { super(input); }
  @Column({ type: 'integer', nullable: true }) actorUserId: number | null;
  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actorUserId', foreignKeyConstraintName: 'local_workflow_audit_actorUserId_fkey' }) actorUser: User | null;
  @Column({ length: 12, default: 'USER' }) actorKind: AuditActorKind;
  @Column({ type: 'integer', nullable: true }) actorCustomerId: number | null;
  @ManyToOne(() => Customer, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actorCustomerId', foreignKeyConstraintName: 'local_workflow_audit_actorCustomerId_fkey' }) actorCustomer: Customer | null;
  @Column() channelId: number;
  @ManyToOne(() => Channel, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'channelId', foreignKeyConstraintName: 'local_workflow_audit_channelId_fkey' }) channel: Channel;
  @Column({ type: 'integer', nullable: true }) orderId: number | null;
  @ManyToOne(() => Order, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'local_workflow_audit_orderId_fkey' }) order: Order | null;
  @Column() action: string;
  @Column({ type: 'jsonb' }) detail: Record<string, unknown>;
}
