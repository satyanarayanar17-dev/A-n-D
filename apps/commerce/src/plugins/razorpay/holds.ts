import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { PaymentStockHold } from './entities';

// Advisory stock holds. They are checked under the StockLevel row locks when a payment session starts, when
// settlement runs and in the local simulator. Vendure's own allocation is untouched and native addItemToOrder
// cannot see holds (a documented limit). All time comparisons use JS Dates passed as parameters, never the
// database clock, so a timezone difference between the Node process and the session cannot skew them.

/** Total quantity other orders hold, per variant, ignoring expired holds. */
export async function otherOrdersHolds(
  connection: TransactionalConnection, ctx: RequestContext, orderId: ID, variantIds: number[], now: Date = new Date(),
): Promise<Map<number, number>> {
  const held = new Map<number, number>();
  if (!variantIds.length) return held;
  const rows = await connection.getRepository(ctx, PaymentStockHold).createQueryBuilder('hold')
    .select('hold.productVariantId', 'variantId').addSelect('SUM(hold.quantity)', 'quantity')
    .where('hold.productVariantId IN (:...variantIds)', { variantIds })
    .andWhere('hold.orderId != :orderId', { orderId })
    .andWhere('hold.expiresAt > :now', { now })
    .groupBy('hold.productVariantId').getRawMany<{ variantId: number; quantity: string }>();
  for (const row of rows) held.set(Number(row.variantId), Number(row.quantity));
  return held;
}

export async function upsertHolds(
  connection: TransactionalConnection, ctx: RequestContext, orderId: ID,
  lines: Array<{ productVariantId: ID; quantity: number }>, expiresAt: Date,
): Promise<void> {
  const repository = connection.getRepository(ctx, PaymentStockHold);
  // Rebuild the set: lines removed from the cart must stop holding stock.
  await repository.createQueryBuilder().delete().where('"orderId" = :orderId', { orderId }).execute();
  if (!lines.length) return;
  const now = new Date();
  await repository.createQueryBuilder().insert().into(PaymentStockHold)
    .values(lines.map(line => ({ orderId: Number(orderId), productVariantId: Number(line.productVariantId), quantity: line.quantity, expiresAt, createdAt: now, updatedAt: now })))
    .execute();
}

export async function releaseHolds(connection: TransactionalConnection, ctx: RequestContext, orderId: ID): Promise<void> {
  await connection.getRepository(ctx, PaymentStockHold).createQueryBuilder().delete().where('"orderId" = :orderId', { orderId }).execute();
}

export async function purgeExpiredHolds(connection: TransactionalConnection, ctx: RequestContext, now: Date = new Date()): Promise<number> {
  const result = await connection.getRepository(ctx, PaymentStockHold).createQueryBuilder().delete().where('"expiresAt" <= :now', { now }).execute();
  return result.affected ?? 0;
}
