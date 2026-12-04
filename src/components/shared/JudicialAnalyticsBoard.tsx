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
  Gavel,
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

// NyaySathi harmonized palette: Deep Navy, Amber Gold, Slate Steel, Soft Slate
const NYAY_COLORS = ['#0f172a', '#d97706', '#475569', '#0284c7', '#94a3b8'];
const OUTCOME_COLORS = ['#0f172a', '#d97706', '#64748b', '#cbd5e1'];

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
      <div className="space-y-8">
        {/* Citizen Provenance Banner (matched to PageContainer Card styling) */}
        <div className="bg-white rounded-2xl border-t-4 border-amber-500 border-x border-b border-slate-200 shadow-lg p-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0 shadow-sm">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-serif font-bold text-slate-900">
                    Validated Judicial Data Coverage
                  </h3>
                  <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    v{data.schemaVersion}
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-1">{overview.coverageNote}</p>
              </div>
            </div>
            <div className="text-xs text-slate-500 shrink-0 font-medium">
              Updated: {new Date(data.generatedAt).toLocaleDateString('en-IN')}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-100">
            {provenance.datasetsEvaluated.map((ds) => (
              <div
                key={ds.id}
                className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 hover:border-amber-300 transition-colors"
              >
                <span className="text-xs font-bold text-slate-700 block truncate">{ds.name}</span>
                <p className="text-2xl font-serif font-bold text-slate-900 mt-1.5">
                  {ds.recordCount !== null ? ds.recordCount.toLocaleString('en-IN') : 'N/A'}{' '}
                  <span className="text-xs font-sans font-normal text-slate-500">records</span>
                </p>
                <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{ds.scopeLimitation}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Citizen Summary Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-6">
            <h4 className="text-lg font-serif font-bold text-slate-900 flex items-center gap-2">
              <Scale className="w-5 h-5 text-amber-600" />
              Statutory Sentence Distribution
            </h4>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Reference breakdown across {sentencing.totalRecords} statutory offense templates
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
                    innerRadius={50}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {sentencing.sentenceTypes.map((entry, idx) => (
                      <Cell key={entry.sentenceType} fill={NYAY_COLORS[idx % NYAY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {appellate.available && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-6">
              <h4 className="text-lg font-serif font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-amber-600" />
                Appellate Judgment Outcomes
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Historical share by case category ({appellate.totalRecords?.toLocaleString('en-IN')} Jud-IPL cases)
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={appellateCategoryData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#334155' }} />
                    <YAxis unit="%" tick={{ fontSize: 12, fill: '#64748b' }} domain={[0, 60]} />
                    <Tooltip formatter={(v: number) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Accepted" fill="#d97706" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Rejected" fill="#0f172a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Other" fill="#64748b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {/* Citizen Reference Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-6">
          <h4 className="text-lg font-serif font-bold text-slate-900 mb-1">
            Common Offenses &amp; Statutory Penalty Reference
          </h4>
          <p className="text-xs text-slate-500 mb-4">
            Source: Indian_Court_Sentences_500.csv (educational statutory bracket reference)
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-900 text-white text-xs uppercase">
                <tr>
                  <th className="py-3 px-4 rounded-tl-lg">Offense Type</th>
                  <th className="py-3 px-4">IPC / Act</th>
                  <th className="py-3 px-4">Primary Sentence</th>
                  <th className="py-3 px-4 rounded-tr-lg">Median Fine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topOffenses.map((row) => (
                  <tr key={row.caseType} className="hover:bg-amber-50/40 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900">{row.caseType}</td>
                    <td className="py-3 px-4 text-amber-700 font-semibold">{row.ipcSection}</td>
                    <td className="py-3 px-4 text-slate-700">{row.primarySentenceType}</td>
                    <td className="py-3 px-4 text-slate-800 font-medium">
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
  const tabs: Array<{
    id: CourtAnalyticsTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Judicial Overview', subtitle: 'Corpus & outcomes', icon: Layers },
    { id: 'trends', label: 'Case Trends', subtitle: 'Interactive filters', icon: TrendingUp },
    { id: 'ipc', label: 'IPC & Sentencing', subtitle: 'Provisions & fines', icon: Scale },
    { id: 'datascience', label: 'Data Science & ML', subtitle: 'EDA, NLP & models', icon: BrainCircuit },
    { id: 'njdg', label: 'NJDG Reference', subtitle: 'Grid status', icon: Landmark },
    { id: 'sources', label: 'Sources & Audit', subtitle: 'Provenance', icon: ShieldCheck },
  ];

  const acceptedCorpusCount =
    corpusOutcomes?.outcomes.find((o) => o.label === 'Accepted')?.count ?? 17421;
  const rejectedCorpusCount =
    corpusOutcomes?.outcomes.find((o) => o.label === 'Rejected')?.count ?? 19556;
  const totalCorpusDocs = corpus?.totalIndexedDocs || 43744;

  return (
    <div className="space-y-6">
      {/* Harmonized Navy + Gold Tab Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-left transition-all ${
                isActive
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-700 hover:bg-amber-50/70 hover:text-slate-900'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 ${
                  isActive ? 'bg-amber-500/20 text-amber-400' : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">{tab.label}</div>
                <div
                  className={`text-[11px] truncate ${
                    isActive ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {tab.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* SECTION A: Judicial Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Source-Attributed Overview Cards (matching JudgeDashboard stat cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {[
              {
                label: 'Historical Corpus',
                badge: 'Jud-IPL v2',
                value: totalCorpusDocs.toLocaleString('en-IN'),
                sub: `${corpus?.explicitDateDocs?.toLocaleString('en-IN') ?? '22,252'} dated (${corpus?.yearRange?.min ?? 1950}–${corpus?.yearRange?.max ?? 2010}) · ${corpus?.undatedDocs?.toLocaleString('en-IN') ?? '21,492'} undated`,
                icon: Database,
                iconBg: 'bg-slate-900',
              },
              {
                label: 'Accepted vs Rejected',
                badge: '43,744 Cases',
                value: `${((acceptedCorpusCount / totalCorpusDocs) * 100).toFixed(1)}% / ${((rejectedCorpusCount / totalCorpusDocs) * 100).toFixed(1)}%`,
                sub: `${acceptedCorpusCount.toLocaleString('en-IN')} Accepted · ${rejectedCorpusCount.toLocaleString('en-IN')} Rejected (rest Other)`,
                icon: Gavel,
                iconBg: 'bg-amber-600',
              },
              {
                label: 'Statutory IPC Sections',
                badge: 'FIR-IPC CSV',
                value: overview.ipcStatutorySectionsCount.toLocaleString('en-IN'),
                sub: `Unique IPC provisions across ${caseTypes.ipcChapters?.length ?? 12} chapters (duplicates removed)`,
                icon: BookOpen,
                iconBg: 'bg-slate-800',
              },
              {
                label: 'Sentencing & Landmark',
                badge: '500 + 20 SC',
                value: `${overview.sentencingDatasetRecords} + ${overview.landmarkCasesCount}`,
                sub: `${overview.sentencingOffenseCategories} offense brackets · ${overview.landmarkCasesCount} landmark SC cases (${trends.landmarkJudgmentsTimeline.yearRange.min}–${trends.landmarkJudgmentsTimeline.yearRange.max})`,
                icon: Scale,
                iconBg: 'bg-amber-500',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md transition-all p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className={`${card.iconBg} p-2.5 rounded-xl text-white shadow-sm`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        {card.badge}
                      </span>
                    </div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {card.label}
                    </p>
                    <p className="text-2xl sm:text-3xl font-serif font-bold text-slate-900 mt-1">
                      {card.value}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">{card.sub}</p>
                </div>
              );
            })}
          </div>

          {/* Primary Overview Charts: Court Provenance + Corpus Outcomes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <h4 className="text-lg font-serif font-bold text-slate-900">
                Court Provenance Across Historical Judgments
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Source: Verified court header markers across 43,744 Jud-IPL judgments (0 verified non-SC headers)
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={provenanceDist}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 10, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 12, fill: '#64748b' }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                    />
                    <YAxis
                      type="category"
                      dataKey="provenance"
                      width={170}
                      tick={{ fontSize: 12, fill: '#1e293b', fontWeight: 500 }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                        `${value.toLocaleString('en-IN')} (${item?.payload?.percentage ?? 0}%)`,
                        'Judgments',
                      ]}
                    />
                    <Bar dataKey="count" name="Judgments" fill="#0f172a" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <h4 className="text-lg font-serif font-bold text-slate-900">
                Historical Outcome Proportions (43,744 Judgments)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Source: Jud-IPL deduplicated appellate disposition labels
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
                      innerRadius={54}
                      outerRadius={88}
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

          {/* Harmonized Amber/Navy Advisory & Quick Navigation */}
          <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0 mt-0.5">
                <Info className="w-4 h-4" />
              </div>
              <div className="text-xs sm:text-sm text-slate-700 space-y-1">
                <p className="font-bold text-slate-900">Dataset Scope &amp; Non-Conflation Policy</p>
                <p className="leading-relaxed">{overview.coverageNote}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('datascience')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors shadow-sm"
              >
                <BrainCircuit className="w-4 h-4 text-amber-400" />
                Explore Data Science &amp; ML
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('njdg')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-slate-900 text-xs font-bold hover:bg-amber-100/60 transition-colors"
              >
                <Landmark className="w-4 h-4 text-amber-700" />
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
