import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HistoricalRetrievalError,
  isHistoricalSearchConfigured,
  queryHistoricalJudgments,
} from './historicalRetrievalService.ts';
import { splitExcerptSegments } from '../utils/excerptHighlight.ts';

test('isHistoricalSearchConfigured requires explicit flag and valid http/https URL', () => {
  assert.equal(isHistoricalSearchConfigured(false, 'https://retrieval.example.com'), false);
  assert.equal(isHistoricalSearchConfigured(true, ''), false);
  assert.equal(isHistoricalSearchConfigured(true, 'ftp://invalid.example.com'), false);
  assert.equal(isHistoricalSearchConfigured(true, 'not-a-url'), false);
  assert.equal(isHistoricalSearchConfigured(true, 'https://retrieval.example.com'), true);
  assert.equal(isHistoricalSearchConfigured(true, 'http://localhost:8001'), true);
});

test('queryHistoricalJudgments fails closed when feature is disabled', async () => {
  let called = false;
  const mockFetch = (async () => {
    called = true;
    throw new Error('should not fetch');
  }) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'Section 138 cheque dishonour' },
        {
          enabled: false,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'token-123',
          fetchFn: mockFetch,
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'DISABLED'
  );
  assert.equal(called, false);
});

test('queryHistoricalJudgments requires Firebase ID token before calling backend', async () => {
  let called = false;
  const mockFetch = (async () => {
    called = true;
    throw new Error('should not fetch');
  }) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'Article 226 writ petition' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => null,
          fetchFn: mockFetch,
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'UNAUTHENTICATED'
  );
  assert.equal(called, false);
});

test('queryHistoricalJudgments rejects short queries client-side', async () => {
  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'a' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'token-123',
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'BAD_REQUEST'
  );
});

test('queryHistoricalJudgments handles valid search response and preserves source_url null honesty', async () => {
  let capturedAuth = '';
  let capturedUrl = '';
  let capturedBody = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
    capturedBody = String(init?.body ?? '');

    return new Response(
      JSON.stringify({
        query: 'Section 138 dishonour of cheque',
        parsed_terms: ['section', '138', 'dishonour', 'cheque'],
        ranking_mode: 'bm25_prov',
        total_indexed_docs: 45952,
        filtered_candidate_count: 120,
        total_matches: 120,
        offset: 0,
        top_k: 10,
        has_more: true,
        returned_count: 1,
        latency_ms: 41.2,
        disclaimer: 'Historical judgments only.',
        results: [
          {
            rank: 1,
            doc_id: 42,
            case_id: 'jud_ipl_00042',
            title: 'A. v. B.',
            title_source: 'party_caption',
            court: 'Supreme Court of India',
            court_verified: true,
            court_provenance: 'Verified Supreme Court',
            judgment_date: '2018-05-10',
            judgment_year: 2018,
            case_category: 'criminal',
            case_type: 'Criminal Appeal',
            legal_provisions: {
              ipc_sections: [],
              crpc_sections: [],
              articles: [],
              sections: ['138'],
              acts: ['Negotiable Instruments Act'],
            },
            citations: ['(2018) 5 SCC 100'],
            historical_outcome: 'Accepted',
            historical_outcome_note: 'Historical disposition from dataset.',
            relevance_score: 0.875,
            score_type: 'bm25_prov',
            matching_excerpts: [
              {
                excerpt: 'Complaint under Section 138 of the Negotiable Instruments Act.',
                source_field: 'case_info',
                char_start: 10,
                char_end: 69,
              },
            ],
            explanation: {
              reasons: ['Matched terms: cheque, dishonour'],
              shared_terms: ['cheque', 'dishonour'],
              shared_provisions: ['Section 138'],
              matched_case_category: true,
              ranking_signals: {
                mode: 'bm25_prov',
                bm25_component: 0.85,
                tfidf_component: 0,
                provision_component: 0.95,
                semantic_component: 0,
              },
            },
            source_url: null,
            source_attribution: {
              dataset: 'Jud-IPL',
              case_identifier: 'jud_ipl_00042',
              source_url_status: 'Original URL unavailable in Jud-IPL dataset',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const result = await queryHistoricalJudgments(
    {
      query: 'Section 138 dishonour of cheque',
      top_k: 10,
      offset: 0,
      mode: 'bm25_prov',
    },
    {
      enabled: true,
      baseUrl: 'https://retrieval.example.com/',
      getIdToken: async () => 'firebase-jwt-token',
      fetchFn: mockFetch,
    }
  );

  assert.equal(capturedUrl, 'https://retrieval.example.com/api/historical-cases/search');
  assert.equal(capturedAuth, 'Bearer firebase-jwt-token');
  assert.equal(JSON.parse(capturedBody).offset, 0);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].source_url, null);
  assert.equal(result.results[0].court_provenance, 'Verified Supreme Court');
  assert.equal(result.has_more, true);
});

test('queryHistoricalJudgments maps 503, 429, malformed JSON, and AbortError without faking results', async () => {
  const makeStatusFetch = (status: number, detail: string) =>
    (async () =>
      new Response(JSON.stringify({ detail }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'cheque dishonour' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'tok',
          fetchFn: makeStatusFetch(503, 'Index unavailable'),
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'SERVICE_UNAVAILABLE'
  );

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'cheque dishonour' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'tok',
          fetchFn: makeStatusFetch(429, 'Too many requests'),
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'RATE_LIMITED'
  );

  const malformedFetch = (async () =>
    new Response(JSON.stringify({ unexpected: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'cheque dishonour' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'tok',
          fetchFn: malformedFetch,
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'MALFORMED_RESPONSE'
  );

  const abortFetch = (async () => {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    throw err;
  }) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      queryHistoricalJudgments(
        { query: 'cheque dishonour' },
        {
          enabled: true,
          baseUrl: 'https://retrieval.example.com',
          getIdToken: async () => 'tok',
          fetchFn: abortFetch,
        }
      ),
    (err: unknown) => err instanceof HistoricalRetrievalError && err.code === 'TIMEOUT'
  );
});

test('splitExcerptSegments highlights matching terms safely without mutating plain text', () => {
  const text = 'Cheque dishonour under Section 138 read with <script>alert(1)</script>.';
  const segments = splitExcerptSegments(text, ['cheque', '138', 'a']);
  assert.deepEqual(
    segments.map((s) => ({ text: s.text, highlighted: s.highlighted })),
    [
      { text: 'Cheque', highlighted: true },
      { text: ' dishonour under Section ', highlighted: false },
      { text: '138', highlighted: true },
      { text: ' read with <script>alert(1)</script>.', highlighted: false },
    ]
  );
  assert.equal(segments.map((s) => s.text).join(''), text);
});

