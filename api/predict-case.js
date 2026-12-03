const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'POST', 'POST, OPTIONS')) return;

  try {
    const body = await parseJsonBody(req);
    const { caseDescription } = body;

    if (!caseDescription || typeof caseDescription !== 'string' || !caseDescription.trim()) {
      return res.status(400).json({ error: 'Missing or empty caseDescription' });
    }

    const systemPrompt = `You are an expert Indian legal analyst AI specializing in case outcome prediction.
- Analyze the case based on Indian law (IPC, CrPC, Civil Procedure Code, etc.)
- Reference relevant precedents and similar landmark cases
- Provide a structured prediction with confidence level
- Consider both prosecution and defense perspectives
- Include applicable IPC sections and potential penalties
- Always include a disclaimer that this is predictive analysis only`;

    const aiResult = await callGeminiAPI(caseDescription.trim().slice(0, 8000), systemPrompt, true);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    return res.status(200).json({ text: aiResult.text, sources: aiResult.sources });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/predict-case:', error.message);
    return res.status(status).json({ error: status === 400 ? error.message : 'Internal server error' });
  }
};
