import { useState } from 'react';

import { checkSettings } from '@/lib/llm';
import { setSitePaused } from '@/lib/storage';

import { AiTab } from './AiTab';
import { CssTab } from './CssTab';
import { DesignTab } from './DesignTab';
import { RulesTab } from './RulesTab';
import { SettingsTab } from './SettingsTab';
import { useActiveSite } from './useActiveSite';
import { usePreview } from './usePreview';
import { useTheme } from './theme';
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
  const { rules, paused, loaded } = useSiteRules(hostname);
  const preview = usePreview(hostname ? active.tabId : null, active.pageKey);
  const { settings, loaded: settingsLoaded } = useSettings();
  const [tab, setTab] = useState<Tab>('ai');
  const [theme, setTheme] = useTheme();

  // Settings and the all-sites list are global, so they stay reachable on
  // pages Drip cannot style.
  const globalTabs: Tab[] = ['rules', 'settings'];
  const shown: Tab = hostname || globalTabs.includes(tab) ? tab : 'settings';
  const visibleTabs = hostname ? TABS : TABS.filter(([id]) => globalTabs.includes(id));

  return (
    <main className="app">
      <header className="header">
        <h1>
          <img src="/icon/32.png" alt="" width={18} height={18} className="logo" />
          Drip
        </h1>
        {hostname && (
          <span className="host" title={hostname}>
            {hostname}
          </span>
        )}
      </header>
      {!active.site.ok && active.pageKey !== null && (
        <div className="notice">
          <p>{active.site.reason}</p>
          <p className="muted small">Open a normal website to restyle it. Saved sites are still in Rules.</p>
        </div>
      )}
      {hostname && paused && (
        <p className="notice paused">
          Drip is switched off for this site.{' '}
          <button
            type="button"
            className="link"
            onClick={() => void setSitePaused(hostname, false).catch(() => undefined)}
          >
            Switch on
          </button>
        </p>
      )}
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
      {shown === 'rules' && !hostname ? (
        <RulesTab site={null} sendPreview={preview.send} onOpenDesign={() => setTab('design')} />
      ) : shown === 'settings' ? (
        settingsLoaded ? (
          <SettingsTab settings={settings} theme={theme} onTheme={setTheme} />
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
              // A paused site shows none of its rules, so the model should not build on them.
              rules={paused ? [] : rules}
              hasSettings={checkSettings(settings).ok}
              onOpenSettings={() => setTab('settings')}
              previewStatus={preview.status}
              sendPreview={preview.send}
              subscribe={preview.subscribe}
              screenshot={settings?.sendScreenshot === true}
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
          {shown === 'rules' && (
            <RulesTab
              site={{ hostname, rules, paused }}
              sendPreview={preview.send}
              onOpenDesign={() => setTab('design')}
              ai={
                checkSettings(settings).ok && active.tabId !== null
                  ? { tabId: active.tabId, screenshot: settings?.sendScreenshot === true }
                  : undefined
              }
            />
          )}
        </>
      )}
    </main>
  );
}
