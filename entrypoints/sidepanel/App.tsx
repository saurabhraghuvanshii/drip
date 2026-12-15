import { useState } from 'react';

import { checkSettings } from '@/lib/llm';

import { AiTab } from './AiTab';
import { CssTab } from './CssTab';
import { DesignTab } from './DesignTab';
import { RulesTab } from './RulesTab';
import { SettingsTab } from './SettingsTab';
import { useActiveSite } from './useActiveSite';
import { usePreview } from './usePreview';
import { useSettings } from './useSettings';
import { useSiteRules } from './useSiteRules';

type Tab = 'ai' | 'design' | 'css' | 'rules' | 'settings';

const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['ai', 'AI'],
  ['design', 'Design'],
  ['css', 'CSS'],
  ['rules', 'Rules'],
  ['settings', 'Settings'],
];

export function App() {
  const active = useActiveSite();
  const hostname = active.site.ok ? active.site.hostname : null;
  const { rules, loaded } = useSiteRules(hostname);
  const preview = usePreview(hostname ? active.tabId : null, active.pageKey);
  const { settings, loaded: settingsLoaded } = useSettings();
  const [tab, setTab] = useState<Tab>('ai');

  // Settings are global, so they stay reachable on pages Drip cannot style.
  const shown: Tab = hostname ? tab : 'settings';
  const visibleTabs = hostname ? TABS : TABS.filter(([id]) => id === 'settings');

  return (
    <main className="app">
      <header className="header">
        <h1>Drip</h1>
        {hostname && (
          <span className="host" title={hostname}>
            {hostname}
          </span>
        )}
      </header>
      {!active.site.ok && <p className="notice">{active.site.reason}</p>}
      <nav className="tabs" role="tablist">
        {visibleTabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={shown === id}
            className={shown === id ? 'tab-button active' : 'tab-button'}
            onClick={() => setTab(id)}
          >
            {label}
            {id === 'rules' && rules.length > 0 ? ` (${rules.length})` : ''}
          </button>
        ))}
      </nav>
      {shown === 'settings' ? (
        settingsLoaded ? (
          <SettingsTab settings={settings} />
        ) : (
          <p className="muted">Loading…</p>
        )
      ) : !hostname || !loaded ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          {/* Kept mounted (hidden) so switching tabs keeps a request in flight and unsaved edits. */}
          <div hidden={shown !== 'ai'}>
            <AiTab
              key={hostname}
              hostname={hostname}
              tabId={active.tabId}
              rules={rules}
              hasSettings={checkSettings(settings).ok}
              onOpenSettings={() => setTab('settings')}
              previewStatus={preview.status}
              sendPreview={preview.send}
            />
          </div>
          <div hidden={shown !== 'design'}>
            <DesignTab
              key={hostname}
              hostname={hostname}
              rules={rules}
              previewStatus={preview.status}
              sendPreview={preview.send}
            />
          </div>
          {shown === 'css' && <CssTab hostname={hostname} tabId={active.tabId} />}
          {shown === 'rules' && <RulesTab hostname={hostname} rules={rules} />}
        </>
      )}
    </main>
  );
}
