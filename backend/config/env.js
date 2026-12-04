const path = require('path');
const dotenv = require('dotenv');

// Load backend/.env first, then fallback to root .env without overwriting already-set vars
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

const parseCsv = (value) =>
  (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const geminiApiKeys = parseCsv(process.env.GEMINI_API_KEY);
const geminiModels = parseCsv(process.env.GEMINI_MODELS);
const corsAllowedOrigins = parseCsv(process.env.CORS_ALLOWED_ORIGINS);

const mysqlConfigured = Boolean(
  process.env.MYSQL_HOST &&
    process.env.MYSQL_USER &&
    process.env.MYSQL_DATABASE &&
    process.env.MYSQL_PASSWORD !== undefined
);

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 8001,
  gemini: {
    apiKeys: geminiApiKeys,
    configured: geminiApiKeys.length > 0,
    models:
      geminiModels.length > 0
        ? geminiModels
        : ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3-flash-preview'],
  },
  advocatesPdfUrl:
    process.env.ADVOCATES_PDF_URL ||
    'https://cdnbbsr.s3waas.gov.in/s3ec04c6b8c8d762da15fa8dbbdfb6baf9/uploads/2024/02/2024020527.pdf',
  corsAllowedOrigins,
  mysql: {
    configured: mysqlConfigured,
    host: process.env.MYSQL_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER || '',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'nyay_saathi_db',
  },
};

function validateStartupConfig() {
  if (!config.gemini.configured) {
    console.warn(
      '[Config Warning] GEMINI_API_KEY is not set. AI endpoints (/api/smart-chat, /api/predict-case, /api/predict-outcome, /api/generate-document, /api/analyze-document, /api/upload-and-summarize, /api/recent-verdicts) will return configuration errors until GEMINI_API_KEY is added to backend/.env.'
    );
  }
  if (!config.mysql.configured) {
    console.warn(
      '[Config Info] Optional MySQL variables (MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE) are not fully configured. /api/cases/:crimeType and historical DB matching will be unavailable.'
    );
  }
}

module.exports = { config, validateStartupConfig };

