import { RawInboundPayload, NormalizedLead, PriorityTier } from "./types";
import { randomUUID } from "crypto";

export class InboundLeadTransformer {
  /** Normalizes US phone numbers to E.164. Returns "" when the number is not a valid US number. */
  public static normalizePhone(rawPhone?: string): string {
    if (!rawPhone || !/^(?:[\d\s().-]+|\+[\d\s().-]+)$/.test(rawPhone)) return "";
    const digits = rawPhone.replace(/\D/g, "");
    const nationalNumber = digits.length === 10
      ? digits
      : digits.length === 11 && digits.startsWith("1")
        ? digits.slice(1)
        : "";
    // NANP area codes and central-office codes cannot begin with 0 or 1.
    if (!/^[2-9](?!11)\d{2}[2-9](?!11)\d{6}$/.test(nationalNumber)) return "";
    return `+1${nationalNumber}`;
  }

  /** Trims, lowercases and validates an email. Returns "" when invalid. */
  public static normalizeEmail(rawEmail?: string): string {
    if (!rawEmail) return "";
    const cleaned = rawEmail.trim().toLowerCase();
    const match = cleaned.match(/^([^\s@]+)@([^\s@]+)$/);
    if (!match) return "";
    const [, local, domain] = match;
    const validDomainLabel = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}-]{0,61}[\p{L}\p{N}\p{M}])?$/u;
    const labels = domain.split(".");
    if (
      local.length > 64 ||
      local.startsWith(".") ||
      local.endsWith(".") ||
      local.includes("..") ||
      labels.length < 2 ||
      !labels.every((label) => validDomainLabel.test(label))
    ) {
      return "";
    }
    return cleaned;
  }

  /** Rule-based score (0-100) from asset size and time horizon. */
  public static scoreLead(assets: number, horizon: number): { score: number; tier: PriorityTier } {
    const safeAssets = Number.isFinite(assets) && assets >= 0 ? assets : 0;
    const safeHorizon = Number.isFinite(horizon) && horizon >= 0 ? horizon : 0;
    let score = 0;
    if (safeAssets >= 500000) score += 50;
    else if (safeAssets >= 250000) score += 35;
    else if (safeAssets >= 100000) score += 20;
    else score += 5;

    if (safeHorizon > 0 && safeHorizon <= 3) score += 40;
    else if (safeHorizon > 3 && safeHorizon <= 7) score += 25;
    else if (safeHorizon > 7 && safeHorizon <= 15) score += 15;
    else score += 5;

    let tier: PriorityTier = "TIER_3_NURTURE";
    if (safeAssets < 25000) tier = "DISQUALIFIED";
    else if (score >= 75) tier = "TIER_1_EXPEDITE";
    else if (score >= 45) tier = "TIER_2_STANDARD";
    return { score, tier };
  }

  /**
   * Parses an asset amount. Accepts numbers or strings such as "$250,000", "250k", "1.5m".
   * A trailing k/m multiplies by 1,000 / 1,000,000. Unparseable or negative input returns 0.
   */
  public static parseAssets(raw?: number | string): number {
    if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : 0;
    if (!raw) return 0;
    const match = raw.trim().toLowerCase().match(/^\$?\s*((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]*)?|\.[0-9]+)\s*([km])?$/);
    if (!match) return 0;
    const base = parseFloat(match[1].replace(/,/g, ""));
    if (!Number.isFinite(base)) return 0;
    const mult = match[2] === "k" ? 1_000 : match[2] === "m" ? 1_000_000 : 1;
    const amount = base * mult;
    return Number.isFinite(amount) ? amount : 0;
  }

  public static processRecord(payload: RawInboundPayload): NormalizedLead {
    const assets = this.parseAssets(payload.estimated_liquid_assets);
    const rawHorizon = payload.time_horizon_years;
    const parsedHorizon = typeof rawHorizon === "string"
      ? (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(rawHorizon.trim())
        ? Number(rawHorizon)
        : NaN)
      : rawHorizon;
    const horizon =
      typeof parsedHorizon === "number" && Number.isFinite(parsedHorizon) && parsedHorizon >= 0
        ? parsedHorizon
        : 0;

    const { score, tier } = this.scoreLead(assets, horizon);
    const fullName = `${(payload.first_name || "").trim()} ${(payload.last_name || "").trim()}`.trim();
    return {
      id: randomUUID(),
      fullName: fullName || "Anonymous Lead",
      email: this.normalizeEmail(payload.contact_email),
      phoneE164: this.normalizePhone(payload.contact_phone),
      liquidAssets: assets,
      timeHorizon: horizon,
      leadScore: score,
      priorityTier: tier,
      processedAt: new Date().toISOString(),
    };
  }
}
