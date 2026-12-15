import { useState } from 'react';

import { CssTab } from './CssTab';
import { DesignTab } from './DesignTab';
import { RulesTab } from './RulesTab';
import { useActiveSite } from './useActiveSite';
import { usePreview } from './usePreview';
import { useSiteRules } from './useSiteRules';

type Tab = 'design' | 'css' | 'rules';

const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['design', 'Design'],
  ['css', 'CSS'],
  ['rules', 'Rules'],
];

export function App() {
  const active = useActiveSite();
  const hostname = active.site.ok ? active.site.hostname : null;
  const { rules, loaded } = useSiteRules(hostname);
  const preview = usePreview(hostname ? active.tabId : null, active.pageKey);
  const [tab, setTab] = useState<Tab>('design');

  if (!active.site.ok || !hostname) {
    return (
      <main className="app">
        <header className="header">
          <h1>Drip</h1>
        </header>
        <p className="notice">{active.site.ok ? '' : active.site.reason}</p>
      </main>
    );
  }

  return (
    <main className="app">
      <header className="header">
        <h1>Drip</h1>
        <span className="host" title={hostname}>
          {hostname}
        </span>
      </header>
      <nav className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'tab-button active' : 'tab-button'}
            onClick={() => setTab(id)}
          >
            {label}
            {id === 'rules' && rules.length > 0 ? ` (${rules.length})` : ''}
          </button>
        ))}
      </nav>
      {!loaded ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          {/* Kept mounted (hidden) so switching tabs does not lose unsaved design edits. */}
          <div hidden={tab !== 'design'}>
            <DesignTab
              key={hostname}
              hostname={hostname}
              rules={rules}
              previewStatus={preview.status}
              sendPreview={preview.send}
            />
          </div>
          {tab === 'css' && <CssTab hostname={hostname} tabId={active.tabId} />}
          {tab === 'rules' && <RulesTab hostname={hostname} rules={rules} />}
        </>
      )}
    </main>
  );
}
