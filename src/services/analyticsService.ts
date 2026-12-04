import { apiUrl } from '../config/env';

export interface DatasetProvenanceItem {
  id: string;
  name: string;
  file: string;
  sourceStatus: string;
  recordCount: number | null;
  scopeLimitation: string;
}

export interface OffenseDistributionItem {
  caseType: string;
  count: number;
  percentage: number;
  ipcSection: string;
  primarySentenceType: string | null;
  sentenceBreakdown: Record<string, number>;
  durationLabels: string[];
  durationYearsApprox?: number | null;
  recordsWithFine: number;
  medianFineInr: number | null;
  maxFineInr: number | null;
}

export type CorpusCubeTuple = [number | null, string, string, number];

export interface HistoricalCorpusOverview {
  available: boolean;
  totalIndexedDocs?: number;
  explicitDateDocs?: number;
  undatedDocs?: number;
  yearRange?: { min: number | null; max: number | null };
  courtProvenanceDistribution?: Array<{ provenance: string; count: number; percentage: number }>;
  titleSourceDistribution?: Array<{ titleSource: string; count: number; percentage: number }>;
}

export interface NjdgStatusInfo {
  importedDataAvailable: boolean;
  integrationMode: string;
  officialPortalUrl: string;
  statusLabel: string;
  explanation: string;
  njdgScopeDimensions: Array<{ dimension: string; description: string }>;
}

export interface IpcChapterItem {
  chapter: string;
  count: number;
  percentage: number;
}

export interface DataScienceTelemetry {
  eda: {
    deduplicationStages: Array<{
      dataset: string;
      rawRows: number;
      cleanRows: number;
      removedOrExcluded: number;
      note: string;
    }>;
    missingnessProfile: Array<{
      dataset: string;
      field: string;
      missingCount: number;
      missingPct: number;
      reason: string;
    }>;
  };
  statisticalAnalysis: {
    fineSummary: {
      recordsWithFine: number;
      recordsWithoutFine: number;
      minInr: number | null;
      q1Inr?: number | null;
      medianInr: number | null;
      meanInr: number | null;
      stdInr?: number | null;
      q3Inr?: number | null;
      iqrInr?: number | null;
      p90Inr?: number | null;
      maxInr: number | null;
      iqrUpperFenceInr?: number | null;
      extremeOutlierCount?: number;
    };
    durationProxyStats?: {
      validCount: number;
      meanYears: number | null;
      medianYears: number | null;
      q1Years: number | null;
      q3Years: number | null;
      iqrYears: number | null;
      upperFenceYears: number | null;
      lifeDeathCount: number;
    };
    fineDurationCorrelation?: {
      pairedRecords: number;
      pearsonR: number | null;
      spearmanRho: number | null;
      methodologyNote: string;
    };
  };
  nlpInsights: {
    available: boolean;
    indexedDocuments?: number;
    vocabularySize?: number;
    bm25NonZeroEntries?: number;
    provisionTokensCount?: number;
    provisionNonZeroEntries?: number;
    firIpcWordStats?: {
      min: number;
      q1: number;
      median: number;
      mean: number;
      q3: number;
      p95: number;
      max: number;
    };
    topProvisions?: {
      ipc: Array<{ token: string; label: string; docCount: number; docPct: number }>;
      constitutionalArticles: Array<{ token: string; label: string; docCount: number; docPct: number }>;
      crpc: Array<{ token: string; label: string; docCount: number; docPct: number }>;
    };
    topLegalBigrams?: Array<{ term: string; docCount: number; docPct: number; bm25Idf: number }>;
  };
  retrievalBenchmark: {
    available: boolean;
    numQueries?: number;
    totalJudgedPairs?: number;
    totalUncertainLabels?: number;
    bm25WithProvision?: {
      precisionAt5Pct: number;
      strictPrecisionAt5Pct: number;
      recallAt10Pct: number;
      mrrAt10: number;
      ndcgAt10: number;
      coverageAt10Pct: number;
      uncertainHitsInTop10: number;
      meanLatencyMs: number;
    };
    bm25Only?: {
      precisionAt5Pct: number;
      recallAt10Pct: number;
      mrrAt10: number;
      ndcgAt10: number;
      uncertainHitsInTop10: number;
    };
    byQueryCategory?: Array<{
      category: string;
      numQueries: number;
      precisionAt5Pct: number;
      strictPrecisionAt5Pct: number;
      recallAt10Pct: number;
      mrrAt10: number;
      ndcgAt10: number;
    }>;
  };
  mlOutcomeEvaluation: {
    available: boolean;
    modelVersion?: string;
    selectedModel?: string;
    isProductionReady?: boolean;
    researchDisclaimer?: string;
    featuresUsed?: string[];
    excludedLeakageColumns?: string[];
    datasetSplit?: {
      rawRows: number;
      dedupRows: number;
      finalModeledRows: number;
      train: number;
      val: number;
      test: number;
    };
    testMetrics?: {
      accuracyPct: number;
      majorityBaselinePct: number;
      macroF1Pct: number;
      majorityMacroF1Pct: number;
      rocAucOvrMacro: number;
      logLoss: number;
      ece10Bins: number;
    };
    perClassTest?: Array<{
      className: string;
      precisionPct: number;
      recallPct: number;
      f1Pct: number;
      support: number;
    }>;
    confusionMatrixRaw?: number[][];
    classes?: string[];
    temporalShift?: {
      cutoffYear: number;
      preCutoffRows: number;
      postCutoffRows: number;
      preCutoffLabelDist: Record<string, number>;
      postCutoffLabelDist: Record<string, number>;
      postCutoffAccuracyPct: number;
    };
    v1LeakageLesson?: {
      v1AccuracyPct: number;
      v1MacroF1Pct: number;
      whyDeprecated: string;
    };
  };
}

