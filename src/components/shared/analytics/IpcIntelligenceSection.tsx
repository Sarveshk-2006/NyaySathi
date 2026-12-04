import React, { useMemo, useState } from 'react';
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
import { AlertTriangle, BookOpen, Filter, Scale, Search, Table2 } from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../../services/analyticsService';
import { filterSentencingOffenses } from '../../../utils/analyticsFilters';

const SENTENCE_COLORS = ['#0f172a', '#d97706', '#475569', '#0284c7'];

function formatShortIpcChapter(chapter: string): string {
  const parts = chapter.split(':');
  if (parts.length < 2) return chapter;
  const range = parts[0].trim();
  const topic = parts[1].trim();
  const shortTopic = topic
    .replace('Offences Against ', '')
    .replace('Introduction & Definitions', 'Intro & Defs')
    .replace('Public Servants & Justice', 'Public Justice')
    .replace('State & Public Tranquility', 'State & Order')
    .replace('Public Health & Morals', 'Health & Morals')
    .replace('Document & Currency Forgery', 'Forgery')
    .replace('General Exceptions', 'Exceptions')
    .replace('Abetment & Conspiracy', 'Conspiracy')
    .replace('Defamation & Attempts', 'Defamation')
    .replace('Marriage & Cruelty', 'Marriage');
  return `${range} (${shortTopic})`;
}

interface IpcIntelligenceSectionProps {
  data: JudicialAnalyticsPayload;
}

