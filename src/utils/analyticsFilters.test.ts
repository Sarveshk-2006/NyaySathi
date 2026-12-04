import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCorpusTrendCube, filterSentencingOffenses } from './analyticsFilters.ts';
import type { CorpusCubeTuple, OffenseDistributionItem } from '../services/analyticsService.ts';

const SAMPLE_CUBE: CorpusCubeTuple[] = [
  [1985, 'civil', 'Accepted', 10],
  [1985, 'criminal', 'Rejected', 5],
  [2005, 'civil', 'Rejected', 20],
  [null, 'unknown', 'Other', 15],
];

test('filterCorpusTrendCube respects year bounds, undated flag, category, and outcome', () => {
  const allIncluded = filterCorpusTrendCube(SAMPLE_CUBE, {
    startYear: 1950,
    endYear: 2010,
    includeUndated: true,
    category: 'all',
    outcome: 'all',
  });
  assert.equal(allIncluded.totalMatching, 50);
  assert.equal(allIncluded.datedMatching, 35);
  assert.equal(allIncluded.undatedMatching, 15);
  assert.equal(allIncluded.byYear.length, 2);

  const civilOnlySince2000 = filterCorpusTrendCube(SAMPLE_CUBE, {
    startYear: 2000,
    endYear: 2010,
    includeUndated: false,
    category: 'civil',
    outcome: 'all',
  });
  assert.equal(civilOnlySince2000.totalMatching, 20);
  assert.equal(civilOnlySince2000.undatedMatching, 0);
  assert.equal(civilOnlySince2000.byYear[0].Rejected, 20);
});

const SAMPLE_OFFENSES: OffenseDistributionItem[] = [
  {
    caseType: 'Fraud',
    count: 29,
    percentage: 5.8,
    ipcSection: '420 IPC',
    primarySentenceType: 'Imprisonment + Fine',
    sentenceBreakdown: { 'Imprisonment + Fine': 29 },
    durationLabels: ['Up to 7 Years'],
    durationYearsApprox: 7,
    recordsWithFine: 29,
    medianFineInr: 50000,
    maxFineInr: 50000,
  },
  {
    caseType: 'Murder',
    count: 26,
    percentage: 5.2,
    ipcSection: '302 IPC',
    primarySentenceType: 'Life Imprisonment',
    sentenceBreakdown: { 'Life Imprisonment': 26 },
    durationLabels: ['Life/Death'],
    durationYearsApprox: 20,
    recordsWithFine: 0,
    medianFineInr: null,
    maxFineInr: null,
  },
];

test('filterSentencingOffenses filters by sentenceType and IPC query accurately', () => {
  const bySentence = filterSentencingOffenses(SAMPLE_OFFENSES, {
    sentenceType: 'Life Imprisonment',
    ipcOrOffenseQuery: '',
  });
  assert.equal(bySentence.totalRecords, 26);
  assert.equal(bySentence.offenses.length, 1);
  assert.equal(bySentence.scatterPoints.length, 0);

  const byIpc = filterSentencingOffenses(SAMPLE_OFFENSES, {
    sentenceType: 'all',
    ipcOrOffenseQuery: '420',
  });
  assert.equal(byIpc.totalRecords, 29);
  assert.equal(byIpc.fineDistribution[0].amountInr, 50000);
  assert.equal(byIpc.scatterPoints.length, 1);
});

