import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { LocalWorkflowAudit } from './entities';

/**
 * Who did it. Staff and signed-in customers are USER (a real User row). A guest is a Customer without a User.
 * Webhook and scheduled work have no person at all. The database CHECK rejects a USER row with no user.
 */
export type AuditActor =
  | { kind: 'USER'; userId: number }
  | { kind: 'GUEST'; customerId: number }
  | { kind: 'SYSTEM' }
  | { kind: 'WEBHOOK' };

export function userActor(ctx: RequestContext): AuditActor {
  const userId = Number(ctx.activeUserId);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('An authenticated user is required for this action.');
  return { kind: 'USER', userId };
}

export function auditRow(ctx: RequestContext, actor: AuditActor, action: string, orderId: ID | null, detail: Record<string, unknown>) {
  return {
    actorKind: actor.kind,
    actorUserId: actor.kind === 'USER' ? actor.userId : null,
    actorCustomerId: actor.kind === 'GUEST' ? actor.customerId : null,
    channelId: Number(ctx.channelId),
    orderId: orderId === null ? null : Number(orderId),
    action,
    detail,
  };
}

export function recordAudit(connection: TransactionalConnection, ctx: RequestContext, actor: AuditActor, action: string, orderId: ID | null, detail: Record<string, unknown>) {
  return connection.getRepository(ctx, LocalWorkflowAudit).save(auditRow(ctx, actor, action, orderId, detail));
}