export interface JudicialAnalyticsPayload {
  schemaVersion: string;
  generatedAt: string;
  provenance: {
    pipeline: string;
    datasetsEvaluated: DatasetProvenanceItem[];
  };
  overview: {
    sentencingDatasetRecords: number;
    sentencingOffenseCategories: number;
    landmarkCasesCount: number;
    ipcStatutorySectionsCount: number;
    penaltiesReferenceCount: number;
    judIplRecordedUniqueCases: number | null;
    judIplRetrievalEligibleCases: number | null;
    hasLifecycleData: boolean;
    historicalCorpus?: HistoricalCorpusOverview;
    njdgStatus?: NjdgStatusInfo;
    coverageNote: string;
  };
  caseTypes: {
    sentencingOffenses: OffenseDistributionItem[];
    landmarkCategories: Array<{ category: string; count: number; percentage: number }>;
    landmarkCourts: Array<{ court: string; count: number; percentage: number }>;
    judIplCategories: Array<{
      category: string;
      count: number;
      percentage: number | null;
      outcomeRatesPct?: { AcceptedPct: number; OtherPct: number; RejectedPct: number } | null;
    }>;
    judIplCaseTypes: Array<{ caseType: string; count: number; percentage: number | null }>;
    corpusCategories?: Array<{ category: string; count: number; percentage: number }>;
    corpusCaseTypes?: Array<{ caseType: string; count: number; percentage: number }>;
    corpusProvenance?: Array<{ provenance: string; count: number; percentage: number }>;
    ipcChapters?: IpcChapterItem[];
  };
  outcomes: {
    sentencingBreakdown: {
      available: boolean;
      sourceId: string;
      sourceStatus: string;
      totalRecords: number;
      sentenceTypes: Array<{ sentenceType: string; count: number; percentage: number }>;
      durationSummary: {
        validCount: number;
        missingCount: number;
        distribution: Array<{ duration: string; yearsProxy?: number | null; count: number; percentageOfNonNull: number }>;
        ordinalProxyStats?: DataScienceTelemetry['statisticalAnalysis']['durationProxyStats'];
      };
      fineSummary: DataScienceTelemetry['statisticalAnalysis']['fineSummary'] & {
        distribution: Array<{ amountInr: number; label: string; count: number; percentageOfFinedRecords: number }>;
      };
      fineDurationCorrelation?: DataScienceTelemetry['statisticalAnalysis']['fineDurationCorrelation'];
      comparativeInsights: Array<{ title: string; detail: string }>;
    };
    appellateCaseOutcomes: {
      available: boolean;
      sourceId: string;
      sourceStatus: string;
      liveRecomputedFromCsv: boolean;
      totalRecords: number | null;
      outcomes: Array<{ label: string; count: number; percentage: number | null }>;
      categoryOutcomeRates: Array<{
        category: string;
        count: number;
        percentage: number | null;
        outcomeRatesPct?: { AcceptedPct: number; OtherPct: number; RejectedPct: number } | null;
      }>;
      provenanceNote?: string;
    };
    corpusOutcomes?: {
      available: boolean;
      sourceId: string;
      totalRecords?: number;
      outcomes: Array<{ label: string; count: number; percentage: number }>;
      provenanceOutcomeMatrix?: Array<{
        provenance: string;
        category: string;
        outcome: string;
        count: number;
      }>;
    };
  };
  trends: {
    landmarkJudgmentsTimeline: {
      available: boolean;
      sourceId: string;
      sourceStatus: string;
      totalRecords: number;
      yearRange: { min: number | null; max: number | null };
      byDecade: Array<{ decade: string; startYear: number; count: number }>;
      byYear: Array<{ year: number; count: number }>;
      limitation: string;
    };
    corpusTimeline?: {
      available: boolean;
      sourceId: string;
      totalIndexedDocs?: number;
      explicitDateDocs?: number;
      undatedDocs?: number;
      yearRange?: { min: number | null; max: number | null };
      yearCategoryOutcomeCube: CorpusCubeTuple[];
      limitation: string;
    };
    sentencingTimeSeries: {
      available: boolean;
      sourceId: string;
      reason: string;
    };
    disposalAndPendencyTrends: {
      available: boolean;
      reason: string;
    };
  };
  dataQuality: {
    profiles: Array<Record<string, unknown> & {
      datasetId: string;
      fileName: string;
      totalRecords: number;
      decision?: string;
      anomaliesDetected?: string[];
      duplicateKeys?: string[];
    }>;
    firJsonRowCount: number;
    firCsvVsJsonDiscrepancyNote: string;
    globalWarnings: string[];
    dataScience?: DataScienceTelemetry;
  };
}

