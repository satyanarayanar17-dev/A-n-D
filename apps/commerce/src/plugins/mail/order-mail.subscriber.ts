import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventBus, Logger, OrderPlacedEvent, OrderService } from '@vendure/core';
import { dedupeKeys } from './mail-keys';
import { MailService } from './mail.service';

/**
 * Order confirmation, triggered by Vendure's post-commit OrderPlacedEvent (never a blocking handler: a bug
 * there could roll back a payment). The dedupe key is the order code, so a replayed payment or a repeated
 * event cannot send a second confirmation.
 */
@Injectable()
export class OrderMailSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly subscriptions: Array<{ unsubscribe(): void }> = [];
  constructor(private readonly events: EventBus, private readonly orders: OrderService, private readonly mail: MailService) {}

  onModuleInit() {
    this.subscriptions.push(this.events.ofType(OrderPlacedEvent).subscribe(event => {
      void this.confirm(event).catch(error => Logger.error(`Order confirmation mail was not queued: ${error instanceof Error ? error.message : 'unknown error'}`, 'OrderMail'));
    }));
  }
  onModuleDestroy() { for (const subscription of this.subscriptions) subscription.unsubscribe(); }

  private async confirm(event: OrderPlacedEvent) {
    // event.ctx is Vendure's post-commit copy (no transaction manager attached), so reads and writes here are independent.
    const order = await this.orders.findOne(event.ctx, event.order.id);
    const to = order?.customer?.emailAddress?.trim();
    // Only a genuinely placed order is confirmed. (An event published inside a rolled-back attempt must never send mail.)
    if (!order || !to || order.active || !order.orderPlacedAt) return;
    await this.mail.enqueue(event.ctx, {
      kind: 'order-confirmation', to, dedupeKey: dedupeKeys.orderConfirmation(order.code),
      data: {
        orderCode: order.code, currencyCode: order.currencyCode,
        customerName: (order.shippingAddress?.fullName || order.customer?.firstName || '').slice(0, 120),
        lines: order.lines.map(line => ({ name: line.productVariant.name.slice(0, 200), quantity: line.quantity, linePriceWithTax: line.proratedLinePriceWithTax })),
        subTotalWithTax: order.subTotalWithTax, shippingWithTax: order.shippingWithTax, totalWithTax: order.totalWithTax,
      },
    });
  }
}
