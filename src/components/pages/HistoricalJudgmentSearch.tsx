import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  FileSearch,
  Filter,
  Gavel,
  Info,
  Landmark,
  Loader2,
  Lock,
  Scale,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { env } from '../../config/env';
import {
  HistoricalCaseResult,
  HistoricalCourtProvenance,
  HistoricalRetrievalError,
  HistoricalSearchFilters,
  HistoricalSearchResponse,
  isHistoricalSearchConfigured,
  queryHistoricalJudgments,
} from '../../services/historicalRetrievalService';
import { HighlightedExcerpt } from '../shared/HighlightedExcerpt';

const DEFAULT_DISCLAIMER =
  'These are historical judgments retrieved by textual and legal-provision similarity. ' +
  'Similarity does not establish legal applicability, precedent status, or the likely outcome of ' +
  'another case. Verify the original judgment and consult a qualified legal professional.';

const SAMPLE_QUERIES = [
  'Dishonour of cheque under Section 138 Negotiable Instruments Act',
  'Anticipatory bail under Section 438 CrPC and Section 420 IPC cheating',
  'Writ petition under Article 226 violation of principles of natural justice',
  'Motor accident compensation multiplier loss of dependency',
];

const PROVENANCE_OPTIONS: HistoricalCourtProvenance[] = [
  'Verified Supreme Court',
  'Verified other court',
  'Court unclear',
  'Insufficient source evidence',
];

