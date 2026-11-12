/**
 * Pure helpers for `npm run db:check-drift`. TypeORM's schema builder can say what SQL it WOULD run to make the
 * database match the entities. For the tables this application owns, any such SQL is drift between a migration
 * and its entity. Vendure's own tables are not judged here (their schema is Vendure's concern).
 */
export const APPLICATION_TABLE = /^(local_[a-z_]+|razorpay_[a-z_]+|payment_stock_hold|mail_outbox|marketing_subscription|ah_[a-z_]+)$/;

/** Every double-quoted identifier in a statement, e.g. `"public"."mail_outbox"` yields ["public", "mail_outbox"]. */
export function quotedIdentifiers(query: string): string[] {
  return [...query.matchAll(/"((?:[^"]|"")+)"/g)].map(match => match[1].replaceAll('""', '"'));
}

/**
 * Statements that touch an application table, directly or through an index that belongs to one
 * (`DROP INDEX "IDX_..."` never names its table, so the caller supplies the index-to-table map).
 */
export function applicationDrift(queries: string[], indexTables: ReadonlyMap<string, string> = new Map()): string[] {
  return queries.filter(query => quotedIdentifiers(query).some(identifier => APPLICATION_TABLE.test(identifier) || APPLICATION_TABLE.test(indexTables.get(identifier) ?? '')));
}