async function fetchJsonOrThrow(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || `Failed to load analytics from ${url} (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchJudicialAnalytics(): Promise<JudicialAnalyticsPayload> {
  try {
    const [overviewRes, caseTypesRes, outcomesRes, trendsRes, qualityRes] = await Promise.all([
      fetchJsonOrThrow(apiUrl('/api/analytics/overview')),
      fetchJsonOrThrow(apiUrl('/api/analytics/case-types')),
      fetchJsonOrThrow(apiUrl('/api/analytics/outcomes')),
      fetchJsonOrThrow(apiUrl('/api/analytics/trends')),
      fetchJsonOrThrow(apiUrl('/api/analytics/data-quality')),
    ]);

    return {
      schemaVersion: overviewRes.schemaVersion,
      generatedAt: overviewRes.generatedAt,
      provenance: overviewRes.provenance,
      overview: overviewRes.overview,
      caseTypes: caseTypesRes.caseTypes,
      outcomes: outcomesRes.outcomes,
      trends: trendsRes.trends,
      dataQuality: qualityRes.dataQuality,
    };
  } catch (apiError) {
    // Fallback to static generated artifact if API routes are unavailable
    const staticRes = await fetch(apiUrl('/data/judicial-analytics.json'));
    if (staticRes.ok) {
      return staticRes.json();
    }
    throw apiError instanceof Error ? apiError : new Error('Unable to load judicial analytics.');
  }
}
