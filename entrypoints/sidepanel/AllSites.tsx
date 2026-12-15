import { useEffect, useState } from 'react';

import { deleteSite, listSites, setSitePaused, watchAllSites, type SiteSummary } from '@/lib/storage';

import { ImportExport } from './ImportExport';
import { RuleList } from './RuleList';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Every site Drip has changed, so nothing saved is ever out of reach. */
export function AllSites(props: { currentHost: string | null }) {
  const [sites, setSites] = useState<SiteSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      void listSites().then(
        (next) => !cancelled && setSites(next),
        () => !cancelled && setError('Could not read saved sites.'),
      );
    refresh();
    const unwatch = watchAllSites(refresh);
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);

  const run = async (work: Promise<void>) => {
    setError(null);
    try {
      await work;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  if (!sites) return <p className="muted">Loading…</p>;

  return (
    <div className="all-sites">
      {error && <p className="error">{error}</p>}
      {sites.length === 0 ? (
        <div className="empty">
          <p>No site has been changed yet.</p>
          <p className="muted small">Restyle a page with the AI, Design or CSS tab and it will be listed here.</p>
        </div>
      ) : (
        <ul className="sites">
          {sites.map((site) => {
            const on = site.rules.filter((rule) => rule.enabled).length;
            return (
              <li key={site.hostname} className={site.paused ? 'off' : ''}>
                <div className="rule-head">
                  <button
                    type="button"
                    className="link site-name"
                    aria-expanded={open === site.hostname}
                    onClick={() => setOpen(open === site.hostname ? null : site.hostname)}
                  >
                    {open === site.hostname ? '▾' : '▸'} {site.hostname}
                    {site.hostname === props.currentHost ? ' (this tab)' : ''}
                  </button>
                  <label className="check small">
                    <input
                      type="checkbox"
                      checked={!site.paused}
                      onChange={(e) => void run(setSitePaused(site.hostname, !e.target.checked))}
                    />
                    On
                  </label>
                </div>
                <p className="muted small">
                  {site.rules.length} rule{site.rules.length === 1 ? '' : 's'}, {on} on
                  {site.paused ? ', site switched off' : ''} · {formatSize(site.bytes)}
                </p>
                {open === site.hostname && (
                  <RuleList hostname={site.hostname} rules={site.rules} editable={false} onError={setError} />
                )}
                <div className="actions">
                  {confirming === site.hostname ? (
                    <>
                      <span className="small">Delete everything for this site?</span>
                      <button
                        type="button"
                        className="link danger"
                        onClick={() => {
                          setConfirming(null);
                          void run(deleteSite(site.hostname));
                        }}
                      >
                        Yes, delete
                      </button>
                      <button type="button" className="link" onClick={() => setConfirming(null)}>
                        Keep it
                      </button>
                    </>
                  ) : (
                    <button type="button" className="link danger" onClick={() => setConfirming(site.hostname)}>
                      Delete site
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ImportExport />
    </div>
  );
}
