const fs = require('fs');
const path = require('path');
const { handlePreflightAndMethod } = require('./http');

let cachedAnalytics = null;
let loadError = null;

function getAnalyticsData() {
  if (cachedAnalytics) return cachedAnalytics;
  try {
    // Static require ensures @vercel/node bundles the compact analytics JSON into serverless functions
    cachedAnalytics = require('../_data/judicial-analytics.json');
    loadError = null;
    return cachedAnalytics;
  } catch {
    // Fall back to filesystem lookup if running outside bundled context
  }

  const candidatePaths = [
    path.resolve(__dirname, '../_data/judicial-analytics.json'),
    path.resolve(process.cwd(), 'api/_data/judicial-analytics.json'),
    path.resolve(process.cwd(), 'public/data/judicial-analytics.json'),
  ];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        cachedAnalytics = JSON.parse(fs.readFileSync(p, 'utf8'));
        loadError = null;
        return cachedAnalytics;
      } catch (err) {
        loadError = `Failed to parse judicial analytics data: ${err.message}`;
      }
    }
  }

  loadError = loadError || 'Generated judicial-analytics.json artifact is not available.';
  return null;
}

function createAnalyticsHandler(sectionKey) {
  return async function handler(req, res) {
    if (handlePreflightAndMethod(req, res, 'GET', 'GET, OPTIONS')) return;

    const data = getAnalyticsData();
    if (!data) {
      return res.status(503).json({
        error: loadError || 'Judicial analytics data is unavailable.',
      });
    }

    if (!Object.prototype.hasOwnProperty.call(data, sectionKey)) {
      return res.status(404).json({ error: `Analytics section '${sectionKey}' not found.` });
    }

    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return res.status(200).json({
      schemaVersion: data.schemaVersion,
      generatedAt: data.generatedAt,
      provenance: data.provenance,
      [sectionKey]: data[sectionKey],
    });
  };
}

module.exports = { getAnalyticsData, createAnalyticsHandler };
