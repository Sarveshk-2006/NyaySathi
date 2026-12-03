const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'POST', 'POST, OPTIONS')) return;

  try {
    const body = await parseJsonBody(req);
    const { docType, formData } = body;

    if (
      !docType ||
      typeof docType !== 'string' ||
      !docType.trim() ||
      !formData ||
      typeof formData !== 'object' ||
      Array.isArray(formData)
    ) {
      return res.status(400).json({ error: 'Missing or invalid docType or formData' });
    }

    const systemPrompt = `You are an expert Indian legal assistant AI. Generate professional, legally accurate documents based on the provided details.
- Use formal legal language appropriate for Indian courts and legal proceedings
- Include all standard legal clauses and provisions
- Format the document properly with headings, numbered clauses, and signatures
- Reference relevant Indian laws, acts, and IPC sections where applicable
- Include date, place, and party details as provided
- Make the document complete and ready to use`;

    const userQuery = `Generate a "${docType.trim()}" document with the following details: ${JSON.stringify(formData).slice(0, 6000)}`;
    const aiResult = await callGeminiAPI(userQuery, systemPrompt, false);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    return res.status(200).json({ text: aiResult.text, sources: aiResult.sources });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/generate-document:', error.message);
    return res.status(status).json({ error: status === 400 ? error.message : 'Internal server error' });
  }
};
