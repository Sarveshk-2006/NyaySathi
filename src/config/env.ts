// Centralized frontend environment configuration.
// Only public, non-secret VITE_* variables may be referenced here.
// Private API keys (e.g., GEMINI_API_KEY, MYSQL_PASSWORD) belong strictly server-side.

const readEnv = (key: keyof ImportMetaEnv): string => {
  const value = import.meta.env[key];
  return typeof value === 'string' ? value.trim() : '';
};

const normalizeBaseUrl = (url: string): string => {
  if (!url) return '';
  return url.replace(/\/+$/, '');
};

const parseBooleanFlag = (raw: string): boolean => raw.toLowerCase() === 'true';

const isValidHttpUrl = (raw: string): boolean => {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const REQUIRED_FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

const missingFirebaseVars = REQUIRED_FIREBASE_KEYS.filter((key) => !readEnv(key));

if (missingFirebaseVars.length > 0) {
  console.error(
    `[Config] Missing required Firebase environment variable(s): ${missingFirebaseVars.join(', ')}. ` +
      'Copy .env.example to .env.local for local development or configure them in Vercel Environment Variables and redeploy.'
  );
}

const historicalRetrievalUrl = normalizeBaseUrl(readEnv('VITE_HISTORICAL_RETRIEVAL_API_URL'));
const historicalSearchFlag = parseBooleanFlag(readEnv('VITE_ENABLE_HISTORICAL_SEARCH'));

export const env = {
  mode: import.meta.env.MODE,
  isDev: import.meta.env.DEV,
  isProd: import.meta.env.PROD,
  apiBaseUrl: normalizeBaseUrl(readEnv('VITE_API_BASE_URL')),
  historicalRetrievalUrl,
  historicalSearchEnabled: historicalSearchFlag && isValidHttpUrl(historicalRetrievalUrl),
  firebaseConfigured: missingFirebaseVars.length === 0,
  missingFirebaseVars,
  firebase: {
    apiKey: readEnv('VITE_FIREBASE_API_KEY'),
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: readEnv('VITE_FIREBASE_PROJECT_ID'),
    storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: readEnv('VITE_FIREBASE_APP_ID'),
    measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID') || undefined,
  },
} as const;

/**
 * Builds a backend API URL using VITE_API_BASE_URL when configured,
 * or falls back to same-origin relative paths (/api/...) when empty.
 */
export const apiUrl = (path: string): string => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return env.apiBaseUrl ? `${env.apiBaseUrl}${normalizedPath}` : normalizedPath;
};
