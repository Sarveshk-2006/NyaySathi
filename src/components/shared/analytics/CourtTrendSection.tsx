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
  amber: '#d97706',
  amberLight: '#fcd34d',
  slate: '#475569',
  slateLight: '#cbd5e1',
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
    <div className="space-y-4">
      {/* Compact Horizontal Filter Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 mr-1">
              <div className="p-1.5 rounded-lg bg-slate-900 text-amber-400">
                <Filter className="w-3.5 h-3.5" />
              </div>
              Filters:
            </div>

            <select
              aria-label="From Year"
              value={startYear}
              onChange={(e) => setStartYear(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none"
            >
              {yearChoices.map((yr) => (
                <option key={yr} value={yr}>
                  From {yr}
                </option>
              ))}
            </select>

            <select
              aria-label="To Year"
              value={endYear}
              onChange={(e) => setEndYear(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none"
            >
              {yearChoices.map((yr) => (
                <option key={yr} value={yr}>
                  To {yr}
                </option>
              ))}
            </select>

            <select
              aria-label="Case Category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none"
            >
              <option value="all">All Categories</option>
              <option value="civil">Civil</option>
              <option value="criminal">Criminal</option>
              <option value="unknown">Unknown</option>
            </select>

            <select
              aria-label="Historical Outcome"
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none"
            >
              <option value="all">All Outcomes</option>
              <option value="Accepted">Accepted</option>
              <option value="Rejected">Rejected</option>
              <option value="Other">Other</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeUndated}
                onChange={(e) => setIncludeUndated(e.target.checked)}
                className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              Include undated ({filteredCorpus.undatedMatching.toLocaleString('en-IN')})
            </label>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold">
              {filteredCorpus.totalMatching.toLocaleString('en-IN')} Matching
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Row 1: Year-Wise Timeline (7 cols) + Filtered Outcomes (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-base font-serif font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-amber-600" />
                Year-Wise Judgment Volume ({Math.min(startYear, endYear)}–{Math.max(startYear, endYear)})
              </h4>
              <p className="text-[11px] text-slate-500">
                {filteredCorpus.datedMatching.toLocaleString('en-IN')} dated judgments with explicit Date of Judgment
              </p>
            </div>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold border border-amber-200 shrink-0">
              Peak: 1990s–2008
            </span>
          </div>

          {filteredCorpus.byYear.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No dated judgments match the selected filters.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={filteredCorpus.byYear} margin={{ top: 6, right: 12, left: -12, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#475569' }} minTickGap={18} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(value: number, name: string) => [value.toLocaleString('en-IN'), name]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Area type="monotone" dataKey="Rejected" stackId="1" stroke={SERIES_COLORS.navy} fill="#94a3b8" />
                  <Area type="monotone" dataKey="Accepted" stackId="1" stroke={SERIES_COLORS.amber} fill={SERIES_COLORS.amberLight} />
                  <Area type="monotone" dataKey="Other" stackId="1" stroke={SERIES_COLORS.slate} fill={SERIES_COLORS.slateLight} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-base font-serif font-bold text-slate-900">
            Filtered Outcome Split
          </h4>
          <p className="text-[11px] text-slate-500 mb-3">
            Across {filteredCorpus.totalMatching.toLocaleString('en-IN')} matching judgments
          </p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={filteredCorpus.byOutcome} margin={{ top: 6, right: 12, left: -10, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                />
                <Tooltip
                  formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
                    `${value.toLocaleString('en-IN')} (${item?.payload?.percentage ?? 0}%)`,
                    'Judgments',
                  ]}
                />
                <Bar dataKey="count" name="Judgments" radius={[6, 6, 0, 0]}>
                  {filteredCorpus.byOutcome.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={
                        entry.label === 'Accepted'
                          ? SERIES_COLORS.amber
                          : entry.label === 'Rejected'
                            ? SERIES_COLORS.navy
                            : SERIES_COLORS.slate
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: 3-Column Compact Row (Case Types + Landmark SC + Coverage Constraints) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-sm font-serif font-bold text-slate-900">
            Case Type Mix (43,744 Corpus)
          </h4>
          <p className="text-[11px] text-slate-500 mb-2">Appeals &amp; Writs represent 85.9%</p>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={(data.caseTypes.corpusCaseTypes || []).slice(0, 6)}
                layout="vertical"
                margin={{ top: 2, right: 14, left: 4, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                />
                <YAxis type="category" dataKey="caseType" width={118} tick={{ fontSize: 10, fill: '#1e293b' }} />
                <Tooltip formatter={(value: number) => [value.toLocaleString('en-IN'), 'Judgments']} />
                <Bar dataKey="count" fill={SERIES_COLORS.navy} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h4 className="text-sm font-serif font-bold text-slate-900">
                Landmark SC Cases (1973–2024)
              </h4>
              <p className="text-[11px] text-slate-500">n = {data.trends.landmarkJudgmentsTimeline.totalRecords} curated cases</p>
            </div>
            <select
              value={landmarkCategory}
              onChange={(e) => setLandmarkCategory(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
            >
              <option value="all">All</option>
              {landmarkCategories.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
            </select>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={
                  landmarkCategory === 'all'
                    ? data.trends.landmarkJudgmentsTimeline.byDecade
                    : filteredLandmarkByCategory.map((c) => ({ decade: c.category, count: c.count }))
                }
                margin={{ top: 4, right: 8, left: -16, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="decade" tick={{ fontSize: 10, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" name="SC Cases" fill={SERIES_COLORS.amber} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between">
          <div>
            <h4 className="text-sm font-serif font-bold text-slate-900 mb-2">
              Trend Coverage Boundaries
            </h4>
            <div className="space-y-2 text-[11px] text-slate-700 leading-relaxed">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-slate-700 shrink-0 mt-0.5" />
                <span><strong>No Non-SC Subset:</strong> 34,216 Verified SC, 9,528 ambiguous/insufficient, 0 other courts verified.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-slate-700 shrink-0 mt-0.5" />
                <span><strong>No Filing-to-Disposal Delay:</strong> Static datasets lack case lifecycle timestamps.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50/80 border border-amber-200 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span><strong>Sentencing &apos;year&apos;:</strong> Stores statutory term length, not calendar years.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
