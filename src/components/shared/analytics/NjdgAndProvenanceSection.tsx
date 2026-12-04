import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  ExternalLink,
  FileWarning,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import type { JudicialAnalyticsPayload } from '../../../services/analyticsService';

interface NjdgSectionProps {
  data: JudicialAnalyticsPayload;
  liveCourtCaseCount: number;
}

export const NjdgReferenceSection: React.FC<NjdgSectionProps> = ({ data, liveCourtCaseCount }) => {
  const njdg = data.overview.njdgStatus;
  const corpus = data.overview.historicalCorpus;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400 shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-serif font-bold text-slate-900">
                  NJDG — National Judicial Data Grid
                </h4>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  {njdg?.statusLabel ?? 'Not Connected (Reference Only)'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
                {njdg?.explanation ??
                  'NyaySathi contains zero imported NJDG records or live NJDG API feeds. Official NJDG statistics are referenced externally without mixing them into NyaySathi datasets.'}
              </p>
            </div>
          </div>

          <a
            href={njdg?.officialPortalUrl ?? 'https://njdg.ecourts.gov.in/njdg_v3/'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors shadow-sm shrink-0"
          >
            Open Official NJDG Portal
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {(njdg?.njdgScopeDimensions || []).map((item) => (
            <div
              key={item.dimension}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-1"
            >
              <div className="text-xs font-bold text-slate-900">{item.dimension}</div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border-t-4 border-slate-900 border-x border-b border-slate-200 shadow-sm p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-800">1. NyaySathi Datasets</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
              Verified Local
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">
            Historical Appellate &amp; Statutory Data
          </h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            {corpus?.totalIndexedDocs?.toLocaleString('en-IN') ?? '43,744'} Jud-IPL judgments (
            {corpus?.yearRange?.min ?? 1950}–{corpus?.yearRange?.max ?? 2010}),{' '}
            {data.overview.sentencingDatasetRecords} sentencing brackets,{' '}
            {data.overview.ipcStatutorySectionsCount} IPC sections &amp; {data.overview.landmarkCasesCount} landmark SC cases.
          </p>
        </div>

        <div className="bg-white rounded-2xl border-t-4 border-amber-500 border-x border-b border-slate-200 shadow-sm p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-amber-800">2. App Court Docket</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Live Firestore
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">NyaySathi Portal Cases</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            Synced records in Firestore <code>cases</code> collection:{' '}
            <strong className="text-slate-900">{liveCourtCaseCount}</strong> case(s). Reflects active portal workflow entries only.
          </p>
        </div>

        <div className="bg-white rounded-2xl border-t-4 border-slate-400 border-x border-b border-slate-200 shadow-sm p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-700">3. Official NJDG v3</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Not Imported
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">e-Courts National Grid</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            Zero pending-case totals or live disposal feeds are imported locally. No NJDG figures are estimated or simulated here.
          </p>
        </div>
      </div>
    </div>
  );
};

interface DataProvenanceSectionProps {
  data: JudicialAnalyticsPayload;
}

export const DataProvenanceSection: React.FC<DataProvenanceSectionProps> = ({ data }) => {
  const [auditView, setAuditView] = useState<'sources' | 'quality'>('sources');
  const { provenance, dataQuality } = data;

  return (
    <div className="space-y-4">
      {/* Sub-Switch Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => setAuditView('sources')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
              auditView === 'sources' ? 'bg-slate-900 text-amber-400 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Dataset Provenance Matrix (6)
          </button>
          <button
            type="button"
            onClick={() => setAuditView('quality')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
              auditView === 'quality' ? 'bg-slate-900 text-amber-400 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Quality Warnings &amp; Column Profiles (4)
          </button>
        </div>
        <span className="text-xs text-slate-500">
          {dataQuality.firCsvVsJsonDiscrepancyNote}
        </span>
      </div>

      {auditView === 'sources' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-900 text-white uppercase">
                <tr>
                  <th className="py-2.5 px-4">Source Dataset</th>
                  <th className="py-2.5 px-4">Classification</th>
                  <th className="py-2.5 px-4">Verified Count</th>
                  <th className="py-2.5 px-4">Analytical Role &amp; Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {provenance.datasetsEvaluated.map((ds) => (
                  <tr key={ds.id} className="hover:bg-amber-50/40">
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900">{ds.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{ds.file}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-800 border border-slate-200 whitespace-nowrap">
                        {ds.sourceStatus === 'computed_from_v2_corpus'
                          ? 'Cleaned / Indexed Corpus'
                          : 'Original Source File'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-bold text-slate-900">
                      {ds.recordCount !== null ? ds.recordCount.toLocaleString('en-IN') : 'N/A'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{ds.scopeLimitation}</td>
                  </tr>
                ))}
                <tr className="bg-amber-50/50">
                  <td className="py-2.5 px-4">
                    <div className="font-bold text-slate-900">cleaned_sentences.csv</div>
                    <div className="text-[11px] font-mono text-slate-500">D:\Nyay-Sathi\cleaned_sentences.csv</div>
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap">
                      Excluded Duplicate
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-bold text-slate-800">500 (Excluded)</td>
                  <td className="py-2.5 px-4 text-slate-600">
                    100% overlap of CASE1000–CASE1499 with Indian_Court_Sentences_500.csv; excluded from aggregate totals.
                  </td>
                </tr>
                <tr className="bg-slate-50/60">
                  <td className="py-2.5 px-4">
                    <div className="font-bold text-slate-900">NJDG e-Courts Portal (v3)</div>
                    <div className="text-[11px] font-mono text-slate-500">https://njdg.ecourts.gov.in/njdg_v3/</div>
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                      External Reference
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-bold text-slate-700">0 Imported</td>
                  <td className="py-2.5 px-4 text-slate-600">
                    National pendency &amp; backlog reference; zero imported NJDG records in NyaySathi.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-amber-50/80 rounded-2xl border-l-4 border-amber-500 shadow-sm p-4">
            <h4 className="text-sm font-serif font-bold text-slate-900 flex items-center gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Dataset Quality Warnings &amp; Analytical Boundaries
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {dataQuality.globalWarnings.map((w, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <FileWarning className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {dataQuality.profiles.map((prof) => (
              <div key={prof.datasetId} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <div className="flex items-center justify-between mb-1.5">
                  <h5 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    {prof.fileName}
                  </h5>
                  <span className="text-[11px] bg-slate-900 text-amber-400 px-2 py-0.5 rounded-full font-semibold">
                    {prof.totalRecords} raw rows
                  </span>
                </div>
                {prof.decision && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 p-2 rounded-lg border border-amber-200 mb-1.5">
                    {prof.decision}
                  </p>
                )}
                {prof.anomaliesDetected && (
                  <ul className="space-y-0.5 text-[11px] text-slate-600 list-disc list-inside leading-relaxed">
                    {prof.anomaliesDetected.map((a: string, i: number) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
                {prof.duplicateKeys && prof.duplicateKeys.length > 0 && (
                  <p className="text-[11px] text-slate-600 mt-1.5">
                    Deduplicated key(s): <span className="font-mono">{prof.duplicateKeys.join(', ')}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
