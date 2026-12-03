const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod } = require('./_lib/http');

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024; // Vercel serverless request body limit

const parseMultipartBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_UPLOAD_BYTES) {
        const err = new Error('File exceeds Vercel serverless 4.5MB payload limit.');
        err.statusCode = 413;
        req.destroy(err);
        return reject(err);
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const extractTextFromBuffer = (buffer, mimetype) => {
  if (mimetype === 'text/plain' || mimetype === 'text/markdown') {
    return buffer.toString('utf8');
  }
  // Phase 2A: basic text extraction preserved; full PDF/DOCX parser scheduled for next phase
  return buffer
    .toString('utf8', 0, Math.min(50000, buffer.length))
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const parseMultipartFormData = (body, contentType) => {
  const boundaryMatch = contentType.match(/boundary=([^\s;]+)/);
  if (!boundaryMatch) return null;

  const boundary = boundaryMatch[1];
  const bodyStr = body.toString('binary');
  const parts = bodyStr.split(`--${boundary}`);

  for (const part of parts) {
    if (part.includes('Content-Disposition') && part.includes('filename=')) {
      const filenameMatch = part.match(/filename="([^"]+)"/);
      const contentTypeMatch = part.match(/Content-Type:\s*([^\r\n]+)/i);
      const filename = filenameMatch ? filenameMatch[1] : 'unknown';
      const fileContentType = contentTypeMatch ? contentTypeMatch[1].trim() : 'application/octet-stream';

      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;

      const fileData = part.substring(headerEnd + 4, part.lastIndexOf('\r\n'));
      const fileBuffer = Buffer.from(fileData, 'binary');

      return { filename, mimetype: fileContentType, buffer: fileBuffer };
    }
  }
  return null;
};

const handler = async function (req, res) {
  if (handlePreflightAndMethod(req, res, 'POST', 'POST, OPTIONS')) return;

  try {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return res.status(400).json({ error: 'Request must be multipart/form-data' });
    }

    const rawBody = await parseMultipartBody(req);
    const fileInfo = parseMultipartFormData(rawBody, contentType);
    if (!fileInfo) {
      return res.status(400).json({ error: 'No file found in request.' });
    }

    const { filename, mimetype, buffer } = fileInfo;
    const supportedTypes = [
      'application/pdf',
      'text/plain',
      'text/markdown',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];

    if (!supportedTypes.includes(mimetype)) {
      return res.status(400).json({ error: 'Unsupported file type. Please upload a PDF, TXT, or DOC file.' });
    }

    let documentText = extractTextFromBuffer(buffer, mimetype).replace(/\s+/g, ' ').trim();
    if (documentText.length < 50) {
      return res.status(400).json({
        error: 'Document is too short or could not be read. Please ensure the document has sufficient readable text.',
      });
    }

    if (documentText.length > 50000) {
      documentText = documentText.substring(0, 50000);
    }

    const systemPrompt = `You are an expert Indian legal document analyzer. Analyze the provided legal document and provide a detailed analysis including:

## 1. Document Overview
- Document Type, Name/Title, Date, Jurisdiction

## 2. Parties Involved
- All parties, their roles and relationships

## 3. Summary
- Concise 2-3 sentence summary

## 4. Key Provisions & Clauses
- Most important clauses in simple terms
- Obligations and rights

## 5. Legal Implications
- Legal consequences, applicable laws

## 6. Potential Risks & Issues
- Ambiguous clauses, missing provisions, compliance concerns

## 7. Important Dates & Deadlines
- Key dates, validity period

## 8. Recommendations
- Actions to take, red flags, legal advice

Format with clear headings and bullet points.`;

    const aiResult = await callGeminiAPI(documentText, systemPrompt, false);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    return res.status(200).json({ text: aiResult.text, sources: aiResult.sources, fileName: filename });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/analyze-document:', error.message);
    return res.status(status).json({ error: status === 413 ? error.message : 'Internal server error.' });
  }
};

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
