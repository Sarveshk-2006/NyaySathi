/**
 * Dedicated typed HTTP client for the standalone Phase 3E Historical Judgment Retrieval Service.
 * Never hardcodes fallback URLs or fakes results when the service is unconfigured or unavailable.
 */

export type HistoricalCourtProvenance =
  | 'Verified Supreme Court'
  | 'Verified other court'
  | 'Court unclear'
  | 'Insufficient source evidence';

export interface HistoricalSearchFilters {
  case_category?: 'civil' | 'criminal';
  ipc_section?: string;
  article?: string;
  act_name?: string;
  court_provenance?: HistoricalCourtProvenance;
  year_from?: number;
  year_to?: number;
  historical_outcome?: 'Accepted' | 'Rejected' | 'Other';
}

export interface HistoricalSearchRequest {
  query: string;
  top_k?: number;
  offset?: number;
  mode?: 'bm25_prov' | 'bm25';
  filters?: HistoricalSearchFilters;
}

export interface MatchingExcerpt {
  excerpt: string;
  source_field: 'case_info' | 'judgement';
  char_start: number;
  char_end: number;
}

export interface HistoricalCaseResult {
  rank: number;
  doc_id: number;
  case_id: string;
  title: string;
  title_source: string;
  court: string;
  court_verified: boolean;
  court_provenance: string;
  judgment_date: string | null;
  judgment_year: number | null;
  case_category: string;
  case_type: string;
  legal_provisions: {
    ipc_sections: string[];
    crpc_sections: string[];
    articles: string[];
    sections: string[];
    acts: string[];
  };
  citations: string[];
  historical_outcome: string;
  historical_outcome_note: string;
  relevance_score: number;
  score_type: string;
  matching_excerpts: MatchingExcerpt[];
  explanation: {
    reasons: string[];
    shared_terms: string[];
    shared_provisions: string[];
    matched_case_category: boolean;
    ranking_signals: {
      mode: string;
      bm25_component: number;
      tfidf_component: number;
      provision_component: number;
      semantic_component: number;
    };
  };
  source_url: string | null;
  source_attribution: {
    dataset: string;
    case_identifier: string;
    source_url_status: string;
  };
}

export interface HistoricalSearchResponse {
  query: string;
  parsed_terms: string[];
  ranking_mode: string;
  total_indexed_docs: number;
  filtered_candidate_count: number;
  total_matches: number;
  offset: number;
  top_k: number;
  has_more: boolean;
  returned_count: number;
  latency_ms: number;
  disclaimer: string;
  results: HistoricalCaseResult[];
}

export type HistoricalErrorCode =
  | 'DISABLED'
  | 'UNAUTHENTICATED'
  | 'BAD_REQUEST'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'MALFORMED_RESPONSE';

export class HistoricalRetrievalError extends Error {
  readonly code: HistoricalErrorCode;
  readonly status?: number;

  constructor(code: HistoricalErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'HistoricalRetrievalError';
    this.code = code;
    this.status = status;
  }
}

export interface HistoricalClientOptions {
  baseUrl: string;
  enabled: boolean;
  getIdToken: () => Promise<string | null>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export const isHistoricalSearchConfigured = (enabled: boolean, baseUrl: string): boolean => {
  if (!enabled || !baseUrl.trim()) return false;
  try {
    const parsed = new URL(baseUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

function isValidSearchResponse(data: unknown): data is HistoricalSearchResponse {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.query === 'string' &&
    typeof obj.disclaimer === 'string' &&
    typeof obj.total_matches === 'number' &&
    typeof obj.has_more === 'boolean' &&
    Array.isArray(obj.results) &&
    obj.results.every(
      (r) =>
        r &&
        typeof r === 'object' &&
        typeof (r as Record<string, unknown>).case_id === 'string' &&
        typeof (r as Record<string, unknown>).title === 'string' &&
        Array.isArray((r as Record<string, unknown>).matching_excerpts)
    )
  );
}

export async function queryHistoricalJudgments(
  payload: HistoricalSearchRequest,
  options: HistoricalClientOptions
): Promise<HistoricalSearchResponse> {
  if (!isHistoricalSearchConfigured(options.enabled, options.baseUrl)) {
    throw new HistoricalRetrievalError(
      'DISABLED',
      'Historical judgment search is currently disabled or not configured.'
    );
  }

  const trimmedQuery = (payload.query || '').trim();
  if (trimmedQuery.length < 2) {
    throw new HistoricalRetrievalError(
      'BAD_REQUEST',
      'Enter at least 2 characters describing the legal issue or statute.'
    );
  }

  const token = await options.getIdToken();
  if (!token) {
    throw new HistoricalRetrievalError(
      'UNAUTHENTICATED',
      'Sign in with a valid NyaySathi session to search historical judgments.'
    );
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const normalizedUrl = options.baseUrl.replace(/\/+$/, '');

  let response: Response;
  try {
    response = await fetchImpl(`${normalizedUrl}/api/historical-cases/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: trimmedQuery,
        top_k: payload.top_k ?? 10,
        offset: payload.offset ?? 0,
        mode: payload.mode,
        filters: payload.filters,
      }),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new HistoricalRetrievalError(
        'TIMEOUT',
        'Historical search timed out. Please retry or narrow your filters.'
      );
    }
    throw new HistoricalRetrievalError(
      'SERVICE_UNAVAILABLE',
      'Unable to reach the Historical Judgment Search service right now.'
    );
  } finally {
    clearTimeout(timer);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const detail =
      body && typeof body === 'object' && typeof (body as Record<string, unknown>).detail === 'string'
        ? String((body as Record<string, unknown>).detail)
        : `Retrieval service returned HTTP ${response.status}.`;

    if (response.status === 401 || response.status === 403) {
      throw new HistoricalRetrievalError('UNAUTHENTICATED', detail, response.status);
    }
    if (response.status === 429) {
      throw new HistoricalRetrievalError('RATE_LIMITED', detail, response.status);
    }
    if (response.status === 400 || response.status === 422) {
      throw new HistoricalRetrievalError('BAD_REQUEST', detail, response.status);
    }
    throw new HistoricalRetrievalError('SERVICE_UNAVAILABLE', detail, response.status);
  }

  if (!isValidSearchResponse(body)) {
    throw new HistoricalRetrievalError(
      'MALFORMED_RESPONSE',
      'Received an unexpected response format from the historical retrieval service.'
    );
  }

  return body;
}

