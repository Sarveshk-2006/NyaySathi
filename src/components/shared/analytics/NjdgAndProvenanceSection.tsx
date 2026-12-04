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
            <div className="p-3 rounded-xl bg-slate-900 text-amber-400 shrink-0 shadow-sm">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-serif font-bold text-slate-900">
                  NJDG — National Judicial Data Grid
                </h4>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  {njdg?.statusLabel ?? 'Not Connected (Reference Only)'}
                </span>
              </div>
              <p className="text-sm text-slate-600 mt-1.5 max-w-3xl leading-relaxed">
                {njdg?.explanation ??
                  'NyaySathi does not currently store imported NJDG CSV/JSON records or connect to a live NJDG API. Official NJDG statistics are referenced externally without mixing them into NyaySathi datasets.'}
              </p>
            </div>
          </div>

          <a
            href={njdg?.officialPortalUrl ?? 'https://njdg.ecourts.gov.in/njdg_v3/'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors shadow-sm shrink-0"
          >
            Open Official NJDG Portal
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        {/* Why NJDG Matters */}
        <div className="mt-5">
          <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
            Role of Official NJDG in National Pendency &amp; Delay Analytics
          </h5>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(njdg?.njdgScopeDimensions || []).map((item) => (
              <div
                key={item.dimension}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-1.5"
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
        <div className="bg-white rounded-2xl border-t-4 border-slate-900 border-x border-b border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-800">1. NyaySathi Datasets</span>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800">
              Verified Local
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">
            Historical Appellate &amp; Statutory Data
          </h5>
          <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside leading-relaxed">
            <li>
              {corpus?.totalIndexedDocs?.toLocaleString('en-IN') ?? '43,744'} Jud-IPL judgments (
              {corpus?.yearRange?.min ?? 1950}–{corpus?.yearRange?.max ?? 2010})
            </li>
            <li>{data.overview.sentencingDatasetRecords} statutory sentencing reference records</li>
            <li>{data.overview.ipcStatutorySectionsCount} unique IPC sections</li>
            <li>{data.overview.landmarkCasesCount} curated landmark SC cases</li>
          </ul>
        </div>

        <div className="bg-white rounded-2xl border-t-4 border-amber-500 border-x border-b border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-amber-800">2. App Court Docket</span>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Live Firestore
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">NyaySathi Portal Case Collection</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            Synced records in Firestore <code>cases</code> collection:{' '}
            <strong className="text-slate-900">{liveCourtCaseCount}</strong> case(s). Reflects active NyaySathi portal workflow entries only, not national court statistics.
          </p>
        </div>

        <div className="bg-white rounded-2xl border-t-4 border-slate-400 border-x border-b border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-700">3. Official NJDG v3</span>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Not Imported
            </span>
          </div>
          <h5 className="text-sm font-serif font-bold text-slate-900">e-Courts Pending &amp; Disposal Grid</h5>
          <p className="text-xs text-slate-600 leading-relaxed">
            Zero pending-case totals, age-wise backlog tables, or live disposal feeds are imported locally. No NJDG figures are simulated or estimated here.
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
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-slate-900 text-amber-400">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-lg font-serif font-bold text-slate-900">
              Data Sources, Provenance &amp; Scope Boundaries
            </h4>
            <p className="text-xs text-slate-500">
              Distinguishing primary datasets, cleaned indexes, excluded duplicates, and unimported external references
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900 text-white uppercase">
              <tr>
                <th className="py-3 px-4">Source Dataset</th>
                <th className="py-3 px-4">Classification</th>
                <th className="py-3 px-4">Verified Count</th>
                <th className="py-3 px-4">Analytical Role &amp; Limitations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {provenance.datasetsEvaluated.map((ds) => (
                <tr key={ds.id} className="hover:bg-amber-50/40 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">{ds.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{ds.file}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2.5 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-800 border border-slate-200 whitespace-nowrap">
                      {ds.sourceStatus === 'computed_from_v2_corpus'
                        ? 'Cleaned / Indexed Corpus'
                        : 'Original Source File'}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-bold text-slate-900">
                    {ds.recordCount !== null ? ds.recordCount.toLocaleString('en-IN') : 'N/A'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 leading-relaxed">{ds.scopeLimitation}</td>
                </tr>
              ))}
              <tr className="bg-amber-50/50">
                <td className="py-3 px-4">
                  <div className="font-bold text-slate-900">cleaned_sentences.csv</div>
                  <div className="text-[11px] font-mono text-slate-500">D:\Nyay-Sathi\cleaned_sentences.csv</div>
                </td>
                <td className="py-3 px-4">
                  <span className="px-2.5 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap">
                    Excluded Duplicate
                  </span>
                </td>
                <td className="py-3 px-4 font-bold text-slate-800">500 (Excluded)</td>
                <td className="py-3 px-4 text-slate-600 leading-relaxed">
                  100% overlap of CASE1000–CASE1499 with Indian_Court_Sentences_500.csv; excluded from all aggregate totals.
                </td>
              </tr>
              <tr className="bg-slate-50/60">
                <td className="py-3 px-4">
                  <div className="font-bold text-slate-900">NJDG e-Courts Portal (v3)</div>
                  <div className="text-[11px] font-mono text-slate-500">https://njdg.ecourts.gov.in/njdg_v3/</div>
                </td>
                <td className="py-3 px-4">
                  <span className="px-2.5 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                    External Reference
                  </span>
                </td>
                <td className="py-3 px-4 font-bold text-slate-700">0 Imported</td>
                <td className="py-3 px-4 text-slate-600 leading-relaxed">
                  Authoritative national pendency &amp; court backlog reference; no NJDG data is locally imported or connected.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Quality Warnings & Column Profiles */}
      <div className="bg-amber-50/80 rounded-2xl border-l-4 border-amber-500 shadow-sm p-6">
        <h4 className="text-lg font-serif font-bold text-slate-900 flex items-center gap-2 mb-3">
          <AlertTriangle className="w-5 h-5 text-amber-700" />
          Dataset Quality Warnings &amp; Analytical Boundaries
        </h4>
        <ul className="space-y-2 text-sm text-slate-700">
          {dataQuality.globalWarnings.map((w, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <FileWarning className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-600 mt-4 pt-3 border-t border-amber-200">
          {dataQuality.firCsvVsJsonDiscrepancyNote}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {dataQuality.profiles.map((prof) => (
          <div key={prof.datasetId} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between mb-2">
              <h5 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                {prof.fileName}
              </h5>
              <span className="text-xs bg-slate-900 text-amber-400 px-2.5 py-0.5 rounded-full font-semibold">
                {prof.totalRecords} raw rows
              </span>
            </div>
            {prof.decision && (
              <p className="text-xs text-amber-900 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mb-2">
                {prof.decision}
              </p>
            )}
            {prof.anomaliesDetected && (
              <ul className="space-y-1 text-xs text-slate-600 mt-2 list-disc list-inside leading-relaxed">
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
