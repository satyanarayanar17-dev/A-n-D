import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  Customer, CustomerHistoryEntry, EventBus, HistoryEntryEvent, IdentifierChangeEvent,
  PasswordResetVerifiedEvent, SessionService, TransactionalConnection,
} from '@vendure/core';

/** Revoke old sessions inside the credential-changing transaction, never after commit. */
@Injectable()
export class LocalSessionRevocationService implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly sessions: SessionService,
    private readonly connection: TransactionalConnection,
  ) {}

  onModuleInit() {
    this.events.registerBlockingEventHandler({
      event: PasswordResetVerifiedEvent,
      id: 'local-revoke-sessions-after-password-reset',
      // ShopAuthResolver creates the replacement authenticated session only after
      // this event finishes. An after-commit subscriber would revoke that one too.
      handler: event => this.sessions.deleteSessionsByUser(event.ctx, event.user),
    });
    this.events.registerBlockingEventHandler({
      event: IdentifierChangeEvent,
      id: 'local-revoke-sessions-after-identifier-change',
      handler: event => this.sessions.deleteSessionsByUser(event.ctx, event.user),
    });
    this.events.registerBlockingEventHandler({
      event: HistoryEntryEvent,
      id: 'local-revoke-sessions-after-customer-password-update',
      handler: async event => {
        // Vendure has no dedicated event for a signed-in customer's password
        // change. Its resolver awaits this native history event after updating
        // the password, in the same transaction, and before returning success.
        if (event.type !== 'created' || event.historyType !== 'customer' || event.entity.type !== 'CUSTOMER_PASSWORD_UPDATED') return;
        const customerId = (event.entity as CustomerHistoryEntry).customer?.id;
        if (!customerId) throw new Error('Unable to revoke sessions for the password change.');
        const customer = await this.connection.getRepository(event.ctx, Customer).findOne({
          where: { id: customerId }, relations: { user: true },
        });
        if (!customer?.user) throw new Error('Unable to revoke sessions for the password change.');
        await this.sessions.deleteSessionsByUser(event.ctx, customer.user);
      },
    });
  }
}
