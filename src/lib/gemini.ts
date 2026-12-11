import dns from "node:dns";
import { GoogleGenAI } from "@google/genai";

// Prefer IPv4 in container environments to avoid Node 22 undici IPv6 socket timeouts ("fetch failed")
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // ignore if unavailable
}

function resolveGeminiApiKey(): string {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ""
  ).trim();

  if (!apiKey) {
    throw new Error(
      "មិនទាន់បានកំណត់ GEMINI_API_KEY នៅលើ Server ទេ។ សូមចូលទៅកាន់ Settings > Secrets ក្នុង AI Studio ដើម្បីភ្ជាប់ឬបញ្ចូល GEMINI_API_KEY។ (GEMINI_API_KEY is not configured — please select or add it in Settings > Secrets.)"
    );
  }
  return apiKey;
}

/**
 * Server-side Gemini client using GEMINI_API_KEY from environment variables.
 * Never import this file from client components.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 90_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

/**
 * Dedicated v1beta client required for Gemini 3.8 TTS (speechMetadata / speechConfig).
 */
export function getGeminiTtsClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      timeout: 60_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

/**
 * Formats nested Node/Gemini errors so callers never see an opaque "fetch failed" string.
 */
export function formatGeminiError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "An unexpected server error occurred.";
  }

  const cause = (error as Error & { cause?: unknown }).cause;
  const causeMsg =
    cause instanceof Error
      ? `${(cause as Error & { code?: string }).code ? `[${(cause as Error & { code?: string }).code}] ` : ""}${cause.message}`
      : typeof cause === "object" && cause !== null && "code" in cause
        ? String((cause as { code?: unknown }).code)
        : "";

  const combined = `${error.message} ${causeMsg}`.trim();

  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(combined)) {
    return "GEMINI_API_KEY មិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិប្រើប្រាស់។ សូមពិនិត្យមើល API Key ក្នុង Settings > Secrets។ (Invalid or unauthorized GEMINI_API_KEY.)";
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(combined)) {
    return "ការប្រើប្រាស់ API លើសកម្រិតកំណត់ (Quota/Rate Limit)។ សូមរង់ចាំបន្តិច ឬពិនិត្យ API Key ក្នុង Settings > Secrets។";
  }
  if (/fetch failed|ECONNRESET|ETIMEDOUT|UND_ERR/i.test(combined)) {
    return `ការភ្ជាប់ទៅកាន់ Gemini API ត្រូវបានដាច់បណ្តោះអាសន្ន (${causeMsg || "network timeout"})។ សូមសាកល្បងចុចម្តងទៀត ឬប្រើរូបភាពដែលមានទំហំតូចជាងមុន។`;
  }

  return causeMsg ? `${error.message} (${causeMsg})` : error.message;
}

/**
 * Retries transient network/5xx errors from Gemini API with exponential backoff.
 */
export async function withGeminiRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR|503|502|504|overloaded|unavailable/i.test(
          msg
        );
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 1200));
    }
  }
  throw lastError;
}
