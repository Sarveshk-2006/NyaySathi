const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'POST', 'POST, OPTIONS')) return;

  try {
    const body = await parseJsonBody(req);
    const { message, history = [], context = '', preferredLanguage = 'auto' } = body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Missing or empty message' });
    }

    const trimText = (value, limit = 4000) => {
      if (!value) return '';
      const text = typeof value === 'string' ? value : JSON.stringify(value);
      return text.slice(0, limit);
    };

    const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
    const historyText = recentHistory
      .map((h) => `${h?.role || 'user'}: ${trimText(h?.text || h?.message || '', 700)}`)
      .join('\n');

    const lang = (typeof preferredLanguage === 'string' ? preferredLanguage : 'auto').toLowerCase();
    const languageInstruction =
      lang === 'hi'
        ? 'Respond entirely in Hindi.'
        : lang === 'mr'
          ? 'Respond entirely in Marathi.'
          : lang === 'en'
            ? 'Respond entirely in English.'
            : "Detect the user's language (Hindi/English/Marathi preferred); if uncertain, respond in clear English.";

    const systemPrompt = `You are a helpful, bilingual Indian legal assistant for everyday citizens.
- Stay concise (under 180 words), friendly, and non-intimidating.
- Default to the user's language (detect Hindi/English/Marathi); otherwise reply in clear English.
- Never make up IPC sections or case law; if unsure, say so and advise consulting a lawyer.
- Prefer stepwise guidance: brief answer, 3-5 key points, and 2 concrete next steps.
- If potential criminal matters arise, remind about FIR/complaint options and rights.
- Avoid creating binding legal documents; keep outputs educational.
- Include relevant IPC/CrPC/Constitution references only when confident.
- End with a short disclaimer: "Not legal advice; consult a lawyer for specifics."
- Language preference: ${languageInstruction}`;

    const userQuery = `PREFERRED LANGUAGE: ${lang || 'auto'}
USER QUESTION:
${trimText(message.trim(), 1200)}

LOCAL CONTEXT (may be partial):
${trimText(context, 3500) || 'None provided'}

RECENT TURNS:
${historyText || 'No prior conversation'}

Respond following the system instructions above.`;

    const aiResult = await callGeminiAPI(userQuery, systemPrompt, false);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    return res.status(200).json({ text: aiResult.text, sources: aiResult.sources });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/smart-chat:', error.message);
    return res.status(status).json({ error: status === 400 ? error.message : 'Internal server error' });
  }
};
