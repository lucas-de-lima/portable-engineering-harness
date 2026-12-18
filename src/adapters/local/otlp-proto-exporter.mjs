import { randomBytes } from "node:crypto";

const SENSITIVE_KEY_RE = /token|secret|password|passwd|api[-_]?key|authorization|credential/i;
const encoder = new TextEncoder();

function encodeVarint(value) {
  let n = BigInt.asUintN(64, BigInt(value));
  const out = [];
  while (n >= 0x80n) {
    out.push(Number((n & 0x7fn) | 0x80n));
    n >>= 7n;
  }
  out.push(Number(n));
  return Uint8Array.from(out);
}

function encodeFixed64(value) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt.asUintN(64, BigInt(value)), true);
  return new Uint8Array(buf);
}

function encodeDouble64(value) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, Number(value), true);
  return new Uint8Array(buf);
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function fieldTag(fieldNumber, wireType) {
  return encodeVarint((fieldNumber << 3) | wireType);
}

function fieldBytes(fieldNumber, bytes) {
  if (!bytes || bytes.length === 0) return new Uint8Array(0);
  return concatBytes([fieldTag(fieldNumber, 2), encodeVarint(bytes.length), bytes]);
}

function fieldString(fieldNumber, text) {
  if (text === undefined || text === null || text === "") return new Uint8Array(0);
  return fieldBytes(fieldNumber, encoder.encode(String(text)));
}

function fieldVarint(fieldNumber, value) {
  return concatBytes([fieldTag(fieldNumber, 0), encodeVarint(value)]);
}

function fieldFixed64(fieldNumber, value) {
  return concatBytes([fieldTag(fieldNumber, 1), encodeFixed64(value)]);
}

function encodeAnyValue(raw) {
  if (typeof raw === "boolean") return concatBytes([fieldTag(2, 0), encodeVarint(raw ? 1 : 0)]);
  if (typeof raw === "number" && Number.isInteger(raw)) return fieldVarint(3, raw);
  if (typeof raw === "number") return concatBytes([fieldTag(4, 1), encodeDouble64(raw)]);
  return fieldString(1, String(raw));
}

function encodeAttributes(attrs = {}) {
  return Object.entries(attrs).map(([key, val]) => {
    const safeVal = SENSITIVE_KEY_RE.test(key) ? "[REDACTED]" : val;
    return fieldBytes(1, concatBytes([fieldString(1, key), fieldBytes(2, encodeAnyValue(safeVal))]));
  });
}

function hexToBytes(hex, expectedLen) {
  if (typeof hex === "string" && /^[0-9a-fA-F]+$/.test(hex) && hex.length === expectedLen * 2) {
    return Uint8Array.from(Buffer.from(hex, "hex"));
  }
  return Uint8Array.from(randomBytes(expectedLen));
}

function encodeSpan(span, traceIdBytes) {
  const spanIdBytes = hexToBytes(span.spanId, 8);
  const parentBytes = span.parentSpanId ? hexToBytes(span.parentSpanId, 8) : null;
  const startNs = BigInt(span.startUnixNano ?? BigInt(Date.now()) * 1_000_000n);
  const endNs = BigInt(span.endUnixNano ?? startNs + 1_000_000n);
  const statusCode = span.status === "error" ? 2 : 1;
  const statusMsg = fieldBytes(15, concatBytes([fieldString(2, span.statusMessage ?? ""), fieldVarint(3, statusCode)]));

  return concatBytes([
    fieldBytes(1, traceIdBytes),
    fieldBytes(2, spanIdBytes),
    parentBytes ? fieldBytes(4, parentBytes) : new Uint8Array(0),
    fieldString(5, span.name || "harness.span"),
    fieldVarint(6, 1), // SPAN_KIND_INTERNAL
    fieldFixed64(7, startNs),
    fieldFixed64(8, endNs),
    ...encodeAttributes(span.attributes || {}),
    statusMsg,
  ]);
}

/**
 * Encodes an OTLP ExportTraceServiceRequest in protobuf wire format with key redaction.
 */
export function encodeExportTraceServiceRequest({
  serviceName = "portable-engineering-harness",
  scopeName = "harness.target-runner",
  scopeVersion = "0.2.0",
  resourceAttributes = {},
  traceId,
  spans = [],
} = {}) {
  const traceIdBytes = hexToBytes(traceId, 16);
  const resource = concatBytes(encodeAttributes({ "service.name": serviceName, ...resourceAttributes }));
  const scope = concatBytes([fieldString(1, scopeName), fieldString(2, scopeVersion)]);
  const encodedSpans = spans.map((s) => fieldBytes(2, encodeSpan(s, traceIdBytes)));
  const scopeSpans = concatBytes([fieldBytes(1, scope), ...encodedSpans]);
  const resourceSpans = concatBytes([fieldBytes(1, resource), fieldBytes(2, scopeSpans)]);
  return {
    traceId: Buffer.from(traceIdBytes).toString("hex"),
    payload: fieldBytes(1, resourceSpans),
  };
}

/**
 * Exports an OTLP/HTTP protobuf trace payload to Phoenix or another OTLP collector.
 */
export async function exportOtlpProtoTraces({
  endpoint = "http://127.0.0.1:6006/v1/traces",
  payload,
  timeoutMs = 4000,
} = {}) {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-protobuf" },
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.text();
    return { endpoint, ok: res.ok, status: res.status, body: body.slice(0, 500), contentType: "application/x-protobuf", fallback: !res.ok };
  } catch (error) {
    return { endpoint, ok: false, status: null, body: error instanceof Error ? error.message : String(error), contentType: "application/x-protobuf", fallback: true };
  }
}
