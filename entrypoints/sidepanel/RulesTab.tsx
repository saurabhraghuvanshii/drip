import { useEffect, useState } from 'react';

import type { PanelToPage } from '@/lib/messages';
import { getStorageUsage, setSitePaused } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { AllSites } from './AllSites';
import { ImportExport } from './ImportExport';
import { RuleList } from './RuleList';

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

type View = 'site' | 'all';

/** `site` is null on pages Drip cannot change; only the all-sites view is shown then. */
export function RulesTab(props: {
  site: { hostname: string; rules: Rule[]; paused: boolean } | null;
  sendPreview: (message: PanelToPage) => void;
  onOpenDesign: () => void;
}) {
  const { site } = props;
  const [view, setView] = useState<View>(site ? 'site' : 'all');
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const shown: View = site ? view : 'all';

  useEffect(() => {
    void getStorageUsage().then(setUsage, () => setUsage(null));
  }, [site?.rules]);

  return (
    <div className="tab">
      {site && (
        <div className="segmented" role="radiogroup" aria-label="Show rules for">
          {(
            [
              ['site', 'This site'],
              ['all', 'All sites'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={shown === id}
              className={shown === id ? 'active' : ''}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}

      {shown === 'site' && site ? (
        <>
          <label className="check site-switch">
            <input
              type="checkbox"
              checked={!site.paused}
              onChange={(e) => {
                setError(null);
                setSitePaused(site.hostname, !e.target.checked).catch(() => setError('Could not change that.'));
              }}
            />
            Drip is {site.paused ? 'off' : 'on'} for {site.hostname}
          </label>
          {site.paused && (
            <p className="muted small">None of this site's rules apply until you switch it back on. Nothing is deleted.</p>
          )}
          {site.rules.length === 0 ? (
            <div className="empty">
              <p>Nothing saved for {site.hostname} yet.</p>
              <p className="muted small">
                Describe a change in the AI tab, pick a look in Design, or write CSS. What you keep shows up here.
              </p>
            </div>
          ) : (
            <RuleList
              hostname={site.hostname}
              rules={site.rules}
              editable
              sendPreview={props.sendPreview}
              onOpenDesign={props.onOpenDesign}
              onError={setError}
            />
          )}
          <ImportExport hostname={site.hostname} />
        </>
      ) : (
        <AllSites currentHost={site?.hostname ?? null} />
      )}

      {usage && (
        <p className="muted small">
          Storage: {formatMb(usage.used)} of {formatMb(usage.quota)} used across all sites.
        </p>
      )}
    </div>
  );
}
