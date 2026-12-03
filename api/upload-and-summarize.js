const { callGeminiAPI } = require('./_lib/gemini');
const { handlePreflightAndMethod } = require('./_lib/http');

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;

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

    const { mimetype, buffer } = fileInfo;
    let documentText = '';
    if (mimetype === 'application/pdf') {
      documentText = buffer
        .toString('utf8', 0, Math.min(50000, buffer.length))
        .replace(/[^\x20-\x7E\n]/g, ' ');
    } else if (mimetype === 'text/plain') {
      documentText = buffer.toString('utf8');
    } else {
      return res.status(400).json({ error: 'Unsupported file type. Please upload a PDF or TXT file.' });
    }

    documentText = documentText.trim().replace(/\s+/g, ' ');
    if (documentText.length < 50) {
      return res.status(400).json({ error: 'Document is too short or could not be read.' });
    }

    const systemPrompt = `You are an expert legal AI assistant. Summarize the uploaded legal document in simple, easy-to-understand language.
- Identify the document type and purpose
- Explain key terms and clauses in plain language
- Highlight important dates, amounts, and obligations
- Point out any concerning clauses or risks
- Provide a brief overall assessment
Keep the summary concise but comprehensive.`;

    const aiResult = await callGeminiAPI(documentText, systemPrompt, false);
    if (!aiResult.ok) {
      return res.status(aiResult.status).json({ error: aiResult.error });
    }

    return res.status(200).json({ text: aiResult.text, sources: aiResult.sources });
  } catch (error) {
    const status = error?.statusCode || 500;
    console.error('[API] Error in /api/upload-and-summarize:', error.message);
    return res.status(status).json({ error: status === 413 ? error.message : 'Internal server error.' });
  }
};

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