export const IpcIntelligenceSection: React.FC<IpcIntelligenceSectionProps> = ({ data }) => {
  const [subView, setSubView] = useState<'charts' | 'matrix'>('charts');
  const [provisionTab, setProvisionTab] = useState<'ipc' | 'constitutionalArticles' | 'crpc'>('ipc');
  const [sentenceFilter, setSentenceFilter] = useState<string>('all');
  const [ipcSearch, setIpcSearch] = useState<string>('');

  const topProvisions = data.dataQuality.dataScience?.nlpInsights?.topProvisions;

  const ipcChaptersFormatted = useMemo(
    () =>
      (data.caseTypes.ipcChapters || []).slice(0, 10).map((c) => ({
        ...c,
        shortLabel: formatShortIpcChapter(c.chapter),
      })),
    [data.caseTypes.ipcChapters]
  );

  const filteredSentencing = useMemo(
    () =>
      filterSentencingOffenses(data.caseTypes.sentencingOffenses || [], {
        sentenceType: sentenceFilter,
        ipcOrOffenseQuery: ipcSearch,
      }),
    [data.caseTypes.sentencingOffenses, sentenceFilter, ipcSearch]
  );

  const activeProvisions = topProvisions?.[provisionTab] || [];
  const sentenceOptions = data.outcomes.sentencingBreakdown.sentenceTypes.map((s) => s.sentenceType);

  return (
    <div className="space-y-4">
      {/* Compact Header-Mapping Note + Sub-View Switcher Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setSubView('charts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
                subView === 'charts' ? 'bg-slate-900 text-amber-400 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              Visual Charts &amp; Sentencing
            </button>
            <button
              type="button"
              onClick={() => setSubView('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
                subView === 'matrix' ? 'bg-slate-900 text-amber-400 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              20-Offense Comparison Table
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            Headers corrected (court→IPC, status→Sentence, year→Duration); duplicate file excluded
          </span>
        </div>

        {/* Sentencing Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ipcSearch}
              onChange={(e) => setIpcSearch(e.target.value)}
              placeholder="Filter IPC / offense..."
              className="pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 w-44 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
          <select
            aria-label="Filter Sentence Type"
            value={sentenceFilter}
            onChange={(e) => setSentenceFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          >
            <option value="all">All Sentence Types</option>
            {sentenceOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold">
            {filteredSentencing.totalRecords} / {data.outcomes.sentencingBreakdown.totalRecords}
          </span>
        </div>
      </div>

      {subView === 'charts' ? (
        <>
          {/* Row 1: Cited Provisions + IPC Chapters */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h4 className="text-base font-serif font-bold text-slate-900 flex items-center gap-2">
                    <Scale className="w-4 h-4 text-amber-600" />
                    Most Cited Legal Provisions
                  </h4>
                  <p className="text-[11px] text-slate-500">Across 43,744 historical judgments</p>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                  {[
                    { id: 'ipc', label: 'IPC' },
                    { id: 'constitutionalArticles', label: 'Articles' },
                    { id: 'crpc', label: 'CrPC' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setProvisionTab(t.id as 'ipc' | 'constitutionalArticles' | 'crpc')}
                      className={`px-2.5 py-1 rounded-md font-bold transition-colors ${
                        provisionTab === t.id ? 'bg-slate-900 text-amber-400' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeProvisions.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 2, right: 16, left: 6, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={86}
                      tick={{ fontSize: 11, fill: '#0f172a', fontWeight: 600 }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string, item: { payload?: { docPct?: number } }) => [
                        `${value.toLocaleString('en-IN')} judgments (${item?.payload?.docPct ?? 0}%)`,
                        'Frequency',
                      ]}
                    />
                    <Bar dataKey="docCount" name="Judgments" fill="#0f172a" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="mb-3">
                <h4 className="text-base font-serif font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-amber-600" />
                  IPC Statutory Coverage by Chapter
                </h4>
                <p className="text-[11px] text-slate-500">560 unique IPC sections (fir-ipc_dataset.csv)</p>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ipcChaptersFormatted.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 2, right: 16, left: 6, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="shortLabel"
                      width={158}
                      tick={{ fontSize: 10.5, fill: '#1e293b', fontWeight: 500 }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                        `${value} sections (${item?.payload?.percentage ?? 0}%)`,
                        'IPC Sections',
                      ]}
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.chapter ?? ''}
                    />
                    <Bar dataKey="count" name="Sections" fill="#d97706" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Row 2: 3 Sentencing Pattern Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h4 className="text-sm font-serif font-bold text-slate-900 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-amber-600" />
                Sentence Type Share
              </h4>
              <p className="text-[11px] text-slate-500 mb-2">Filtered n = {filteredSentencing.totalRecords}</p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={filteredSentencing.sentenceTypes}
                      dataKey="count"
                      nameKey="sentenceType"
                      cx="50%"
                      cy="50%"
                      innerRadius={34}
                      outerRadius={58}
                      paddingAngle={2}
                    >
                      {filteredSentencing.sentenceTypes.map((entry, idx) => (
                        <Cell key={entry.sentenceType} fill={SENTENCE_COLORS[idx % SENTENCE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '10.5px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h4 className="text-sm font-serif font-bold text-slate-900">Fine Amount Brackets (INR)</h4>
              <p className="text-[11px] text-slate-500 mb-2">137 imprisonment/life rows carry N/A fines</p>
              {filteredSentencing.fineDistribution.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  No statutory fines for current filter.
                </div>
              ) : (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={filteredSentencing.fineDistribution} margin={{ top: 4, right: 8, left: -16, bottom: 2 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="amountInr"
                        tick={{ fontSize: 10.5, fill: '#334155' }}
                        tickFormatter={(v: number) => (v >= 1000 ? `₹${v / 1000}k` : `₹${v}`)}
                      />
                      <YAxis tick={{ fontSize: 10.5, fill: '#64748b' }} />
                      <Tooltip
                        formatter={(v: number) => [`${v} records`, 'Count']}
                        labelFormatter={(v) => `Fine: ₹${Number(v).toLocaleString('en-IN')}`}
                      />
                      <Bar dataKey="count" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h4 className="text-sm font-serif font-bold text-slate-900">Punishment Term Brackets</h4>
              <p className="text-[11px] text-slate-500 mb-2">23 fine-only rows carry N/A duration</p>
              {filteredSentencing.durationDistribution.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Fine-only offenses have no term duration.
                </div>
              ) : (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={filteredSentencing.durationDistribution.slice(0, 7)}
                      layout="vertical"
                      margin={{ top: 2, right: 10, left: 4, bottom: 2 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 10.5, fill: '#64748b' }} />
                      <YAxis
                        type="category"
                        dataKey="duration"
                        width={96}
                        tick={{ fontSize: 10.5, fill: '#1e293b', fontWeight: 500 }}
                      />
                      <Tooltip />
                      <Bar dataKey="count" fill="#0f172a" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        /* Sub-View 2: Compact Scrollable 20-Offense Comparison Table */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h4 className="text-base font-serif font-bold text-slate-900">
                Comparative IPC Offense &amp; Sentencing Matrix ({filteredSentencing.offenses.length} Shown)
              </h4>
              <p className="text-xs text-slate-500">
                Source: Indian_Court_Sentences_500.csv (18–33 synthetic/template rows per offense)
              </p>
            </div>
          </div>
          <div className="max-h-[430px] overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-900 text-white text-xs uppercase sticky top-0">
                <tr>
                  <th className="py-3 px-4">Offense Type</th>
                  <th className="py-3 px-4">IPC / Act</th>
                  <th className="py-3 px-4">Records</th>
                  <th className="py-3 px-4">Sentence Category</th>
                  <th className="py-3 px-4">Statutory Term</th>
                  <th className="py-3 px-4">Median Fine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSentencing.offenses.map((row) => (
                  <tr key={row.caseType} className="hover:bg-amber-50/40 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{row.caseType}</td>
                    <td className="py-2.5 px-4 text-amber-700 font-semibold">{row.ipcSection}</td>
                    <td className="py-2.5 px-4 text-slate-700">{row.count}</td>
                    <td className="py-2.5 px-4 text-slate-700">{row.primarySentenceType}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {row.durationLabels.length ? row.durationLabels.join(', ') : 'Fine only (no term)'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 font-medium">
                      {row.medianFineInr !== null ? `₹${row.medianFineInr.toLocaleString('en-IN')}` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
