import { GoogleGenAI } from "@google/genai";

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
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}
