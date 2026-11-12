import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AccountVerifiedEvent, EventBus, Logger, OrderPlacedEvent } from '@vendure/core';
import { MembershipService } from './membership.service';

const loggerCtx = 'AfterHoursMembership';

/**
 * Membership follows the first paid order. Both triggers are Vendure's post-commit events (`ofType` emits only after the
 * publishing transaction committed) and never blocking handlers: a bug here must not be able to roll back a payment.
 * A missed event is repaired by the lazy ensure on the member's next visit and by the hourly sweep.
 */
@Injectable()
export class MembershipSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly subscriptions: Array<{ unsubscribe(): void }> = [];
  constructor(private readonly events: EventBus, private readonly membership: MembershipService) {}

  onModuleInit() {
    this.subscriptions.push(this.events.ofType(OrderPlacedEvent).subscribe(event => {
      void this.membership.onOrderPlaced(event.ctx, event.order.id).catch(error => Logger.error(`After Hours membership for an order was not recorded: ${this.reason(error)}`, loggerCtx));
    }));
    this.subscriptions.push(this.events.ofType(AccountVerifiedEvent).subscribe(event => {
      void this.membership.onAccountVerified(event.ctx, event.customer.id).catch(error => Logger.error(`After Hours membership for a verified account was not recorded: ${this.reason(error)}`, loggerCtx));
    }));
  }
  onModuleDestroy() { for (const subscription of this.subscriptions) subscription.unsubscribe(); }

  private reason(error: unknown) { return error instanceof Error ? error.message : 'unknown error'; }
}
