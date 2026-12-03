const { handlePreflightAndMethod } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'GET', 'GET, OPTIONS')) return;

  const crimeType = (req.query && req.query.crimeType) || 'unknown';
  return res.status(501).json({
    error: 'Case law SQL database is not available in the Vercel serverless deployment.',
    cases: [],
    crimeType,
  });
};
