import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AhAudit } from './entities';

export type AuditActor = { userId?: number | null; memberId?: number | null };
export type AuditTarget = { type: string; id: number | null };

/** The signed-in staff user behind an Admin API call. Throws only if called outside an authenticated admin resolver. */
export function staffActor(ctx: RequestContext): AuditActor {
  const userId = Number(ctx.activeUserId);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('A staff user is required for this action.');
  return { userId };
}
export const memberActor = (memberId: number): AuditActor => ({ memberId });
export const systemActor: AuditActor = {};

/** Staff, moderation and system actions leave a row here. Written in the caller's transaction, so a rolled-back action leaves nothing. */
@Injectable()
export class AuditService {
  constructor(private readonly connection: TransactionalConnection) {}

  async record(ctx: RequestContext, actor: AuditActor, action: string, target: AuditTarget | null = null, detail: Record<string, unknown> = {}): Promise<void> {
    await this.connection.getRepository(ctx, AhAudit).insert({
      actorUserId: actor.userId ?? null, actorMemberId: actor.memberId ?? null, action: action.slice(0, 40),
      targetType: target?.type.slice(0, 12) ?? null, targetId: target?.id ?? null, detail: detail as never,
    });
  }
}
