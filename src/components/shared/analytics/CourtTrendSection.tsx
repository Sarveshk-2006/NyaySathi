import React, { useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts';
import { Filter, Info, RotateCcw, TrendingUp } from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../../services/analyticsService';
import { filterCorpusTrendCube } from '../../../utils/analyticsFilters';

const SERIES_COLORS = {
  navy: '#0f172a',
  blue: '#1d4ed8',
  teal: '#0f766e',
  slate: '#64748b',
  sky: '#0284c7',
};

interface CourtTrendSectionProps {
  data: JudicialAnalyticsPayload;
}

export const CourtTrendSection: React.FC<CourtTrendSectionProps> = ({ data }) => {
  const timeline = data.trends.corpusTimeline;
  const minAvailYear = timeline?.yearRange?.min ?? 1950;
  const maxAvailYear = timeline?.yearRange?.max ?? 2010;

  const [startYear, setStartYear] = useState<number>(minAvailYear);
  const [endYear, setEndYear] = useState<number>(maxAvailYear);
  const [includeUndated, setIncludeUndated] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('all');
  const [landmarkCategory, setLandmarkCategory] = useState<string>('all');

  const filteredCorpus = useMemo(() => {
    const cube = timeline?.yearCategoryOutcomeCube ?? [];
    return filterCorpusTrendCube(cube, {
      startYear: Math.min(startYear, endYear),
      endYear: Math.max(startYear, endYear),
      includeUndated,
      category: categoryFilter,
      outcome: outcomeFilter,
    });
  }, [timeline, startYear, endYear, includeUndated, categoryFilter, outcomeFilter]);

  const landmarkCategories = useMemo(
    () => data.caseTypes.landmarkCategories || [],
    [data.caseTypes.landmarkCategories]
  );
  const filteredLandmarkByCategory = useMemo(() => {
    if (landmarkCategory === 'all') return landmarkCategories;
    return landmarkCategories.filter((c) => c.category === landmarkCategory);
  }, [landmarkCategories, landmarkCategory]);

  const yearChoices = useMemo(() => {
    const years: number[] = [];
    for (let y = minAvailYear; y <= maxAvailYear; y += 5) years.push(y);
    if (years[years.length - 1] !== maxAvailYear) years.push(maxAvailYear);
    return years;
  }, [minAvailYear, maxAvailYear]);

  const resetFilters = () => {
    setStartYear(minAvailYear);
    setEndYear(maxAvailYear);
    setIncludeUndated(true);
    setCategoryFilter('all');
    setOutcomeFilter('all');
    setLandmarkCategory('all');
  };

  return (
    <div className="space-y-6">
      {/* Interactive Trend Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-50 text-blue-800">
              <Filter className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Interactive Trend &amp; Corpus Filters
              </h4>
              <p className="text-xs text-slate-500">
                Filters {timeline?.totalIndexedDocs?.toLocaleString('en-IN') ?? '43,744'} deduplicated Jud-IPL judgments (
                {timeline?.explicitDateDocs?.toLocaleString('en-IN') ?? '22,252'} dated {minAvailYear}–{maxAvailYear})
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-800 font-semibold">
              Matching Total: {filteredCorpus.totalMatching.toLocaleString('en-IN')}
            </span>
            <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-800 font-medium border border-blue-200">
              Dated: {filteredCorpus.datedMatching.toLocaleString('en-IN')}
            </span>
            <span className="px-3 py-1 rounded-full bg-slate-50 text-slate-600 font-medium border border-slate-200">
              Undated: {filteredCorpus.undatedMatching.toLocaleString('en-IN')}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
              From Year
            </label>
            <select
              value={startYear}
              onChange={(e) => setStartYear(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              {yearChoices.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
              To Year
            </label>
            <select
              value={endYear}
              onChange={(e) => setEndYear(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              {yearChoices.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
              Case Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="all">All Categories</option>
              <option value="civil">Civil</option>
              <option value="criminal">Criminal</option>
              <option value="unknown">Unknown / Unclassified</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
              Historical Outcome
            </label>
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="all">All Outcomes</option>
              <option value="Accepted">Accepted</option>
              <option value="Rejected">Rejected</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeUndated}
                onChange={(e) => setIncludeUndated(e.target.checked)}
                className="rounded border-slate-300 text-teal-700"
              />
              Include undated records in totals
            </label>
          </div>
        </div>
      </div>

      {/* Year-wise Distribution (1950-2010 Dated Corpus) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-700" />
              Year-Wise Judgment Volume ({Math.min(startYear, endYear)}–{Math.max(startYear, endYear)})
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Source: Jud-IPL deduplicated retrieval corpus (corpus.sqlite; covers 22,252 judgments with explicit Date of Judgment headers)
            </p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 font-semibold border border-blue-200">
            Peak Year Window: 1990s–2008
          </span>
        </div>

        {filteredCorpus.byYear.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            No dated judgments match the selected filters.
          </div>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={filteredCorpus.byYear} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#475569' }} minTickGap={18} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value: number, name: string) => [value.toLocaleString('en-IN'), name]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="Rejected"
                  stackId="1"
                  stroke={SERIES_COLORS.blue}
                  fill="#93c5fd"
                />
                <Area
                  type="monotone"
                  dataKey="Accepted"
                  stackId="1"
                  stroke={SERIES_COLORS.teal}
                  fill="#5eead4"
                />
                <Area
                  type="monotone"
                  dataKey="Other"
                  stackId="1"
                  stroke={SERIES_COLORS.slate}
                  fill="#cbd5e1"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-[11px] text-slate-500 mt-3">{timeline?.limitation}</p>
      </div>

      {/* Filtered Outcome & Category Comparisons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-base font-bold text-slate-900">
            Filtered Outcome Distribution
          </h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Recomputed live across {filteredCorpus.totalMatching.toLocaleString('en-IN')} filtered judgments (corpus.sqlite)
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={filteredCorpus.byOutcome} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                    `${value.toLocaleString('en-IN')} (${item?.payload?.percentage ?? 0}%)`,
                    'Judgments',
                  ]}
                />
                <Bar dataKey="count" name="Judgments" radius={[4, 4, 0, 0]}>
                  {filteredCorpus.byOutcome.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={
                        entry.label === 'Accepted'
                          ? SERIES_COLORS.teal
                          : entry.label === 'Rejected'
                            ? SERIES_COLORS.blue
                            : SERIES_COLORS.slate
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h4 className="text-base font-bold text-slate-900">
            Case Type &amp; Category Mix (43,744 Corpus)
          </h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Appeal &amp; Writ Petitions dominate the historical appellate docket (corpus.sqlite)
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={(data.caseTypes.corpusCaseTypes || []).slice(0, 7)}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  type="category"
                  dataKey="caseType"
                  width={135}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip formatter={(value: number) => [value.toLocaleString('en-IN'), 'Judgments']} />
                <Bar dataKey="count" name="Judgments" fill={SERIES_COLORS.navy} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Curated Landmark Cases + Explicit Lifecycle Boundary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                Curated Landmark SC Judgments (1973–2024)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Source: src/data/cases.json (n = {data.trends.landmarkJudgmentsTimeline.totalRecords} curated judgments)
              </p>
            </div>
            <select
              value={landmarkCategory}
              onChange={(e) => setLandmarkCategory(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Categories</option>
              {landmarkCategories.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
            </select>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={
                  landmarkCategory === 'all'
                    ? data.trends.landmarkJudgmentsTimeline.byDecade
                    : filteredLandmarkByCategory.map((c) => ({ decade: c.category, count: c.count }))
                }
                margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="decade" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" name="Curated SC Judgments" fill={SERIES_COLORS.sky} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
          <div>
            <h4 className="text-base font-bold text-slate-900">
              Court-Level Coverage &amp; Lifecycle Constraints
            </h4>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Strict verification of what temporal and court-tier comparisons are mathematically valid
            </p>
            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-900">No High Court / District Court Subset: </span>
                  Among 43,744 deduplicated Jud-IPL records, 34,216 match Supreme Court headers, 7,452 are header-unclear,
                  and 2,076 lack explicit court evidence (0 verified non-SC headers).
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-900">Why Filing-to-Disposal Delay Is Not Plotted: </span>
                  {data.trends.disposalAndPendencyTrends.reason}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-900">Sentencing CSV Non-Temporal Axis: </span>
                  {data.trends.sentencingTimeSeries.reason}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
