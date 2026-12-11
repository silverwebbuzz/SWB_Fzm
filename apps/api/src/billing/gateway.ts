import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config/config';

/**
 * Card payment gateway adapter. Production gateways (Network International, Checkout.com, Telr ...) plug in
 * behind this interface once the merchant agreement exists (PROJECT_PLAN §6); until then the "test" gateway
 * simulates a hosted payment page so the whole flow can be built and tested.
 */
export interface PaymentGateway {
  readonly name: string;
  /** Where to send the customer's browser to pay. `origin` is the portal origin the customer is using. */
  checkoutUrl(paymentId: string, origin: string): string;
}

export function sign(value: string): string {
  return createHmac('sha256', config.PAYMENT_SIGNING_SECRET).update(value).digest('base64url');
}

export function verifySignature(value: string, sig: string | undefined): boolean {
  if (!sig) return false;
  const a = Buffer.from(sign(value));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Simulated hosted payment page served by the API (/api/public/payments/test/:id). Development and UAT only. */
export class TestGateway implements PaymentGateway {
  readonly name = 'test';
  checkoutUrl(paymentId: string, origin: string) {
    return `${origin}/api/public/payments/test/${paymentId}`;
  }
}

export function gatewayFor(): PaymentGateway | null {
  return config.PAYMENT_GATEWAY === 'test' ? new TestGateway() : null;
}
