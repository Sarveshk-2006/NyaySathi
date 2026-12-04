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
import { AlertTriangle, BookOpen, Filter, Scale, Search } from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../../services/analyticsService';
import { filterSentencingOffenses } from '../../../utils/analyticsFilters';

const SENTENCE_COLORS = ['#0f766e', '#1d4ed8', '#0284c7', '#475569'];

interface IpcIntelligenceSectionProps {
  data: JudicialAnalyticsPayload;
}

export const IpcIntelligenceSection: React.FC<IpcIntelligenceSectionProps> = ({ data }) => {
  const [provisionTab, setProvisionTab] = useState<'ipc' | 'constitutionalArticles' | 'crpc'>('ipc');
  const [sentenceFilter, setSentenceFilter] = useState<string>('all');
  const [ipcSearch, setIpcSearch] = useState<string>('');

  const topProvisions = data.dataQuality.dataScience?.nlpInsights?.topProvisions;
  const ipcChapters = data.caseTypes.ipcChapters || [];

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
    <div className="space-y-6">
      {/* Header Integrity Warning for Sentencing CSV */}
      <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 space-y-1">
          <p className="font-bold text-slate-900">
            Verified Column-Header Remapping &amp; Deduplication Guardrails
          </p>
          <p>
            In <code className="bg-white/80 px-1 rounded border border-amber-200">Indian_Court_Sentences_500.csv</code> (500 records), raw headers{' '}
            <code className="bg-white/80 px-1 rounded">court</code>, <code className="bg-white/80 px-1 rounded">status</code>, and{' '}
            <code className="bg-white/80 px-1 rounded">year</code> represent <strong>IPC / Act Section</strong>, <strong>Sentence Type</strong>, and{' '}
            <strong>Statutory Punishment Duration</strong> respectively. Overlapping duplicate file{' '}
            <code className="bg-white/80 px-1 rounded">cleaned_sentences.csv</code> (CASE1000–CASE1499) is strictly excluded from totals.
          </p>
        </div>
      </div>

      {/* Top Cited Statutory Provisions (43,744 Judgments) + IPC Chapters (560 Unique Sections) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Scale className="w-4 h-4 text-teal-700" />
                Most Cited Statutory Provisions in Historical Judgments
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Source: Phase 3D provision_matrix.npz across 43,744 deduplicated judgments
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {[
                { id: 'ipc', label: 'IPC' },
                { id: 'constitutionalArticles', label: 'Articles' },
                { id: 'crpc', label: 'CrPC' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setProvisionTab(t.id as 'ipc' | 'constitutionalArticles' | 'crpc')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    provisionTab === t.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeProvisions}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={90}
                  tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 600 }}
                />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { docPct?: number } }) => [
                    `${value.toLocaleString('en-IN')} judgments (${item?.payload?.docPct ?? 0}%)`,
                    'Document Frequency',
                  ]}
                />
                <Bar dataKey="docCount" name="Judgments" fill="#0f766e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="mb-4">
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-700" />
              IPC Statutory Coverage by Chapter (560 Unique Sections)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Source: fir-ipc_dataset.csv (562 raw rows; 2 duplicate keys removed; distinct from 538-entry JSON)
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ipcChapters.slice(0, 10)}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  type="category"
                  dataKey="chapter"
                  width={185}
                  tick={{ fontSize: 10, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                    `${value} sections (${item?.payload?.percentage ?? 0}%)`,
                    'IPC Sections',
                  ]}
                />
                <Bar dataKey="count" name="Sections" fill="#1d4ed8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Sentencing Interactive Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Filter className="w-4 h-4 text-teal-700" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Sentencing &amp; Penalty Pattern Filters (Indian_Court_Sentences_500.csv)
              </h4>
              <p className="text-xs text-slate-500">
                Showing {filteredSentencing.totalRecords} of {data.outcomes.sentencingBreakdown.totalRecords} records across{' '}
                {filteredSentencing.offenses.length} offense type(s)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ipcSearch}
                onChange={(e) => setIpcSearch(e.target.value)}
                placeholder="Search IPC or offense (e.g. 302, Fraud)"
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 w-60 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </div>
            <select
              value={sentenceFilter}
              onChange={(e) => setSentenceFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="all">All Sentence Types</option>
              {sentenceOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Sentencing Type, Fine Distribution, and Duration Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-sm font-bold text-slate-900">Sentence Type Distribution</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Remapped from raw &apos;status&apos; column (n = {filteredSentencing.totalRecords})
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={filteredSentencing.sentenceTypes}
                  dataKey="count"
                  nameKey="sentenceType"
                  cx="50%"
                  cy="50%"
                  innerRadius={40}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  {filteredSentencing.sentenceTypes.map((entry, idx) => (
                    <Cell key={entry.sentenceType} fill={SENTENCE_COLORS[idx % SENTENCE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-sm font-bold text-slate-900">Fine Amount Distribution (INR)</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Filtered fine brackets (137 imprisonment/life-only rows carry N/A fine)
          </p>
          {filteredSentencing.fineDistribution.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No statutory fines recorded for the selected filter.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={filteredSentencing.fineDistribution} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#334155' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                  <Tooltip formatter={(v: number) => [`${v} records`, 'Count']} />
                  <Bar dataKey="count" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-sm font-bold text-slate-900">Punishment Duration Distribution</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Remapped from raw &apos;year&apos; column (23 fine-only rows carry N/A duration)
          </p>
          {filteredSentencing.durationDistribution.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Fine-only offenses have no imprisonment duration.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredSentencing.durationDistribution.slice(0, 8)}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis
                    type="category"
                    dataKey="duration"
                    width={96}
                    tick={{ fontSize: 10, fill: '#334155' }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0f172a" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Comparative 20-Offense Matrix Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="mb-4">
          <h4 className="text-base font-bold text-slate-900">
            Comparative IPC Offense &amp; Sentencing Matrix ({filteredSentencing.offenses.length} Shown)
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Source: Indian_Court_Sentences_500.csv (18–33 synthetic/template records per offense; reflects statutory brackets, not docket volume)
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-y border-slate-200">
              <tr>
                <th className="py-3 px-3">Offense Type</th>
                <th className="py-3 px-3">IPC / Act</th>
                <th className="py-3 px-3">Records</th>
                <th className="py-3 px-3">Sentence Category</th>
                <th className="py-3 px-3">Statutory Term</th>
                <th className="py-3 px-3">Median Fine</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSentencing.offenses.map((row) => (
                <tr key={row.caseType} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{row.caseType}</td>
                  <td className="py-2.5 px-3 text-teal-800 font-medium">{row.ipcSection}</td>
                  <td className="py-2.5 px-3 text-slate-700">{row.count}</td>
                  <td className="py-2.5 px-3 text-slate-700">{row.primarySentenceType}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {row.durationLabels.length ? row.durationLabels.join(', ') : 'Fine only (no term)'}
                  </td>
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
};
