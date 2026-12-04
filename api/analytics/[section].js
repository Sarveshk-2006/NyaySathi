const { getAnalyticsData } = require('../_lib/analytics');
const { handlePreflightAndMethod } = require('../_lib/http');

const SECTION_KEY_MAP = {
  overview: 'overview',
  'case-types': 'caseTypes',
  outcomes: 'outcomes',
  trends: 'trends',
  'data-quality': 'dataQuality',
};

function resolveSectionParam(req) {
  if (req.query && typeof req.query.section === 'string' && req.query.section.trim()) {
    return req.query.section.trim();
  }
  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return segments[segments.length - 1] || '';
}

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'GET', 'GET, OPTIONS')) return;

  const rawSection = resolveSectionParam(req);
  const sectionKey = SECTION_KEY_MAP[rawSection];

  if (!sectionKey) {
    return res.status(404).json({
      error: `Analytics endpoint '${rawSection || 'unknown'}' not found.`,
    });
  }

  const data = getAnalyticsData();
  if (!data) {
    return res.status(503).json({
      error: 'Judicial analytics data is unavailable.',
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

