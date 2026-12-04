import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  Download,
  RefreshCw,
  XCircle,
  AlertCircle,
  Briefcase,
} from 'lucide-react';
import { useCourtAuth } from '../../../contexts/CourtAuthContext';
import { useCases } from '../../../contexts/CasesContext';
import { PERMISSIONS } from '../../../types/court';
import { fetchJudicialAnalytics, JudicialAnalyticsPayload } from '../../../services/analyticsService';
import { JudicialAnalyticsBoard } from '../../shared/JudicialAnalyticsBoard';

const HearingSuccessRate = () => {
  const { hasPermission, courtUser } = useCourtAuth();
  const { cases: firestoreCases, loading: casesLoading } = useCases();
  const [analytics, setAnalytics] = useState<JudicialAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!hasPermission(PERMISSIONS.ANALYTICS_VIEW)) return;
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchJudicialAnalytics();
      setAnalytics(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load judicial analytics.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [hasPermission]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const disposedFirestoreCount = firestoreCases.filter((c) => c.status === 'disposed').length;
  const activeFirestoreCount = firestoreCases.filter(
    (c) => !['disposed', 'dismissed', 'withdrawn'].includes(c.status)
  ).length;

  const downloadReport = () => {
    if (!analytics) return;
    const { overview, outcomes, dataQuality } = analytics;
    const ds = dataQuality.dataScience;
    const corpus = overview.historicalCorpus;

    const report = [
      'NYAYSATHI JUDICIAL INTELLIGENCE & ANALYTICS REPORT',
      `Prepared For: ${courtUser?.name || 'Court Portal User'}`,
      `Schema Version: ${analytics.schemaVersion}`,
      `Generated At: ${analytics.generatedAt}`,
      '',
      'VALIDATED DATASET SUMMARY',
      `- Historical Appellate Corpus (corpus.sqlite): ${corpus?.totalIndexedDocs ?? 'N/A'} unique cases (${corpus?.explicitDateDocs ?? 'N/A'} dated ${corpus?.yearRange?.min ?? ''}-${corpus?.yearRange?.max ?? ''})`,
      `- Sentencing Reference Records (Indian_Court_Sentences_500.csv): ${overview.sentencingDatasetRecords} across ${overview.sentencingOffenseCategories} offense types`,
      `- Unique IPC Statutory Sections (fir-ipc_dataset.csv): ${overview.ipcStatutorySectionsCount}`,
      `- Landmark Supreme Court Cases (src/data/cases.json): ${overview.landmarkCasesCount}`,
      '',
      'SENTENCING BREAKDOWN',
      ...outcomes.sentencingBreakdown.sentenceTypes.map(
        (s) => `- ${s.sentenceType}: ${s.count} (${s.percentage}%)`
      ),
      '',
      'DATA SCIENCE & ML BENCHMARK TELEMETRY',
      ds?.retrievalBenchmark?.available
        ? `- Historical Retrieval (BM25 + Provision): P@5=${ds.retrievalBenchmark.bm25WithProvision?.precisionAt5Pct}%, Recall@10=${ds.retrievalBenchmark.bm25WithProvision?.recallAt10Pct}%, MRR@10=${ds.retrievalBenchmark.bm25WithProvision?.mrrAt10}, nDCG@10=${ds.retrievalBenchmark.bm25WithProvision?.ndcgAt10}`
        : '- Retrieval benchmark unavailable',
      ds?.mlOutcomeEvaluation?.available
        ? `- Outcome Classifier Research Evaluation (v2): Test Accuracy=${ds.mlOutcomeEvaluation.testMetrics?.accuracyPct}% (Majority Baseline=${ds.mlOutcomeEvaluation.testMetrics?.majorityBaselinePct}%), Macro F1=${ds.mlOutcomeEvaluation.testMetrics?.macroF1Pct}%, ROC-AUC=${ds.mlOutcomeEvaluation.testMetrics?.rocAucOvrMacro} [RESEARCH ONLY]`
        : '- ML evaluation unavailable',
      '',
      'NJDG INTEGRATION STATUS',
      `- ${overview.njdgStatus?.statusLabel ?? 'Not Connected'} (${overview.njdgStatus?.officialPortalUrl ?? 'https://njdg.ecourts.gov.in/njdg_v3/'})`,
      '',
      'LIVE FIRESTORE COURT CASES',
      `- Total Synced Cases: ${firestoreCases.length}`,
      `- Active Cases: ${activeFirestoreCount}`,
      `- Disposed Cases: ${disposedFirestoreCount}`,
      '',
      'LIMITATIONS',
      analytics.overview.coverageNote,
    ].join('\n');

    const blob = new Blob([report], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `judicial-intelligence-report-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!hasPermission(PERMISSIONS.ANALYTICS_VIEW)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center max-w-md">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-serif font-bold text-slate-900 mb-2">Access Denied</h2>
          <p className="text-slate-600">You don&apos;t have permission to view analytics.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* NyaySathi Court Portal Header Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 rounded-3xl shadow-xl border border-slate-800 p-7 sm:p-8 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-amber-500/15 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -ml-16 -mb-16 pointer-events-none" />

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 relative z-10">
            <div>
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/15 text-amber-300 text-xs font-semibold mb-3">
                NyaySathi Court Portal · Data Science &amp; Legal Analytics
              </div>
              <h1 className="text-2xl sm:text-4xl font-serif font-bold text-white flex items-center gap-3 tracking-tight">
                <div className="p-2.5 rounded-2xl bg-white/10 border border-white/15 text-amber-400 shrink-0">
                  <BarChart3 className="w-7 h-7" />
                </div>
                Judicial Intelligence &amp; Analytics
              </h1>
              <p className="text-slate-300 mt-2 text-sm sm:text-base max-w-3xl font-light leading-relaxed">
                Explore historical appellate trends, statutory IPC sentencing matrices, NLP &amp; ML research benchmarks, and NJDG data provenance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={loadAnalytics}
                disabled={loading}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-semibold transition-all flex items-center gap-2 border border-white/20 backdrop-blur-sm disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {hasPermission(PERMISSIONS.REPORTS_GENERATE) && analytics && (
                <button
                  type="button"
                  onClick={downloadReport}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-amber-500/20 flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Export Summary
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Live Firestore Court Docket Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-700 shrink-0">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Live Firestore Court Docket</h2>
                <p className="text-xs text-slate-500">
                  Synced case records from NyaySathi&apos;s Court Portal (kept separate from historical datasets and NJDG)
                </p>
              </div>
            </div>
            {casesLoading ? (
              <span className="text-xs text-slate-500 font-medium">Syncing Firestore docket...</span>
            ) : firestoreCases.length === 0 ? (
              <span className="text-xs text-slate-600 bg-slate-100 px-3.5 py-1.5 rounded-xl font-medium">
                No court cases currently stored in Firestore
              </span>
            ) : (
              <div className="flex flex-wrap gap-2.5 text-xs font-bold">
                <span className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white">
                  Total Cases: {firestoreCases.length}
                </span>
                <span className="px-3.5 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                  Active: {activeFirestoreCount}
                </span>
                <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 border border-slate-200">
                  Disposed: {disposedFirestoreCount}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Unified Judicial Intelligence Dashboard */}
        {loading ? (
          <div className="bg-white rounded-2xl shadow-sm p-14 text-center border border-slate-200">
            <div className="animate-spin rounded-full h-10 w-10 border-4 border-slate-200 border-t-amber-500 mx-auto mb-3"></div>
            <p className="text-slate-600 text-sm font-medium">Loading validated judicial analytics...</p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl shadow-sm p-8 border border-red-200 flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900">Unable to Load Analytics</h3>
              <p className="text-sm text-slate-600 mt-1">{error}</p>
              <button
                type="button"
                onClick={loadAnalytics}
                className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
              >
                Retry
              </button>
            </div>
          </div>
        ) : analytics ? (
          <JudicialAnalyticsBoard
            data={analytics}
            variant="court"
            liveCourtCaseCount={firestoreCases.length}
          />
        ) : null}
      </div>
    </div>
  );
};

export default HearingSuccessRate;
