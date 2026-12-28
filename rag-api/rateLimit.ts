export interface QuotaCheckResult {
  ok: true;
  release: () => void;
}

export interface QuotaDeniedResult {
  ok: false;
  code: 'RATE_LIMIT_EXCEEDED' | 'CONCURRENCY_LIMIT_EXCEEDED';
  retryAfterSeconds: number;
  message: string;
}

/**
 * In-memory per-identity sliding-window rate limiter and concurrency guard.
 * Keeps zero query text or PII — keyed strictly by opaque service token ID.
 */
export class IdentityQuotaGuard {
  private readonly timestampsByIdentity = new Map<string, number[]>();
  private readonly inflightByIdentity = new Map<string, number>();
  private readonly windowMs: number;

  constructor(windowMs = 60_000) {
    this.windowMs = windowMs;
  }

  acquire(
    identityId: string,
    rateLimitPerMinute: number,
    maxConcurrent: number,
    nowMs = Date.now()
  ): QuotaCheckResult | QuotaDeniedResult {
    const currentInflight = this.inflightByIdentity.get(identityId) ?? 0;
    if (currentInflight >= maxConcurrent) {
      return {
        ok: false,
        code: 'CONCURRENCY_LIMIT_EXCEEDED',
        retryAfterSeconds: 2,
        message: 'Límite de concurrencia excedido para esta identidad de servicio.',
      };
    }

    const cutoff = nowMs - this.windowMs;
    const recent = (this.timestampsByIdentity.get(identityId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= rateLimitPerMinute) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.timestampsByIdentity.set(identityId, recent);
      return {
        ok: false,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
        message: 'Cuota de peticiones por minuto excedida para esta identidad de servicio.',
      };
    }

    recent.push(nowMs);
    this.timestampsByIdentity.set(identityId, recent);
    this.inflightByIdentity.set(identityId, currentInflight + 1);

    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        const active = this.inflightByIdentity.get(identityId) ?? 1;
        if (active <= 1) {
          this.inflightByIdentity.delete(identityId);
        } else {
          this.inflightByIdentity.set(identityId, active - 1);
        }
      },
    };
  }
}
