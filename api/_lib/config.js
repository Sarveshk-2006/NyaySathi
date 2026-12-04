// Centralized configuration for Vercel serverless functions (/api/*).
// Reads exclusively from server-side environment variables (never VITE_*).

const parseCsv = (value) =>
  (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const geminiApiKeys = parseCsv(process.env.GEMINI_API_KEY);
const geminiModels = parseCsv(process.env.GEMINI_MODELS);
const corsAllowedOrigins = parseCsv(process.env.CORS_ALLOWED_ORIGINS);
const parsedTimeout = Number(process.env.GEMINI_TIMEOUT_MS);

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  vercelUrl: process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  gemini: {
    apiKeys: geminiApiKeys,
    configured: geminiApiKeys.length > 0,
    models:
      geminiModels.length > 0
        ? geminiModels
        : ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3-flash-preview'],
    timeoutMs: Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 9000,
  },
  advocatesPdfUrl:
    process.env.ADVOCATES_PDF_URL ||
    'https://cdnbbsr.s3waas.gov.in/s3ec04c6b8c8d762da15fa8dbbdfb6baf9/uploads/2024/02/2024020527.pdf',
  corsAllowedOrigins,
};

module.exports = { config };
