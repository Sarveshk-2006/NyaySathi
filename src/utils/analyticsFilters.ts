import type {
  CorpusCubeTuple,
  OffenseDistributionItem,
} from '../services/analyticsService';

export interface CorpusTrendFilter {
  startYear: number | null;
  endYear: number | null;
  includeUndated: boolean;
  category: string; // 'all' | 'civil' | 'criminal' | 'unknown'
  outcome: string; // 'all' | 'Accepted' | 'Rejected' | 'Other' | 'Unspecified'
}

export interface FilteredCorpusSummary {
  totalMatching: number;
  datedMatching: number;
  undatedMatching: number;
  byYear: Array<{
    year: number;
    total: number;
    Accepted: number;
    Rejected: number;
    Other: number;
  }>;
  byOutcome: Array<{ label: string; count: number; percentage: number }>;
  byCategory: Array<{ category: string; count: number; percentage: number }>;
}

export function filterCorpusTrendCube(
  cube: CorpusCubeTuple[],
  filter: CorpusTrendFilter
): FilteredCorpusSummary {
  const yearMap = new Map<
    number,
    { year: number; total: number; Accepted: number; Rejected: number; Other: number }
  >();
  const outcomeCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();

  let totalMatching = 0;
  let datedMatching = 0;
  let undatedMatching = 0;

  for (const [year, category, outcome, count] of cube) {
    if (filter.category !== 'all' && category !== filter.category) continue;
    if (filter.outcome !== 'all' && outcome !== filter.outcome) continue;

    if (year === null) {
      if (!filter.includeUndated) continue;
      undatedMatching += count;
    } else {
      if (filter.startYear !== null && year < filter.startYear) continue;
      if (filter.endYear !== null && year > filter.endYear) continue;
      datedMatching += count;

      const existing = yearMap.get(year) ?? {
        year,
        total: 0,
        Accepted: 0,
        Rejected: 0,
        Other: 0,
      };
      existing.total += count;
      if (outcome === 'Accepted') existing.Accepted += count;
      else if (outcome === 'Rejected') existing.Rejected += count;
      else existing.Other += count;
      yearMap.set(year, existing);
    }

    totalMatching += count;
    outcomeCounts.set(outcome, (outcomeCounts.get(outcome) ?? 0) + count);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + count);
  }

  const byYear = Array.from(yearMap.values()).sort((a, b) => a.year - b.year);
  const byOutcome = Array.from(outcomeCounts.entries())
    .map(([label, count]) => ({
      label,
      count,
      percentage: totalMatching > 0 ? Number(((count / totalMatching) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const byCategory = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({
      category,
      count,
      percentage: totalMatching > 0 ? Number(((count / totalMatching) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalMatching,
    datedMatching,
    undatedMatching,
    byYear,
    byOutcome,
    byCategory,
  };
}

export interface SentencingFilter {
  sentenceType: string; // 'all' or specific sentenceType
  ipcOrOffenseQuery: string;
}

export interface FilteredSentencingView {
  offenses: OffenseDistributionItem[];
  totalRecords: number;
  sentenceTypes: Array<{ sentenceType: string; count: number; percentage: number }>;
  durationDistribution: Array<{ duration: string; count: number; percentage: number }>;
  fineDistribution: Array<{ amountInr: number; label: string; count: number }>;
  scatterPoints: Array<{
    caseType: string;
    ipcSection: string;
    durationYearsApprox: number;
    medianFineInr: number;
    count: number;
    sentenceType: string;
  }>;
}

export function filterSentencingOffenses(
  offenses: OffenseDistributionItem[],
  filter: SentencingFilter
): FilteredSentencingView {
  const query = filter.ipcOrOffenseQuery.trim().toLowerCase();

  const matching = offenses.filter((row) => {
    if (filter.sentenceType !== 'all' && row.primarySentenceType !== filter.sentenceType) {
      return false;
    }
    if (query) {
      const hay = `${row.caseType} ${row.ipcSection}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const totalRecords = matching.reduce((acc, r) => acc + r.count, 0);

  const sentenceMap = new Map<string, number>();
  const durationMap = new Map<string, number>();
  const fineMap = new Map<number, number>();
  const scatterPoints: FilteredSentencingView['scatterPoints'] = [];

  let totalNonNullDur = 0;
  for (const row of matching) {
    for (const [sType, sCnt] of Object.entries(row.sentenceBreakdown || {})) {
      sentenceMap.set(sType, (sentenceMap.get(sType) ?? 0) + sCnt);
    }

    if (row.durationLabels.length === 1) {
      const dur = row.durationLabels[0];
      durationMap.set(dur, (durationMap.get(dur) ?? 0) + row.count);
      totalNonNullDur += row.count;
    }

    if (row.medianFineInr !== null && row.recordsWithFine > 0) {
      fineMap.set(row.medianFineInr, (fineMap.get(row.medianFineInr) ?? 0) + row.recordsWithFine);
    }

    if (row.durationYearsApprox != null && row.medianFineInr !== null) {
      scatterPoints.push({
        caseType: row.caseType,
        ipcSection: row.ipcSection,
        durationYearsApprox: row.durationYearsApprox,
        medianFineInr: row.medianFineInr,
        count: row.count,
        sentenceType: row.primarySentenceType || 'Unknown',
      });
    }
  }

  const sentenceTypes = Array.from(sentenceMap.entries())
    .map(([sentenceType, count]) => ({
      sentenceType,
      count,
      percentage: totalRecords > 0 ? Number(((count / totalRecords) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const durationDistribution = Array.from(durationMap.entries())
    .map(([duration, count]) => ({
      duration,
      count,
      percentage: totalNonNullDur > 0 ? Number(((count / totalNonNullDur) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const fineDistribution = Array.from(fineMap.entries())
    .map(([amountInr, count]) => ({
      amountInr,
      label: `INR ${amountInr.toLocaleString('en-IN')}`,
      count,
    }))
    .sort((a, b) => a.amountInr - b.amountInr);

  return {
    offenses: matching,
    totalRecords,
    sentenceTypes,
    durationDistribution,
    fineDistribution,
    scatterPoints,
  };
}

