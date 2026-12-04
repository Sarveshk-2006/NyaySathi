import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  ZAxis,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  BrainCircuit,
  FileSearch,
  FlaskConical,
  Sigma,
  Sparkles,
} from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../../services/analyticsService';

interface DataScienceInsightsSectionProps {
  data: JudicialAnalyticsPayload;
}

export const DataScienceInsightsSection: React.FC<DataScienceInsightsSectionProps> = ({ data }) => {
  const ds = data.dataQuality.dataScience;
  const dedupChartData = useMemo(() => {
    if (!ds) return [];
    return ds.eda.deduplicationStages.map((s) => ({
      ...s,
      shortName: s.dataset.includes('Jud-IPL')
        ? 'Jud-IPL Corpus'
        : s.dataset.includes('Sentences')
          ? 'Sentencing 500'
          : 'FIR-IPC',
    }));
  }, [ds]);

  if (!ds) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-sm text-slate-600">
        Data science summary telemetry is not present in this analytics payload.
      </div>
    );
  }

  const { eda, statisticalAnalysis, nlpInsights, retrievalBenchmark, mlOutcomeEvaluation } = ds;
  const fineStats = statisticalAnalysis.fineSummary;
  const durStats = statisticalAnalysis.durationProxyStats;
  const corr = statisticalAnalysis.fineDurationCorrelation;

  const scatterData = (data.caseTypes.sentencingOffenses || [])
    .filter((o) => o.durationYearsApprox != null && o.medianFineInr !== null)
    .map((o) => ({
      caseType: o.caseType,
      ipcSection: o.ipcSection,
      years: o.durationYearsApprox as number,
      fineInr: o.medianFineInr as number,
      count: o.count,
    }));

  const mlComparisonData = mlOutcomeEvaluation.available
    ? [
        {
          metric: 'Test Accuracy (%)',
          LinearSVC_v2: mlOutcomeEvaluation.testMetrics?.accuracyPct ?? 0,
          MajorityBaseline: mlOutcomeEvaluation.testMetrics?.majorityBaselinePct ?? 0,
        },
        {
          metric: 'Macro F1 (%)',
          LinearSVC_v2: mlOutcomeEvaluation.testMetrics?.macroF1Pct ?? 0,
          MajorityBaseline: mlOutcomeEvaluation.testMetrics?.majorityMacroF1Pct ?? 0,
        },
        {
          metric: 'ROC-AUC × 100',
          LinearSVC_v2: Number(((mlOutcomeEvaluation.testMetrics?.rocAucOvrMacro ?? 0) * 100).toFixed(2)),
          MajorityBaseline: 50,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* 1. Exploratory Data Analysis (EDA) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0 shadow-sm">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-lg font-serif font-bold text-slate-900">
              1. Exploratory Data Analysis (EDA) — Cleaning &amp; Missingness
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Every raw file undergoes schema validation, duplicate removal, and null-semantics tracking before analysis—missing values are surfaced transparently rather than imputed.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
              Raw vs. Clean Record Retention
            </h5>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dedupChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="shortName" tick={{ fontSize: 12, fill: '#334155', fontWeight: 500 }} />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                  />
                  <Tooltip
                    formatter={(value: number) => value.toLocaleString('en-IN')}
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.dataset ?? ''}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="rawRows" name="Raw Rows" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="cleanRows" name="Clean Unique Records" fill="#0f172a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 mt-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
              {eda.deduplicationStages.map((s) => (
                <p key={s.dataset} className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-900">{s.dataset}:</strong> {s.note}
                </p>
              ))}
            </div>
          </div>

          <div>
            <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
              Verified Missing-Value Profile Across Sources
            </h5>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-white uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Dataset / Field</th>
                    <th className="py-2.5 px-3">Missing</th>
                    <th className="py-2.5 px-3">Analytical Handling</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eda.missingnessProfile.map((m) => (
                    <tr key={`${m.dataset}-${m.field}`} className="hover:bg-amber-50/40">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{m.field}</div>
                        <div className="text-[11px] text-slate-500">{m.dataset}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-bold text-amber-800">
                        {m.missingCount.toLocaleString('en-IN')} ({m.missingPct}%)
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Statistical Analysis */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500 text-white shrink-0 shadow-sm">
            <Sigma className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-lg font-serif font-bold text-slate-900">
              2. Statistical Analysis — Spread, IQR Outliers &amp; Correlation
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Measures central tendency and dispersion (Median, IQR, Mean, SD), tests fine extremes against Tukey&apos;s{' '}
              <code>Q3 + 1.5 × IQR</code> fence, and evaluates rank correlation between statutory fines and imprisonment terms.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3.5">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="font-bold text-slate-900 text-sm">
                Statutory Fine Spread (n = {fineStats.recordsWithFine} fined rows)
              </div>
              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div>Mean: <strong className="text-slate-900">₹{fineStats.meanInr?.toLocaleString('en-IN')}</strong></div>
                <div>Std Dev: <strong className="text-slate-900">₹{fineStats.stdInr?.toLocaleString('en-IN')}</strong></div>
                <div>Median (Q2): <strong className="text-slate-900">₹{fineStats.medianInr?.toLocaleString('en-IN')}</strong></div>
                <div>IQR (Q1–Q3): <strong className="text-slate-900">₹{fineStats.q1Inr?.toLocaleString('en-IN')}–₹{fineStats.q3Inr?.toLocaleString('en-IN')}</strong></div>
                <div>Min–Max: <strong className="text-slate-900">₹{fineStats.minInr?.toLocaleString('en-IN')}–₹{fineStats.maxInr?.toLocaleString('en-IN')}</strong></div>
                <div>IQR Fence: <strong className="text-slate-900">₹{fineStats.iqrUpperFenceInr?.toLocaleString('en-IN')}</strong> ({fineStats.extremeOutlierCount ?? 0} outliers)</div>
              </div>
            </div>

            {durStats && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-bold text-slate-900 text-sm">
                  Punishment Duration Proxy (n = {durStats.validCount} rows)
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div>Mean Proxy: <strong className="text-slate-900">{durStats.meanYears} yrs</strong></div>
                  <div>Median Proxy: <strong className="text-slate-900">{durStats.medianYears} yrs</strong></div>
                  <div>Q1–Q3: <strong className="text-slate-900">{durStats.q1Years}–{durStats.q3Years} yrs</strong></div>
                  <div>Upper Tail (Life/Death): <strong className="text-slate-900">{durStats.lifeDeathCount} rows</strong></div>
                </div>
              </div>
            )}

            {corr && (
              <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 space-y-1.5 text-xs">
                <div className="font-bold text-slate-900 text-sm">
                  Fine vs. Duration Correlation (n = {corr.pairedRecords} paired)
                </div>
                <div className="flex flex-wrap gap-4 text-slate-900 font-semibold">
                  <span>Spearman &rho; = <strong className="text-amber-700">{corr.spearmanRho}</strong></span>
                  <span>Pearson r = <strong>{corr.pearsonR}</strong></span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{corr.methodologyNote}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
              Offense Statutory Fine vs. Term Upper Bound (Spearman &rho; = {corr?.spearmanRho})
            </h5>
            <div className="h-72 border border-slate-200/80 rounded-2xl p-3 bg-slate-50/50">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 12, right: 20, bottom: 16, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    dataKey="years"
                    name="Max Term Proxy (Years)"
                    unit=" yr"
                    domain={[0, 16]}
                    tick={{ fontSize: 12, fill: '#475569' }}
                  />
                  <YAxis
                    type="number"
                    dataKey="fineInr"
                    name="Median Fine"
                    tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                    tick={{ fontSize: 12, fill: '#475569' }}
                  />
                  <ZAxis type="number" dataKey="count" range={[70, 220]} name="Records" />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    formatter={(val: number, name: string) =>
                      name === 'Median Fine' ? `₹${val.toLocaleString('en-IN')}` : val
                    }
                    labelFormatter={(_label, payload) => {
                      const p = payload?.[0]?.payload;
                      return p ? `${p.caseType} (${p.ipcSection})` : '';
                    }}
                  />
                  <Scatter name="Offense Categories (Paired)" data={scatterData} fill="#d97706" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Natural Language Processing (NLP) */}
      {nlpInsights.available && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0 shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-lg font-serif font-bold text-slate-900">
                3. Natural Language Processing (NLP) — Legal Vocabulary &amp; Provision Indexing
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Tokenizes judgments into an{' '}
                <strong>{nlpInsights.vocabularySize?.toLocaleString('en-IN')}-term</strong> unigram+bigram BM25 matrix (
                <strong>{nlpInsights.bm25NonZeroEntries?.toLocaleString('en-IN')}</strong> non-zero entries) paired with{' '}
                <strong>{nlpInsights.provisionTokensCount?.toLocaleString('en-IN')}</strong> regex-extracted statutory tokens across{' '}
                {nlpInsights.indexedDocuments?.toLocaleString('en-IN')} judgments.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
                Top Substantive Legal Bigrams by Document Frequency
              </h5>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(nlpInsights.topLegalBigrams || []).slice(0, 12)}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 12, fill: '#64748b' }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                    />
                    <YAxis
                      type="category"
                      dataKey="term"
                      width={160}
                      tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 500 }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string, item: { payload?: { bm25Idf?: number; docPct?: number } }) => [
                        `${value.toLocaleString('en-IN')} docs (${item?.payload?.docPct ?? 0}%, IDF=${item?.payload?.bm25Idf ?? 0})`,
                        'Corpus Frequency',
                      ]}
                    />
                    <Bar dataKey="docCount" name="Documents" fill="#0f172a" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-3.5 text-xs sm:text-sm">
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                <div className="font-bold text-slate-900">Why Legal Bigrams Matter</div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Ablation testing showed removing bigrams drops retrieval Precision@5 from{' '}
                  <strong>98.33%</strong> to <strong>50.83%</strong> because Indian legal doctrines rely on multi-word terms like{' '}
                  <em>&ldquo;special leave&rdquo;</em>, <em>&ldquo;writ petition&rdquo;</em>, and <em>&ldquo;set aside&rdquo;</em>.
                </p>
              </div>
              {nlpInsights.firIpcWordStats && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">FIR-IPC Statutory Length (560 sections)</div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Median definition length: <strong>{nlpInsights.firIpcWordStats.median} words</strong> (Mean{' '}
                    {nlpInsights.firIpcWordStats.mean}, IQR {nlpInsights.firIpcWordStats.q1}–{nlpInsights.firIpcWordStats.q3}, max{' '}
                    {nlpInsights.firIpcWordStats.max} words).
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Historical Case Retrieval + 5. ML Outcome Research Evaluation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {retrievalBenchmark.available && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0">
                <FileSearch className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-lg font-serif font-bold text-slate-900">
                    4. Historical Case Retrieval
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-900 text-amber-400">
                    IR Ranking Task
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  BM25 + statutory provision match across {retrievalBenchmark.numQueries} graded queries ({retrievalBenchmark.totalJudgedPairs} pairs)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
              {[
                { label: 'P@5', val: `${retrievalBenchmark.bm25WithProvision?.precisionAt5Pct}%` },
                { label: 'Strict P@5', val: `${retrievalBenchmark.bm25WithProvision?.strictPrecisionAt5Pct}%` },
                { label: 'Recall@10', val: `${retrievalBenchmark.bm25WithProvision?.recallAt10Pct}%` },
                { label: 'MRR@10', val: `${retrievalBenchmark.bm25WithProvision?.mrrAt10}` },
                { label: 'nDCG@10', val: `${retrievalBenchmark.bm25WithProvision?.ndcgAt10}` },
              ].map((m) => (
                <div key={m.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500">{m.label}</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{m.val}</div>
                </div>
              ))}
            </div>

            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={retrievalBenchmark.byQueryCategory || []}
                  margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="precisionAt5Pct" name="Precision@5 (%)" fill="#0f172a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="recallAt10Pct" name="Recall@10 (%)" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Ranks relevant precedents with 100% Top-10 coverage ({retrievalBenchmark.bm25WithProvision?.meanLatencyMs} ms mean query latency). Kept strictly separate from outcome prediction.
            </p>
          </div>
        )}

        {mlOutcomeEvaluation.available && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500 text-white shrink-0">
                <BrainCircuit className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-lg font-serif font-bold text-slate-900">
                    5. ML Outcome Research Audit
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                    Research Only
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Calibrated LinearSVC v2 evaluated on n = {mlOutcomeEvaluation.datasetSplit?.test?.toLocaleString('en-IN')} held-out test cases
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 border-l-4 border-amber-500 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{mlOutcomeEvaluation.researchDisclaimer}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              {[
                { label: 'Test Accuracy', val: `${mlOutcomeEvaluation.testMetrics?.accuracyPct}%` },
                { label: 'Majority Baseline', val: `${mlOutcomeEvaluation.testMetrics?.majorityBaselinePct}%` },
                { label: 'Macro F1', val: `${mlOutcomeEvaluation.testMetrics?.macroF1Pct}%` },
                { label: 'ROC-AUC', val: `${mlOutcomeEvaluation.testMetrics?.rocAucOvrMacro}` },
              ].map((m) => (
                <div key={m.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500">{m.label}</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{m.val}</div>
                </div>
              ))}
            </div>

            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mlComparisonData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis domain={[0, 70]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="LinearSVC_v2" name="LinearSVC v2" fill="#d97706" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="MajorityBaseline" name="Majority Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {mlOutcomeEvaluation.v1LeakageLesson && (
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>Leakage Audit Lesson:</strong> Removing post-judgment verdict phrases from{' '}
                <code>case_info</code> lowered inflated v1 accuracy ({mlOutcomeEvaluation.v1LeakageLesson.v1AccuracyPct}%) to realistic baseline performance ({mlOutcomeEvaluation.testMetrics?.accuracyPct}%).
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
