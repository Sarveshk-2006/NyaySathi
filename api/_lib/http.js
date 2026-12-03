const { config } = require('./config');

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://citizen-legal-buddy.vercel.app',
];

function isOriginAllowed(origin, req) {
  if (!origin) return false;

  if (config.corsAllowedOrigins.length > 0) {
    return config.corsAllowedOrigins.includes(origin);
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    if (origin === `${proto}://${host}` || origin === `http://${host}` || origin === `https://${host}`) {
      return true;
    }
  }

  if (config.vercelUrl && origin === config.vercelUrl) {
    return true;
  }

  return DEFAULT_DEV_ORIGINS.includes(origin);
}

function applyCors(req, res, methods = 'POST, OPTIONS') {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin, req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function handlePreflightAndMethod(req, res, allowedMethod, methodsHeader) {
  applyCors(req, res, methodsHeader || `${allowedMethod}, OPTIONS`);
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  if (req.method !== allowedMethod) {
    res.status(405).json({ error: 'Method not allowed' });
    return true;
  }
  return false;
}

async function parseJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    if (typeof req.body === 'string') {
      try {
        return req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        const err = new Error('Invalid JSON payload');
        err.statusCode = 400;
        throw err;
      }
    }
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON payload');
    err.statusCode = 400;
    throw err;
  }
}

module.exports = {
  applyCors,
  handlePreflightAndMethod,
  parseJsonBody,
};

