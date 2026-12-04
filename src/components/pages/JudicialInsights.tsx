import React, { useEffect, useState, useCallback } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { PageContainer } from '../layout/PageContainer';
import { fetchJudicialAnalytics, JudicialAnalyticsPayload } from '../../services/analyticsService';
import { JudicialAnalyticsBoard } from '../shared/JudicialAnalyticsBoard';

const JudicialInsights = () => {
  const [data, setData] = useState<JudicialAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchJudicialAnalytics();
      setData(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load judicial insights right now.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <PageContainer
      title="Judicial Insights & Legal Data"
      subtitle="Explore validated statutory sentencing patterns, landmark judgments, and historical appellate statistics."
    >
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-14 text-center">
          <Loader2 className="w-10 h-10 animate-spin text-amber-600 mx-auto mb-3" />
          <p className="text-slate-600 text-sm font-medium">Loading judicial analytics...</p>
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-8 flex items-start gap-3">
          <AlertCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-slate-900">Analytics Unavailable</h3>
            <p className="text-sm text-slate-600 mt-1">{error}</p>
            <button
              type="button"
              onClick={load}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try Again
            </button>
          </div>
        </div>
      ) : data ? (
        <JudicialAnalyticsBoard data={data} variant="citizen" />
      ) : null}
    </PageContainer>
  );
};

export default JudicialInsights;
