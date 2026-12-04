import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  BookOpen,
  BrainCircuit,
  Database,
  Info,
  Landmark,
  Layers,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../services/analyticsService';
import { CourtTrendSection } from './analytics/CourtTrendSection';
import { IpcIntelligenceSection } from './analytics/IpcIntelligenceSection';
import { DataScienceInsightsSection } from './analytics/DataScienceInsightsSection';
import {
  DataProvenanceSection,
  NjdgReferenceSection,
} from './analytics/NjdgAndProvenanceSection';

const CHART_COLORS = ['#0f766e', '#1d4ed8', '#0284c7', '#334155', '#64748b'];
const OUTCOME_COLORS = ['#1d4ed8', '#0f766e', '#64748b', '#94a3b8'];

type CourtAnalyticsTab = 'overview' | 'trends' | 'ipc' | 'datascience' | 'njdg' | 'sources';

interface JudicialAnalyticsBoardProps {
  data: JudicialAnalyticsPayload;
  variant: 'court' | 'citizen';
  liveCourtCaseCount?: number;
}

export const JudicialAnalyticsBoard: React.FC<JudicialAnalyticsBoardProps> = ({
  data,
  variant,
  liveCourtCaseCount = 0,
}) => {
  const [activeTab, setActiveTab] = useState<CourtAnalyticsTab>('overview');

  const { overview, caseTypes, outcomes, trends, provenance } = data;
  const sentencing = outcomes.sentencingBreakdown;
  const appellate = outcomes.appellateCaseOutcomes;
  const corpus = overview.historicalCorpus;
  const corpusOutcomes = outcomes.corpusOutcomes;
  const provenanceDist = corpus?.courtProvenanceDistribution || caseTypes.corpusProvenance || [];

  const appellateCategoryData = (appellate.categoryOutcomeRates || []).map((item) => ({
    category: item.category,
    Accepted: item.outcomeRatesPct?.AcceptedPct ?? 0,
    Rejected: item.outcomeRatesPct?.RejectedPct ?? 0,
    Other: item.outcomeRatesPct?.OtherPct ?? 0,
    count: item.count,
  }));

  if (variant === 'citizen') {
    const topOffenses = caseTypes.sentencingOffenses.slice(0, 10);
    return (
      <div className="space-y-6">
        {/* Citizen Provenance Banner */}
        <div className="bg-white rounded-2xl border border-teal-200/80 shadow-sm p-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-teal-50 text-teal-700 shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Validated Judicial Data Coverage
                  </h3>
                  <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                    Schema v{data.schemaVersion}
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-1">{overview.coverageNote}</p>
              </div>
            </div>
            <div className="text-xs text-slate-500 shrink-0">
              Generated: {new Date(data.generatedAt).toLocaleDateString('en-IN')}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100">
            {provenance.datasetsEvaluated.map((ds) => (
              <div key={ds.id} className="bg-slate-50/80 rounded-xl p-3 border border-slate-200/70">
                <span className="text-xs font-semibold text-slate-700 block truncate">{ds.name}</span>
                <p className="text-lg font-bold text-slate-900 mt-1">
                  {ds.recordCount !== null ? ds.recordCount.toLocaleString('en-IN') : 'N/A'}{' '}
                  <span className="text-xs font-normal text-slate-500">records</span>
                </p>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{ds.scopeLimitation}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Citizen Summary Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-teal-700" />
              Statutory Sentence Distribution
            </h4>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Source: Indian_Court_Sentences_500.csv (n = {sentencing.totalRecords} records)
            </p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sentencing.sentenceTypes}
                    dataKey="count"
                    nameKey="sentenceType"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {sentencing.sentenceTypes.map((entry, idx) => (
                      <Cell key={entry.sentenceType} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {appellate.available && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
              <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-sky-700" />
                Appellate Judgment Outcomes (Jud-IPL)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Source: Jud-IPL corpus (n = {appellate.totalRecords?.toLocaleString('en-IN')} unique cases)
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={appellateCategoryData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#334155' }} />
                    <YAxis unit="%" tick={{ fontSize: 12, fill: '#64748b' }} domain={[0, 60]} />
                    <Tooltip formatter={(v: number) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Accepted" fill="#0f766e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Rejected" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Other" fill="#64748b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {/* Citizen Reference Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <h4 className="text-base font-bold text-slate-900 mb-1">
            Sample Offense &amp; Statutory Penalty Reference (Top 10)
          </h4>
          <p className="text-xs text-slate-500 mb-4">
            Source: Indian_Court_Sentences_500.csv (reflects statutory penalty structures)
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-y border-slate-200">
                <tr>
                  <th className="py-3 px-3">Offense Type</th>
                  <th className="py-3 px-3">IPC / Act</th>
                  <th className="py-3 px-3">Primary Sentence</th>
                  <th className="py-3 px-3">Median Fine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topOffenses.map((row) => (
                  <tr key={row.caseType} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{row.caseType}</td>
                    <td className="py-2.5 px-3 text-teal-800 font-medium">{row.ipcSection}</td>
                    <td className="py-2.5 px-3 text-slate-700">{row.primarySentenceType}</td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {row.medianFineInr !== null ? `₹${row.medianFineInr.toLocaleString('en-IN')}` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // COURT PORTAL — Full Phase 4A Judicial Intelligence & Data Science Dashboard
  const tabs: Array<{ id: CourtAnalyticsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'A. Judicial Overview', icon: Layers },
    { id: 'trends', label: 'B. Case Trends', icon: TrendingUp },
    { id: 'ipc', label: 'C. IPC & Sentencing', icon: Scale },
    { id: 'datascience', label: 'D. Data Science & ML', icon: BrainCircuit },
    { id: 'njdg', label: 'E. NJDG Reference', icon: Landmark },
    { id: 'sources', label: 'F. Sources & Audit', icon: ShieldCheck },
  ];

  const acceptedCorpusCount =
    corpusOutcomes?.outcomes.find((o) => o.label === 'Accepted')?.count ?? 17421;
  const rejectedCorpusCount =
    corpusOutcomes?.outcomes.find((o) => o.label === 'Rejected')?.count ?? 19556;

  return (
    <div className="space-y-6">
      {/* Institutional Section Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-2 flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-teal-300' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION A: Judicial Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Source-Attributed Dataset Overview Cards (No Invented KPIs) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold uppercase tracking-wide">Historical Corpus</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 font-semibold border border-blue-200">
                  Jud-IPL v2
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                {corpus?.totalIndexedDocs?.toLocaleString('en-IN') ?? '43,744'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Deduplicated judgments ({corpus?.explicitDateDocs?.toLocaleString('en-IN') ?? '22,252'} dated{' '}
                {corpus?.yearRange?.min ?? 1950}–{corpus?.yearRange?.max ?? 2010};{' '}
                {corpus?.undatedDocs?.toLocaleString('en-IN') ?? '21,492'} undated)
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold uppercase tracking-wide">Corpus Outcomes</span>
                <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                  corpus.sqlite
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                {acceptedCorpusCount.toLocaleString('en-IN')} / {rejectedCorpusCount.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Accepted vs. Rejected ({((acceptedCorpusCount / (corpus?.totalIndexedDocs || 43744)) * 100).toFixed(1)}% vs{' '}
                {((rejectedCorpusCount / (corpus?.totalIndexedDocs || 43744)) * 100).toFixed(1)}%; rest Other)
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold uppercase tracking-wide">Statutory IPC Sections</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  fir-ipc CSV
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                {overview.ipcStatutorySectionsCount}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Unique IPC provisions across {caseTypes.ipcChapters?.length ?? 12} chapters (2 duplicate keys removed)
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold uppercase tracking-wide">Sentencing Reference</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  Sentences 500
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                {overview.sentencingDatasetRecords} <span className="text-sm font-medium text-slate-500">records</span>
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {overview.sentencingOffenseCategories} offense types · {overview.landmarkCasesCount} landmark SC cases ({trends.landmarkJudgmentsTimeline.yearRange.min}–{trends.landmarkJudgmentsTimeline.yearRange.max})
              </p>
            </div>
          </div>

          {/* Primary Overview Charts: Court Provenance + Corpus Outcomes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <h4 className="text-base font-bold text-slate-900">
                Court Provenance Distribution (43,744 Indexed Judgments)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Source: Phase 3D.1 deterministic header verification (corpus.sqlite; 0 non-SC courts verified)
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={provenanceDist}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 20, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="provenance"
                      width={165}
                      tick={{ fontSize: 11, fill: '#1e293b' }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                        `${value.toLocaleString('en-IN')} (${item?.payload?.percentage ?? 0}%)`,
                        'Judgments',
                      ]}
                    />
                    <Bar dataKey="count" name="Judgments" fill="#0f172a" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <h4 className="text-base font-bold text-slate-900">
                Historical Outcome Proportions (43,744 Judgments)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Source: Jud-IPL deduplicated appellate outcomes (corpus.sqlite)
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={corpusOutcomes?.outcomes || []}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {(corpusOutcomes?.outcomes || []).map((entry, idx) => (
                        <Cell key={entry.label} fill={OUTCOME_COLORS[idx % OUTCOME_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number, name: string, item: { payload?: { percentage?: number } }) => [
                        `${value.toLocaleString('en-IN')} (${item?.payload?.percentage ?? 0}%)`,
                        name,
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Coverage & Honest NJDG Note */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 space-y-1">
                <p className="font-bold text-slate-900">Analytical Scope &amp; Non-Conflation Policy</p>
                <p>{overview.coverageNote}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('datascience')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold hover:bg-blue-800 transition-colors"
              >
                <BrainCircuit className="w-3.5 h-3.5" />
                Explore Data Science &amp; ML
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('njdg')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                NJDG Status
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'trends' && <CourtTrendSection data={data} />}
      {activeTab === 'ipc' && <IpcIntelligenceSection data={data} />}
      {activeTab === 'datascience' && <DataScienceInsightsSection data={data} />}
      {activeTab === 'njdg' && (
        <NjdgReferenceSection data={data} liveCourtCaseCount={liveCourtCaseCount} />
      )}
      {activeTab === 'sources' && <DataProvenanceSection data={data} />}
    </div>
  );
};