function provenanceBadgeClass(provenance: string): string {
  if (provenance === 'Verified Supreme Court') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (provenance === 'Verified other court') {
    return 'bg-blue-50 text-blue-800 border-blue-200';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

function outcomeBadgeClass(outcome: string): string {
  if (outcome === 'Accepted') return 'bg-emerald-100 text-emerald-800';
  if (outcome === 'Rejected') return 'bg-rose-100 text-rose-800';
  return 'bg-slate-200 text-slate-700';
}

function collectProvisions(lp: HistoricalCaseResult['legal_provisions']): string[] {
  const tags: string[] = [];
  lp.ipc_sections.forEach((s) => tags.push(`IPC § ${s}`));
  lp.crpc_sections.forEach((s) => tags.push(`CrPC § ${s}`));
  lp.articles.forEach((a) => tags.push(`Art. ${a}`));
  lp.acts.forEach((act) => tags.push(act));
  return tags;
}

export const HistoricalJudgmentSearch: React.FC = () => {
  const { currentUser, loading: authLoading } = useAuth();
  const configured = useMemo(
    () => isHistoricalSearchConfigured(env.historicalSearchEnabled, env.historicalRetrievalUrl),
    []
  );

  const [queryText, setQueryText] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [caseCategory, setCaseCategory] = useState<'' | 'civil' | 'criminal'>('');
  const [ipcSection, setIpcSection] = useState('');
  const [article, setArticle] = useState('');
  const [actName, setActName] = useState('');
  const [courtProvenance, setCourtProvenance] = useState<'' | HistoricalCourtProvenance>('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<HistoricalSearchResponse | null>(null);
  const [results, setResults] = useState<HistoricalCaseResult[]>([]);

  const activeFilterCount = useMemo(() => {
    return [caseCategory, ipcSection, article, actName, courtProvenance, yearFrom, yearTo].filter(
      (v) => v.trim() !== ''
    ).length;
  }, [caseCategory, ipcSection, article, actName, courtProvenance, yearFrom, yearTo]);

  const buildFilters = (): HistoricalSearchFilters | undefined => {
    const filters: HistoricalSearchFilters = {};
    if (caseCategory) filters.case_category = caseCategory;
    if (ipcSection.trim()) filters.ipc_section = ipcSection.trim();
    if (article.trim()) filters.article = article.trim();
    if (actName.trim()) filters.act_name = actName.trim();
    if (courtProvenance) filters.court_provenance = courtProvenance;
    if (yearFrom.trim()) {
      const parsed = Number(yearFrom);
      if (Number.isInteger(parsed) && parsed >= 1947 && parsed <= 2030) {
        filters.year_from = parsed;
      }
    }
    if (yearTo.trim()) {
      const parsed = Number(yearTo);
      if (Number.isInteger(parsed) && parsed >= 1947 && parsed <= 2030) {
        filters.year_to = parsed;
      }
    }
    return Object.keys(filters).length > 0 ? filters : undefined;
  };

  const resetFilters = () => {
    setCaseCategory('');
    setIpcSection('');
    setArticle('');
    setActName('');
    setCourtProvenance('');
    setYearFrom('');
    setYearTo('');
  };

  const executeSearch = async (overrideQuery?: string, offset = 0) => {
    const effectiveQuery = (overrideQuery ?? queryText).trim();
    if (!configured) return;

    if (!currentUser) {
      setError('Sign in with your NyaySathi account to search historical judgments.');
      return;
    }

    if (effectiveQuery.length < 2) {
      setError('Enter at least 2 characters describing the legal issue, facts, or statutory provision.');
      return;
    }

    if (yearFrom.trim() && yearTo.trim() && Number(yearFrom) > Number(yearTo)) {
      setError('Start year cannot be greater than end year.');
      return;
    }

    setError(null);
    if (offset === 0) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      const data = await queryHistoricalJudgments(
        {
          query: effectiveQuery,
          top_k: 10,
          offset,
          mode: 'bm25_prov',
          filters: buildFilters(),
        },
        {
          enabled: env.historicalSearchEnabled,
          baseUrl: env.historicalRetrievalUrl,
          getIdToken: () => currentUser.getIdToken(),
        }
      );

      setResponse(data);
      if (offset === 0) {
        setResults(data.results);
      } else {
        setResults((prev) => {
          const seen = new Set(prev.map((item) => item.doc_id));
          const merged = [...prev];
          for (const item of data.results) {
            if (!seen.has(item.doc_id)) {
              seen.add(item.doc_id);
              merged.push(item);
            }
          }
          return merged;
        });
      }
    } catch (err: unknown) {
      if (offset === 0) {
        setResponse(null);
        setResults([]);
      }
      if (err instanceof HistoricalRetrievalError) {
        setError(err.message);
      } else {
        setError('Unable to complete historical judgment search.');
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(undefined, 0);
  };

  const handleSampleClick = (sample: string) => {
    setQueryText(sample);
    if (configured && currentUser) {
      void executeSearch(sample, 0);
    }
  };

  return (
    <div className="space-y-6">
      {/* Legal Research Disclaimer */}
      <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <Scale className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 leading-relaxed">
          <span className="font-bold uppercase tracking-wide block mb-0.5">
            Historical Retrieval Notice (Non-Predictive)
          </span>
          {response?.disclaimer ?? DEFAULT_DISCLAIMER}
        </div>
      </div>

      {/* Unconfigured Banner */}
      {!configured && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex items-start gap-3">
          <Info className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-700 space-y-1">
            <p className="font-semibold text-slate-900">Historical Judgment Search is not enabled in this environment.</p>
            <p className="text-xs text-slate-600">
              To connect this feature, deploy the standalone FastAPI retrieval service and configure{' '}
              <code className="bg-slate-200/70 px-1.5 py-0.5 rounded">VITE_ENABLE_HISTORICAL_SEARCH=true</code> and{' '}
              <code className="bg-slate-200/70 px-1.5 py-0.5 rounded">VITE_HISTORICAL_RETRIEVAL_API_URL</code>.
            </p>
          </div>
        </div>
      )}

      {/* Auth Gate Notice */}
      {configured && !authLoading && !currentUser && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 flex items-start gap-3">
          <Lock className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div className="text-sm text-blue-900">
            <p className="font-semibold">Sign in required</p>
            <p className="text-xs text-blue-700 mt-0.5">
              Please sign in to your Citizen or Court Portal account to query indexed Jud-IPL historical judgments.
            </p>
          </div>
        </div>
      )}

      {/* Search Bar & Filters */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              disabled={!configured || loading}
              placeholder="Describe facts, legal issues, or provisions (e.g., Section 138 cheque dishonour, Article 226 natural justice)..."
              className="w-full pl-12 pr-10 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-slate-900/15 focus:bg-white transition-all text-slate-800 disabled:opacity-60"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search query"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`px-4 py-3.5 rounded-xl border font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
              showFilters || activeFilterCount > 0
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <button
            type="submit"
            disabled={!configured || !currentUser || loading}
            className="px-6 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
            {loading ? 'Searching...' : 'Search Judgments'}
          </button>
        </div>

        {/* Example Query Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Try:
          </span>
          {SAMPLE_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={!configured || loading}
              onClick={() => handleSampleClick(sample)}
              className="text-xs px-3 py-1.5 rounded-full bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-900 border border-slate-200 hover:border-amber-200 transition-colors disabled:opacity-50 text-left"
            >
              {sample}
            </button>
          ))}
        </div>

        {/* Filter Controls */}
        {showFilters && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Case Category</label>
                <select
                  value={caseCategory}
                  onChange={(e) => setCaseCategory(e.target.value as '' | 'civil' | 'criminal')}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                >
                  <option value="">All Categories</option>
                  <option value="criminal">Criminal</option>
                  <option value="civil">Civil</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Court Provenance</label>
                <select
                  value={courtProvenance}
                  onChange={(e) => setCourtProvenance(e.target.value as '' | HistoricalCourtProvenance)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                >
                  <option value="">All Provenance Tiers</option>
                  {PROVENANCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">IPC Section</label>
                <input
                  type="text"
                  value={ipcSection}
                  onChange={(e) => setIpcSection(e.target.value)}
                  placeholder="e.g. 420, 302"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Constitutional Article</label>
                <input
                  type="text"
                  value={article}
                  onChange={(e) => setArticle(e.target.value)}
                  placeholder="e.g. 226, 21"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Act Name</label>
                <input
                  type="text"
                  value={actName}
                  onChange={(e) => setActName(e.target.value)}
                  placeholder="e.g. Negotiable Instruments Act"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Year From</label>
                <input
                  type="number"
                  min={1947}
                  max={2030}
                  value={yearFrom}
                  onChange={(e) => setYearFrom(e.target.value)}
                  placeholder="1950"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Year To</label>
                <input
                  type="number"
                  min={1947}
                  max={2030}
                  value={yearTo}
                  onChange={(e) => setYearTo(e.target.value)}
                  placeholder="2024"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Clear all filters
                </button>
              </div>
            )}
          </div>
        )}
      </form>

      {/* Error State (Zero fabricated results) */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="text-sm text-red-800">
            <p className="font-semibold">Search could not be completed</p>
            <p className="text-xs mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Results Header */}
      {response && !error && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-b border-slate-100 pb-3">
          <span>
            Showing <strong className="text-slate-900">{results.length}</strong> of{' '}
            <strong className="text-slate-900">{response.total_matches.toLocaleString()}</strong> matched judgments (
            {response.total_indexed_docs.toLocaleString()} indexed records)
          </span>
          <span className="text-slate-500">
            Ranking: <code className="bg-slate-100 px-1.5 py-0.5 rounded">{response.ranking_mode}</code> ·{' '}
            {response.latency_ms} ms
          </span>
        </div>
      )}

      {/* Empty State */}
      {response && !loading && results.length === 0 && !error && (
        <div className="text-center py-12 px-6 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
          <FileSearch className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-800 font-semibold">No matching historical judgments found</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Try removing strict statutory or year filters, or rephrase using statutory section numbers or factual keywords.
          </p>
        </div>
      )}

      {/* Results List */}
      {results.length > 0 && (
        <div className="space-y-5">
          {results.map((item) => {
            const provisions = collectProvisions(item.legal_provisions);
            const highlightTerms = [
              ...(response?.parsed_terms ?? []),
              ...(item.explanation?.shared_terms ?? []),
            ];

            return (
              <article
                key={item.doc_id}
                className="p-6 rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-md transition-shadow space-y-4"
              >
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-semibold">
                        #{item.rank}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-medium flex items-center gap-1 ${provenanceBadgeClass(
                          item.court_provenance
                        )}`}
                      >
                        <Landmark className="w-3 h-3" />
                        {item.court_provenance}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium capitalize">
                        {item.case_category}
                        {item.case_type && item.case_type !== 'unknown' ? ` · ${item.case_type}` : ''}
                      </span>
                    </div>

                    <h3 className="text-lg font-serif font-bold text-slate-900 leading-snug">
                      {item.title}
                    </h3>

                    {item.title_source !== 'party_caption' && (
                      <p className="text-[11px] text-slate-500">
                        Header source: {item.title_source.replace(/_/g, ' ')} (no explicit party caption detected in text head)
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${outcomeBadgeClass(
                        item.historical_outcome
                      )}`}
                      title={item.historical_outcome_note}
                    >
                      Historical Disposition: {item.historical_outcome}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      Similarity Score: {item.relevance_score.toFixed(3)}
                    </span>
                  </div>
                </div>

                {/* Metadata Row */}
                <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                    <Landmark className="w-3.5 h-3.5 text-amber-600" />
                    {item.court}
                  </span>
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                    <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
                    {item.judgment_date ? item.judgment_date : 'Judgment date not verified'}
                  </span>
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                    <Gavel className="w-3.5 h-3.5 text-amber-600" />
                    {item.citations.length > 0 ? item.citations.slice(0, 3).join(' · ') : 'No citation extracted'}
                  </span>
                </div>

                {/* Extracted Legal Provisions */}
                {provisions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {provisions.slice(0, 8).map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-100 font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                    {provisions.length > 8 && (
                      <span className="text-[11px] px-2 py-0.5 text-slate-500">
                        +{provisions.length - 8} more provisions
                      </span>
                    )}
                  </div>
                )}

                {/* Traceable Verbatim Excerpts */}
                {item.matching_excerpts.length > 0 && (
                  <div className="space-y-2">
                    {item.matching_excerpts.map((ex, idx) => (
                      <div
                        key={idx}
                        className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-3.5 text-sm text-slate-700 leading-relaxed"
                      >
                        <div className="text-[11px] font-medium text-slate-400 mb-1 flex items-center justify-between">
                          <span>Verbatim excerpt ({ex.source_field})</span>
                          <span>
                            chars {ex.char_start}–{ex.char_end}
                          </span>
                        </div>
                        <HighlightedExcerpt text={ex.excerpt} terms={highlightTerms} />
                      </div>
                    ))}
                  </div>
                )}

                {/* Retrieval Explanation & Source Attribution */}
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
                  <div className="space-y-0.5">
                    {item.explanation.reasons.length > 0 && (
                      <p className="text-slate-600">{item.explanation.reasons.join(' · ')}</p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      Signals — BM25: {item.explanation.ranking_signals.bm25_component.toFixed(3)} · Provisions:{' '}
                      {item.explanation.ranking_signals.provision_component.toFixed(3)}
                    </p>
                  </div>
                  <div className="text-[11px] text-slate-500 shrink-0">
                    {item.source_url ? (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 hover:underline font-medium"
                      >
                        View external judgment
                      </a>
                    ) : (
                      <span>
                        {item.source_attribution.source_url_status || 'Original URL unavailable in Jud-IPL dataset'} ·{' '}
                        {item.case_id}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {/* Pagination */}
          {response?.has_more && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void executeSearch(undefined, results.length)}
                className="px-6 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading more...
                  </>
                ) : (
                  <>Load more historical judgments</>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

