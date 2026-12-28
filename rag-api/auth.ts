import crypto from 'node:crypto';
import fs from 'node:fs';
import type { RagAllowedPurpose, ServiceTokenRecord, ServiceTokenScope } from './types';
import type { T42PresetId } from '../src/types/books';

export interface AuthenticatedPrincipal {
  id: string;
  label: string;
  scopes: ServiceTokenScope[];
  allowedProfiles: Set<T42PresetId>;
  allowedPurposes: Set<RagAllowedPurpose>;
  rateLimitPerMinute: number;
  maxConcurrent: number;
}

export type AuthCheckResult =
  | { ok: true; principal: AuthenticatedPrincipal }
  | { ok: false; httpStatus: 401 | 403; code: string; message: string };

interface PreparedTokenEntry {
  record: ServiceTokenRecord;
  digest: Buffer;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function normalizeIp(rawIp: string | undefined): string {
  if (!rawIp) return '';
  if (rawIp.startsWith('::ffff:')) return rawIp.slice(7);
  return rawIp;
}

export class ServiceTokenAuthenticator {
  private readonly entries: PreparedTokenEntry[];
  private readonly allowedIps: Set<string> | null;

  constructor(tokens: ServiceTokenRecord[], allowedIps?: string[] | null) {
    this.entries = [];
    for (const rec of tokens) {
      let digest: Buffer | null = null;
      if (rec.tokenSha256 && /^[a-f0-9]{64}$/i.test(rec.tokenSha256)) {
        digest = Buffer.from(rec.tokenSha256, 'hex');
      } else if (rec.token && rec.token.length >= 16) {
        digest = sha256Buffer(rec.token);
      }
      if (!digest) continue;
      this.entries.push({ record: rec, digest });
    }

    const cleanedIps = (allowedIps ?? []).map((ip) => normalizeIp(ip.trim())).filter(Boolean);
    this.allowedIps = cleanedIps.length > 0 ? new Set(cleanedIps) : null;
  }

  static fromEnvironment(env: NodeJS.ProcessEnv = process.env): ServiceTokenAuthenticator {
    let rawJson = '';
    if (env.ALAWISE_RAG_TOKENS_FILE) {
      rawJson = fs.readFileSync(env.ALAWISE_RAG_TOKENS_FILE, 'utf8');
    } else if (env.ALAWISE_RAG_TOKENS_JSON) {
      rawJson = env.ALAWISE_RAG_TOKENS_JSON;
    }

    let tokens: ServiceTokenRecord[] = [];
    if (rawJson.trim()) {
      const parsed = JSON.parse(rawJson) as ServiceTokenRecord[] | { tokens: ServiceTokenRecord[] };
      tokens = Array.isArray(parsed) ? parsed : parsed.tokens ?? [];
    }

    const allowedIps = env.ALAWISE_RAG_ALLOWED_IPS
      ? env.ALAWISE_RAG_ALLOWED_IPS.split(',').map((s) => s.trim()).filter(Boolean)
      : null;

    return new ServiceTokenAuthenticator(tokens, allowedIps);
  }

  authenticate(
    authorizationHeader: string | undefined,
    remoteAddress: string | undefined,
    requiredScope: ServiceTokenScope = 'rag:read'
  ): AuthCheckResult {
    if (this.allowedIps) {
      const normalized = normalizeIp(remoteAddress);
      if (!normalized || !this.allowedIps.has(normalized)) {
        return {
          ok: false,
          httpStatus: 403,
          code: 'NETWORK_ORIGIN_DENIED',
          message: 'Origen de red no autorizado para esta interfaz privada.',
        };
      }
    }

    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      return {
        ok: false,
        httpStatus: 401,
        code: 'UNAUTHORIZED',
        message: 'Credencial de servicio ausente o formato Bearer inválido.',
      };
    }

    const presentedToken = authorizationHeader.slice('Bearer '.length).trim();
    if (!presentedToken || presentedToken.length > 512) {
      return {
        ok: false,
        httpStatus: 401,
        code: 'UNAUTHORIZED',
        message: 'Credencial de servicio inválida.',
      };
    }

    const presentedDigest = sha256Buffer(presentedToken);
    let matched: ServiceTokenRecord | null = null;

    for (const entry of this.entries) {
      if (
        entry.digest.length === presentedDigest.length &&
        crypto.timingSafeEqual(entry.digest, presentedDigest)
      ) {
        matched = entry.record;
      }
    }

    if (!matched) {
      return {
        ok: false,
        httpStatus: 401,
        code: 'UNAUTHORIZED',
        message: 'Credencial de servicio no reconocida.',
      };
    }

    if (matched.revoked) {
      return {
        ok: false,
        httpStatus: 401,
        code: 'TOKEN_REVOKED',
        message: 'Credencial de servicio revocada.',
      };
    }

    if (matched.expiresAt) {
      const expMs = Date.parse(matched.expiresAt);
      if (Number.isFinite(expMs) && Date.now() >= expMs) {
        return {
          ok: false,
          httpStatus: 401,
          code: 'TOKEN_EXPIRED',
          message: 'Credencial de servicio expirada.',
        };
      }
    }

    if (!Array.isArray(matched.scopes) || !matched.scopes.includes(requiredScope)) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'INSUFFICIENT_SCOPE',
        message: `La credencial no dispone del permiso requerido (${requiredScope}).`,
      };
    }

    return {
      ok: true,
      principal: {
        id: matched.id,
        label: matched.label,
        scopes: matched.scopes,
        allowedProfiles: new Set(matched.allowedProfiles ?? []),
        allowedPurposes: new Set(matched.allowedPurposes ?? []),
        rateLimitPerMinute: Math.max(1, matched.rateLimitPerMinute ?? 60),
        maxConcurrent: Math.max(1, matched.maxConcurrent ?? 4),
      },
    };
  }
}
