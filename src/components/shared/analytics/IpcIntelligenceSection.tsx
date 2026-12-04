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
    <div className="space-y-6">
      {/* Header Integrity Banner (styled cleanly to match LegalDisclaimer) */}
      <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-2xl p-4 sm:p-5 flex items-start gap-3.5 shadow-sm">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-amber-950 space-y-1">
          <p className="font-bold font-serif text-amber-900">
            Verified Column Mapping &amp; Duplicate Exclusion
          </p>
          <p className="leading-relaxed">
            In <code>Indian_Court_Sentences_500.csv</code> (500 records), raw headers <code>court</code>, <code>status</code>, and{' '}
            <code>year</code> are semantically corrected to <strong>IPC / Act Section</strong>, <strong>Sentence Type</strong>, and{' '}
            <strong>Statutory Duration</strong>. Overlapping copy <code>cleaned_sentences.csv</code> is excluded from totals.
          </p>
        </div>
      </div>

      {/* Top Cited Statutory Provisions (43,744 Judgments) + IPC Chapters (560 Unique Sections) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h4 className="text-lg font-serif font-bold text-slate-900 flex items-center gap-2">
                <Scale className="w-5 h-5 text-amber-600" />
                Most Cited Legal Provisions
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Extracted across 43,744 historical judgments (provision index)
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs">
              {[
                { id: 'ipc', label: 'IPC' },
                { id: 'constitutionalArticles', label: 'Articles' },
                { id: 'crpc', label: 'CrPC' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setProvisionTab(t.id as 'ipc' | 'constitutionalArticles' | 'crpc')}
                  className={`px-3 py-1 rounded-lg font-bold transition-colors ${
                    provisionTab === t.id
                      ? 'bg-slate-900 text-amber-400 shadow-sm'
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
                <XAxis
                  type="number"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={95}
                  tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 600 }}
                />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { docPct?: number } }) => [
                    `${value.toLocaleString('en-IN')} judgments (${item?.payload?.docPct ?? 0}%)`,
                    'Document Frequency',
                  ]}
                />
                <Bar dataKey="docCount" name="Judgments" fill="#0f172a" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="mb-4">
            <h4 className="text-lg font-serif font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-600" />
              IPC Statutory Coverage by Chapter
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              560 unique IPC sections from fir-ipc_dataset.csv (hover bar for full chapter title)
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ipcChaptersFormatted}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={165}
                  tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 500 }}
                />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                    `${value} sections (${item?.payload?.percentage ?? 0}%)`,
                    'Unique IPC Sections',
                  ]}
                  labelFormatter={(_label, payload) => payload?.[0]?.payload?.chapter ?? ''}
                />
                <Bar dataKey="count" name="Sections" fill="#d97706" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Sentencing Interactive Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0">
              <Filter className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-base font-serif font-bold text-slate-900">
                Sentencing &amp; Penalty Pattern Filters
              </h4>
              <p className="text-xs text-slate-500">
                Showing <strong>{filteredSentencing.totalRecords}</strong> of{' '}
                {data.outcomes.sentencingBreakdown.totalRecords} records across{' '}
                <strong>{filteredSentencing.offenses.length}</strong> offense type(s)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ipcSearch}
                onChange={(e) => setIpcSearch(e.target.value)}
                placeholder="Search IPC or offense (e.g. 302, Fraud)"
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 w-64 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <select
              value={sentenceFilter}
              onChange={(e) => setSentenceFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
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
          <h4 className="text-base font-serif font-bold text-slate-900">Sentence Type Share</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Remapped from status header (n = {filteredSentencing.totalRecords})
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={filteredSentencing.sentenceTypes}
                  dataKey="count"
                  nameKey="sentenceType"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={74}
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
          <h4 className="text-base font-serif font-bold text-slate-900">Fine Amount Brackets (INR)</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Excludes 137 imprisonment/life-only rows without fines
          </p>
          {filteredSentencing.fineDistribution.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No statutory fines recorded for the selected filter.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={filteredSentencing.fineDistribution} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="amountInr"
                    tick={{ fontSize: 11, fill: '#334155' }}
                    tickFormatter={(v: number) => (v >= 1000 ? `₹${v / 1000}k` : `₹${v}`)}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(v: number) => [`${v} records`, 'Count']}
                    labelFormatter={(v) => `Fine: ₹${Number(v).toLocaleString('en-IN')}`}
                  />
                  <Bar dataKey="count" fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-base font-serif font-bold text-slate-900">Punishment Term Brackets</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Remapped from year header (excludes 23 fine-only rows)
          </p>
          {filteredSentencing.durationDistribution.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Fine-only offenses have no imprisonment duration.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredSentencing.durationDistribution.slice(0, 8)}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    type="category"
                    dataKey="duration"
                    width={108}
                    tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 500 }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0f172a" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Comparative 20-Offense Matrix Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="mb-4">
          <h4 className="text-lg font-serif font-bold text-slate-900">
            Comparative IPC Offense &amp; Sentencing Matrix ({filteredSentencing.offenses.length} Shown)
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Source: Indian_Court_Sentences_500.csv (18–33 template rows per offense; reflects statutory brackets)
          </p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900 text-white text-xs uppercase">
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
                  <td className="py-3 px-4 font-semibold text-slate-900">{row.caseType}</td>
                  <td className="py-3 px-4 text-amber-700 font-semibold">{row.ipcSection}</td>
                  <td className="py-3 px-4 text-slate-700">{row.count}</td>
                  <td className="py-3 px-4 text-slate-700">{row.primarySentenceType}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {row.durationLabels.length ? row.durationLabels.join(', ') : 'Fine only (no term)'}
                  </td>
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
};
