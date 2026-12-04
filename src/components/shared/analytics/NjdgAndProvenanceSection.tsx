import React from 'react';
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
    <div className="space-y-6">
      {/* Honest NJDG Integration Status Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-blue-50 text-blue-800 shrink-0">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-bold text-slate-900">
                  NJDG — National Judicial Data Grid (Reference &amp; Integration Status)
                </h4>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  {njdg?.statusLabel ?? 'Not Connected (Reference Only)'}
                </span>
              </div>
              <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">
                {njdg?.explanation ??
                  'NyaySathi does not currently store imported NJDG CSV/JSON records or connect to a live NJDG API. Official NJDG statistics are referenced externally without mixing them into NyaySathi datasets.'}
              </p>
            </div>
          </div>

          <a
            href={njdg?.officialPortalUrl ?? 'https://njdg.ecourts.gov.in/njdg_v3/'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors shrink-0"
          >
            Open Official NJDG Portal
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Why NJDG Matters for Judicial Analytics */}
        <div className="mt-5">
          <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
            Why NJDG Is Essential for National Judicial Pendency Analytics
          </h5>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(njdg?.njdgScopeDimensions || []).map((item) => (
              <div
                key={item.dimension}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
              >
                <div className="text-xs font-bold text-slate-900">{item.dimension}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Explicit 3-Way Data Boundary Separation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-teal-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-teal-800">1. NyaySathi Datasets</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
              Verified Local
            </span>
          </div>
          <h5 className="text-sm font-bold text-slate-900">
            Historical Appellate &amp; Statutory Analytics
          </h5>
          <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
            <li>
              {corpus?.totalIndexedDocs?.toLocaleString('en-IN') ?? '43,744'} Jud-IPL judgments (
              {corpus?.yearRange?.min ?? 1950}–{corpus?.yearRange?.max ?? 2010})
            </li>
            <li>{data.overview.sentencingDatasetRecords} statutory sentencing template records</li>
            <li>{data.overview.ipcStatutorySectionsCount} unique IPC sections (FIR-IPC reference)</li>
            <li>{data.overview.landmarkCasesCount} curated landmark SC cases</li>
          </ul>
        </div>

        <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-blue-800">2. App Court Docket</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
              Live Firestore
            </span>
          </div>
          <h5 className="text-sm font-bold text-slate-900">NyaySathi Portal Case Collection</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            Currently synced records in Firestore <code>cases</code> collection:{' '}
            <strong className="text-slate-900">{liveCourtCaseCount}</strong> case(s). These reflect Court Portal workflow entries inside NyaySathi, not national court statistics.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-700">3. Official NJDG v3</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Not Imported
            </span>
          </div>
          <h5 className="text-sm font-bold text-slate-900">e-Courts National Pending &amp; Disposal Data</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            No pending-case totals, age-wise backlog tables, or court-wise disposal counts are imported locally. Zero NJDG metrics are estimated or simulated on this dashboard.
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
  const { provenance, dataQuality } = data;

  return (
    <div className="space-y-6">
      {/* Data Sources & Roles Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <Database className="w-5 h-5 text-teal-700" />
          <div>
            <h4 className="text-base font-bold text-slate-900">
              Data Sources, Provenance &amp; Scope Boundaries
            </h4>
            <p className="text-xs text-slate-500">
              Distinguishing primary datasets, cleaned/indexed derivatives, excluded duplicates, and unimported external references
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase border-y border-slate-200">
              <tr>
                <th className="py-3 px-3">Source Dataset</th>
                <th className="py-3 px-3">Classification</th>
                <th className="py-3 px-3">Verified Count</th>
                <th className="py-3 px-3">Analytical Role &amp; Limitations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {provenance.datasetsEvaluated.map((ds) => (
                <tr key={ds.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-3">
                    <div className="font-bold text-slate-900">{ds.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{ds.file}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full font-semibold bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
                      {ds.sourceStatus === 'computed_from_v2_corpus'
                        ? 'Cleaned / Indexed Corpus'
                        : 'Original Source File'}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-900">
                    {ds.recordCount !== null ? ds.recordCount.toLocaleString('en-IN') : 'N/A'}
                  </td>
                  <td className="py-3 px-3 text-slate-600">{ds.scopeLimitation}</td>
                </tr>
              ))}
              <tr className="bg-amber-50/40">
                <td className="py-3 px-3">
                  <div className="font-bold text-slate-900">cleaned_sentences.csv</div>
                  <div className="text-[11px] font-mono text-slate-500">D:\Nyay-Sathi\cleaned_sentences.csv</div>
                </td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                    Excluded Duplicate
                  </span>
                </td>
                <td className="py-3 px-3 font-bold text-slate-700">500 (Excluded)</td>
                <td className="py-3 px-3 text-slate-600">
                  100% overlap of CASE1000–CASE1499 with Indian_Court_Sentences_500.csv; excluded from all aggregate totals.
                </td>
              </tr>
              <tr className="bg-slate-50/50">
                <td className="py-3 px-3">
                  <div className="font-bold text-slate-900">NJDG e-Courts Portal (v3)</div>
                  <div className="text-[11px] font-mono text-slate-500">https://njdg.ecourts.gov.in/njdg_v3/</div>
                </td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                    External Reference
                  </span>
                </td>
                <td className="py-3 px-3 font-bold text-slate-700">0 Imported</td>
                <td className="py-3 px-3 text-slate-600">
                  Authoritative national pendency &amp; court backlog reference; no NJDG data is locally imported or connected.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Quality Warnings & Column Profiles */}
      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-6">
        <h4 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          Dataset Quality Warnings &amp; Analytical Boundaries
        </h4>
        <ul className="space-y-2 text-sm text-slate-700">
          {dataQuality.globalWarnings.map((w, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <FileWarning className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-100">
          {dataQuality.firCsvVsJsonDiscrepancyNote}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {dataQuality.profiles.map((prof) => (
          <div key={prof.datasetId} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between mb-2">
              <h5 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <ShieldCheck className="w-4 h-4 text-teal-700" />
                {prof.fileName}
              </h5>
              <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-medium">
                {prof.totalRecords} raw rows
              </span>
            </div>
            {prof.decision && (
              <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mb-2">
                {prof.decision}
              </p>
            )}
            {prof.anomaliesDetected && (
              <ul className="space-y-1 text-xs text-slate-600 mt-2 list-disc list-inside">
                {prof.anomaliesDetected.map((a: string, i: number) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
            {prof.duplicateKeys && prof.duplicateKeys.length > 0 && (
              <p className="text-xs text-slate-600 mt-2">
                Duplicate key(s) deduplicated: <span className="font-mono">{prof.duplicateKeys.join(', ')}</span>
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

