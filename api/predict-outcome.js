const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handlePreflightAndMethod(req, res, 'POST', 'POST, OPTIONS')) return;

  try {
    const body = await parseJsonBody(req);
    const { caseType, description, evidence, defendant, plaintiff, state, facts } = body;

    if (
      !caseType ||
      typeof caseType !== 'string' ||
      !caseType.trim() ||
      !description ||
      typeof description !== 'string' ||
      !description.trim()
    ) {
      return res.status(400).json({ error: 'Missing required fields: caseType and description' });
    }

    const systemPrompt = `You are an expert Indian legal case outcome predictor with deep knowledge of:
- Indian Penal Code (IPC) and Criminal Procedure Code (CrPC)
- Case law precedents and judicial patterns
- Sentencing guidelines and factors affecting outcomes
- Evidence evaluation and case strength assessment

Your task is to predict the likely outcome of a legal case based on the details provided.

Provide a structured analysis in the following format:

## PREDICTED OUTCOME
[State the most likely outcome: Acquittal / Conviction / Settlement / Dismissal / Partially Favorable]

## CONFIDENCE LEVEL
[Provide confidence percentage: Low (30-50%), Medium (50-75%), High (75-95%)]

## KEY FACTORS INFLUENCING OUTCOME
- List 3-5 critical factors that will determine the case outcome
- Explain how each factor impacts the prediction

## LIKELY SCENARIO
[Describe the most probable progression and resolution of the case in 3-4 sentences]

## IF CONVICTION (if applicable)
- Expected Charges: [List applicable IPC sections]
- Likely Sentence Range: [Minimum to maximum]
- Mitigating Factors: [What could reduce sentence]
- Aggravating Factors: [What could increase sentence]

## RECOMMENDATIONS
1. Immediate actions to strengthen the case
2. Evidence to gather or preserve
3. Legal strategy suggestions
4. Potential challenges to prepare for

## IMPORTANT DISCLAIMER
This is a predictive analysis based on patterns and should not replace professional legal counsel.`;

    const userQuery = `Case Type: ${caseType.trim()}

Case Description:
${description.trim().slice(0, 6000)}

${evidence ? `Evidence Available:\n${String(evidence).slice(0, 2000)}` : ''}
${plaintiff ? `Plaintiff: ${String(plaintiff).slice(0, 200)}` : ''}
${defendant ? `Defendant: ${String(defendant).slice(0, 200)}` : ''}
${state ? `Jurisdiction: ${String(state).slice(0, 200)}` : ''}
${facts ? `Key Facts:\n${String(facts).slice(0, 2000)}` : ''}

Based on the above information, provide a comprehensive case outcome prediction.`;

    const aiResult = await callGeminiAPI(userQuery, systemPrompt, false);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    const text = aiResult.text;
    const outcomeMatch = text.match(/PREDICTED OUTCOME[\s\S]*?\[?([A-Za-z/\s]+)\]?/i);
    const confidenceMatch = text.match(/CONFIDENCE LEVEL[\s\S]*?(\d+)[-–]?(\d+)?%/i);

    const predictedOutcome = outcomeMatch ? outcomeMatch[1].trim() : 'Analysis Required';
    const confidence = confidenceMatch ? parseInt(confidenceMatch[1], 10) : 60;

    return res.status(200).json({
      prediction: predictedOutcome,
      confidence,
      analysis: text,
      sources: aiResult.sources,
      similarCasesCount: 0,
      similarCases: [],
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/predict-outcome:', error.message);
    return res.status(status).json({ error: status === 400 ? error.message : 'Internal server error' });
  }
};
