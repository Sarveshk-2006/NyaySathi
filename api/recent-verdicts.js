const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'GET', 'GET, OPTIONS')) return;

  try {
    const systemPrompt = `You are a legal news AI. Return ONLY a valid JSON array of objects representing 5 recent important court verdicts in India. Do not use markdown blocks, no thinking, no extra text. Format exactly like this:
[
  {
    "caseName": "Case vs Name",
    "court": "Supreme Court of India",
    "date": "Oct 2023",
    "summary": "Brief summary of the verdict..."
  }
]`;
    const userQuery = 'Find 5 recent significant court verdicts in India. Output strictly as JSON array.';
    const aiResult = await callGeminiAPI(userQuery, systemPrompt, true);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    let verdicts = [];
    try {
      const match = aiResult.text.match(/\[\s*\{[\s\S]*\}\s*\]/);
      const jsonStr = match ? match[0] : aiResult.text;
      verdicts = JSON.parse(jsonStr);
      if (!Array.isArray(verdicts) || verdicts.length === 0) {
        throw new Error('Response is not a non-empty array');
      }
    } catch {
      return res.status(502).json({ error: 'AI provider returned an invalid verdict payload.' });
    }

    return res.status(200).json({ verdicts, sources: aiResult.sources });
  } catch (error) {
    console.error('[API] Error in /api/recent-verdicts:', error.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
