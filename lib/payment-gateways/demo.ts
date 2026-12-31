import { createHmac, randomBytes } from 'crypto'
import { signaturesMatch } from './signature'
import type {
  PaymentGateway,
  CreateOrderParams,
  VerifyPaymentParams,
  VerifyPaymentResult,
  GatewayOrder,
  GatewayCredentials,
  CheckoutConfig,
  RefundParams,
  RefundResult,
} from './types'

function getDemoSecret(): string {
  return (
    process.env.DEMO_PAYMENT_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    'dental-erp-demo-gateway-secret'
  )
}

export function signDemoOrder(orderId: string, amountInPaise: number): string {
  return createHmac('sha256', getDemoSecret()).update(`${orderId}|${amountInPaise}`).digest('hex')
}

/**
 * Built-in simulated payment gateway used when a clinic has not yet configured
 * live Razorpay, PhonePe, or Paytm credentials. Orders and verifications still
 * use server-signed HMAC tokens and settle through the real database pipeline.
 */
export class DemoPaymentGateway implements PaymentGateway {
  async createOrder(params: CreateOrderParams): Promise<GatewayOrder> {
    const amountInPaise = Math.round(params.amount * 100)
    const orderId = `demo_order_${randomBytes(6).toString('hex')}`

    return {
      orderId,
      amount: amountInPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt,
      provider: 'demo',
      status: 'created',
      metadata: {
        invoiceId: params.invoiceId,
        isDemo: true,
      },
    }
  }

  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const amountInPaise = Number(params.demoAmount ?? 0)
    if (
      !params.orderId ||
      !params.paymentId ||
      !Number.isFinite(amountInPaise) ||
      amountInPaise <= 0
    ) {
      return { verified: false, transactionId: '', status: 'FAILED' }
    }

    const expectedSignature = signDemoOrder(params.orderId, Math.round(amountInPaise))
    if (!signaturesMatch(expectedSignature, params.signature)) {
      return { verified: false, transactionId: '', status: 'FAILED' }
    }

    return {
      verified: true,
      transactionId: String(params.paymentId),
      status: 'COMPLETED',
      amount: Math.round(amountInPaise) / 100,
      method: typeof params.demoMethod === 'string' ? params.demoMethod : 'demo',
    }
  }

  verifyWebhook(body: string, signature: string, secret: string): boolean {
    const expected = createHmac('sha256', secret || getDemoSecret())
      .update(body)
      .digest('hex')
    return signaturesMatch(expected, signature)
  }

  getCheckoutConfig(order: GatewayOrder, _credentials: GatewayCredentials): CheckoutConfig {
    return {
      provider: 'demo',
      orderId: order.orderId,
      amount: order.amount,
      amountInRupees: order.amount / 100,
      currency: order.currency,
      demoSignature: signDemoOrder(order.orderId, order.amount),
      isDemo: true,
    }
  }

  async initiateRefund(params: RefundParams): Promise<RefundResult> {
    return {
      success: true,
      refundId: `demo_rfnd_${randomBytes(6).toString('hex')}`,
      status: 'processed',
      amount: params.amount,
    }
  }
}
