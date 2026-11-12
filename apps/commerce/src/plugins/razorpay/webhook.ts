import { Controller, Post, Req, Res } from '@nestjs/common';
import express, { NextFunction, Request, Response } from 'express';
import { LocalRequestBudget } from '../local-workflows/request-limits';
import { RazorpayService } from './razorpay.service';

export const WEBHOOK_ROUTE = '/payments/razorpay/webhook';
const WEBHOOK_LIMIT_PER_MINUTE = 300;
const budget = new LocalRequestBudget();
// Every content type, and the BODY KEPT AS BYTES: the signature covers exactly what arrived, never a re-serialisation.
const rawBody = express.raw({ type: () => true, limit: '64kb', inflate: false });

/**
 * Mounted before Nest's own parsers on this one route only. It rate-limits per socket address (the webhook route sits
 * outside localApiRequestLimits, which covers the GraphQL endpoints) and reads the body as a Buffer for the signature check.
 */
export function razorpayWebhookMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!budget.consume(req.socket.remoteAddress ?? 'local-unknown', WEBHOOK_LIMIT_PER_MINUTE, 60_000)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ ok: false, code: 'RATE_LIMITED' });
  }
  if (req.method !== 'POST') return next();
  return rawBody(req, res, error => {
    if (error) return res.status((error as { status?: number }).status === 413 ? 413 : 400).json({ ok: false, code: 'INVALID_BODY' });
    return next();
  });
}

@Controller('payments/razorpay')
export class RazorpayWebhookController {
  constructor(private readonly razorpay: RazorpayService) {}

  /**
   * Razorpay delivers here. 200 for handled, ignored, duplicate or permanently invalid events (so the gateway stops
   * retrying), 400 for a bad signature (nothing is changed), 500 only for transient errors (so the gateway retries).
   */
  @Post('webhook')
  async webhook(@Req() req: Request, @Res() res: Response) {
    const outcome = await this.razorpay.handleWebhook(req.body, req.headers);
    res.status(outcome.status).json(outcome.body);
  }
}
