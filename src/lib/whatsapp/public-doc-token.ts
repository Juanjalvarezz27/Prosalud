import { createHmac, timingSafeEqual } from "node:crypto";

export type PublicDocKind = "quote" | "delivery_note";

export type VerifiedPublicDocToken =
  | { version: 1; kind: PublicDocKind; id: string }
  | { version: 2; kind: PublicDocKind; docNumber: string };

const TOKEN_DOMAIN = "prosalud-public-doc-v1";
const PRETTY_SIG_HEX_LENGTH = 32; // 128 bits HMAC-SHA256

function getSigningSecret(): string {
  const secret = process.env.PUBLIC_DOC_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "PUBLIC_DOC_SECRET o AUTH_SECRET no está configurada o es demasiado corta."
    );
  }
  return secret;
}

function getVerificationSecrets(): string[] {
  const candidates = [process.env.PUBLIC_DOC_SECRET, process.env.AUTH_SECRET].filter(
    (s): s is string => typeof s === "string" && s.length >= 16
  );
  return Array.from(new Set(candidates));
}

function signEncodedPayload(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${TOKEN_DOMAIN}:${encodedPayload}`)
    .digest("base64url");
}

function signPrettyDocNumber(
  kind: PublicDocKind,
  docNumber: string,
  secret: string,
  hexLength: number = PRETTY_SIG_HEX_LENGTH
): string {
  return createHmac("sha256", secret)
    .update(`${TOKEN_DOMAIN}:v2:${kind}:${docNumber}`)
    .digest("hex")
    .slice(0, hexLength);
}

// Genera un token corto y legible para compartir por WhatsApp:
// - Nota N° 52 -> nota-52-<16hex>
// - Cotización COT-0001 -> cot-0001-<16hex>
export function signPrettyPublicDocToken(
  kind: PublicDocKind,
  docNumber: string
): string {
  const trimmed = docNumber.trim();
  if (!trimmed) {
    throw new Error("El número de documento es obligatorio para firmar el enlace.");
  }
  const sig = signPrettyDocNumber(kind, trimmed, getSigningSecret());
  if (kind === "delivery_note") {
    return `nota-${encodeURIComponent(trimmed)}-${sig}`;
  }
  const quoteBody = /^COT-(.+)$/i.test(trimmed)
    ? trimmed.slice(4)
    : `raw-${trimmed}`;
  return `cot-${encodeURIComponent(quoteBody)}-${sig}`;
}

// Firma un token v1 por ID interno (mantenido por compatibilidad)
export function signPublicDocToken(kind: PublicDocKind, id: string): string {
  const payload = {
    v: 1,
    kind,
    id,
    iat: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signEncodedPayload(encoded, getSigningSecret());
  return `${encoded}.${signature}`;
}

// Construye la ruta pública corta /doc/<slug> si AUTH_SECRET está disponible
export function trySignPublicDocPath(
  kind: PublicDocKind,
  docNumber: string
): string | undefined {
  try {
    return `/doc/${signPrettyPublicDocToken(kind, docNumber)}`;
  } catch {
    return undefined;
  }
}

function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

// Verifica tokens cortos v2 (nota-52-..., cot-0001-...) y tokens v1 por compatibilidad
export function verifyPublicDocToken(token: string): VerifiedPublicDocToken | null {
  const secrets = getVerificationSecrets();
  if (secrets.length === 0) {
    return null;
  }

  // Formato v2: (nota|cot)-<numero>-<32hex> (o <16hex> heredado)
  const prettyMatch = /^(nota|cot)-(.+)-([0-9a-f]{32}|[0-9a-f]{16})$/.exec(token);
  if (prettyMatch) {
    const [, prefix, encodedBody, providedSig] = prettyMatch;
    let decodedBody: string;
    try {
      decodedBody = decodeURIComponent(encodedBody);
    } catch {
      return null;
    }
    if (!decodedBody) return null;

    const kind: PublicDocKind = prefix === "nota" ? "delivery_note" : "quote";
    const docNumber =
      kind === "delivery_note"
        ? decodedBody
        : decodedBody.startsWith("raw-")
          ? decodedBody.slice(4)
          : `COT-${decodedBody}`;

    const matched = secrets.some((secret) => {
      const expectedSig = signPrettyDocNumber(
        kind,
        docNumber,
        secret,
        providedSig.length
      );
      return constantTimeEqualString(providedSig, expectedSig);
    });
    if (!matched) {
      return null;
    }

    return { version: 2, kind, docNumber };
  }

  // Formato v1 heredado: <base64url>.<sig>
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const matchedV1 = secrets.some((secret) =>
    constantTimeEqualString(providedSig, signEncodedPayload(encoded, secret))
  );
  if (!matchedV1) {
    return null;
  }

  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as {
      v?: unknown;
      kind?: unknown;
      id?: unknown;
      iat?: unknown;
    };
    if (
      parsed.v !== 1 ||
      (parsed.kind !== "quote" && parsed.kind !== "delivery_note") ||
      typeof parsed.id !== "string" ||
      !parsed.id.trim() ||
      typeof parsed.iat !== "number"
    ) {
      return null;
    }
    return {
      version: 1,
      kind: parsed.kind,
      id: parsed.id,
    };
  } catch {
    return null;
  }
}
