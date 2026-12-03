const { config } = require('./config');

// Shared Gemini API caller for Vercel serverless functions
let currentApiKeyIndex = 0;

/**
 * Calls the Gemini REST API with model fallback, key rotation, and request timeouts.
 * Never returns HTTP 200-style fake messages on failure; returns { ok: false, status, error }.
 */
async function callGeminiAPI(userQuery, systemPrompt, useGrounding = false) {
  const apiKeys = config.gemini.apiKeys;
  if (!config.gemini.configured || apiKeys.length === 0) {
    return {
      ok: false,
      status: 503,
      error: 'AI service is not configured: missing GEMINI_API_KEY on the server.',
    };
  }

  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  if (useGrounding) {
    payload.tools = [{ google_search: {} }];
  }

  const candidateModels = config.gemini.models;
  let keyAttempts = 0;
  let lastStatus = 502;
  let lastError = 'AI service request failed.';
  let sawAuthFailure = false;
  let sawRateLimit = false;
  let sawTimeout = false;

  while (keyAttempts < apiKeys.length) {
    const currentKey = apiKeys[currentApiKeyIndex];

    for (const model of candidateModels) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(currentKey)}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.gemini.timeoutMs);

      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (response.ok) {
          const result = await response.json();
          const candidate = result.candidates?.[0];
          const text = candidate?.content?.parts
            ?.map((part) => part?.text || '')
            .join('')
            .trim();

          if (text) {
            let sources = [];
            const groundingMetadata = candidate.groundingMetadata;
            if (useGrounding && Array.isArray(groundingMetadata?.groundingAttributions)) {
              sources = groundingMetadata.groundingAttributions
                .map((a) => ({ uri: a.web?.uri, title: a.web?.title }))
                .filter((s) => s.uri && s.title);
            }
            return { ok: true, text, sources, model };
          }

          lastStatus = 502;
          lastError = `AI model (${model}) returned an empty response.`;
          continue;
        }

        const errorResult = await response.json().catch(() => ({}));
        const errorMsg = errorResult.error?.message || response.statusText || 'Unknown provider error';

        if (
          response.status === 401 ||
          response.status === 403 ||
          (response.status === 400 && /api key/i.test(errorMsg))
        ) {
          sawAuthFailure = true;
          lastStatus = 502;
          lastError = 'AI provider rejected server credentials. Please verify GEMINI_API_KEY.';
          console.error(`[API] Gemini auth failure on key #${currentApiKeyIndex + 1} (${response.status})`);
          break;
        }

        if (response.status === 429) {
          sawRateLimit = true;
          lastStatus = 429;
          lastError = 'AI service rate limit exceeded. Please try again shortly.';
          console.warn(`[API] Gemini rate limit 429 on key #${currentApiKeyIndex + 1}`);
          break;
        }

        if (response.status === 404) {
          lastStatus = 502;
          lastError = `Requested Gemini model (${model}) is unavailable.`;
          continue;
        }

        lastStatus = response.status >= 500 ? 502 : 400;
        lastError = `AI provider error (${response.status}): ${errorMsg}`;
      } catch (error) {
        if (error && error.name === 'AbortError') {
          sawTimeout = true;
          lastStatus = 504;
          lastError = 'AI provider request timed out.';
        } else {
          lastStatus = 502;
          lastError = 'Failed to reach AI provider.';
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    currentApiKeyIndex = (currentApiKeyIndex + 1) % apiKeys.length;
    keyAttempts++;
  }

  if (sawRateLimit && !sawAuthFailure) {
    return { ok: false, status: 429, error: lastError };
  }
  if (sawAuthFailure) {
    return { ok: false, status: 502, error: lastError };
  }
  if (sawTimeout) {
    return { ok: false, status: 504, error: lastError };
  }
  return { ok: false, status: lastStatus, error: lastError };
}

module.exports = { callGeminiAPI };
