import { CanActivate, ExecutionContext, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../config';

/** Allowed clock difference between n8n and the API, in seconds. */
export const MAX_SKEW_SECONDS = 300;

/** The signature n8n must send: hex HMAC-SHA256 of "<timestamp>.<raw body>" with AGENT_WEBHOOK_SECRET. */
export function agentSignature(secret: string, timestamp: string, rawBody: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

/**
 * Accepts only calls signed by n8n. Headers:
 *   x-agent-timestamp: Unix time in seconds
 *   x-agent-signature: agentSignature(secret, timestamp, rawBody)
 */
@Injectable()
export class AgentSignatureGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  canActivate(ctx: ExecutionContext): boolean {
    const secret = this.cfg.agent.secret;
    if (!secret) throw new ServiceUnavailableException('قناة الوكيل غير مفعّلة: AGENT_WEBHOOK_SECRET غير مضبوط');
    const req = ctx.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
    const ts = String(req.header('x-agent-timestamp') ?? '');
    const sig = String(req.header('x-agent-signature') ?? '').replace(/^sha256=/, '');
    if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > MAX_SKEW_SECONDS) {
      throw new UnauthorizedException('توقيت الطلب غير صالح');
    }
    const expected = Buffer.from(agentSignature(secret, ts, req.rawBody?.toString('utf8') ?? ''), 'hex');
    const given = Buffer.from(sig, 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new UnauthorizedException('توقيع غير صالح');
    return true;
  }
}
