import { useCallback, useEffect, useRef, useState } from 'react';

import { isPageToPanel, PREVIEW_PORT, type PageToPanel, type PanelToPage } from '@/lib/messages';

export type PreviewStatus = 'connecting' | 'ready' | 'unavailable';

type Port = ReturnType<typeof browser.tabs.connect>;

/**
 * A port to the page's content script. Closing the panel or leaving the tab
 * disconnects it, and the page then drops any unsaved preview by itself.
 * `pageKey` changes on navigation, since that replaces the content script.
 */
export function usePreview(tabId: number | null, pageKey: string | null) {
  const portRef = useRef<Port | null>(null);
  const listeners = useRef(new Set<(message: PageToPanel) => void>());
  const [status, setStatus] = useState<PreviewStatus>('connecting');

  useEffect(() => {
    if (tabId === null || pageKey === null) return;
    setStatus('connecting');
    let port: Port;
    try {
      port = browser.tabs.connect(tabId, { name: PREVIEW_PORT });
    } catch {
      setStatus('unavailable');
      return;
    }
    portRef.current = port;
    port.onMessage.addListener((message: unknown) => {
      if (!isPageToPanel(message)) return;
      if (message.type === 'ready') setStatus('ready');
      else for (const listener of listeners.current) listener(message);
    });
    port.onDisconnect.addListener(() => {
      // Reading lastError marks it handled; it is set when no content script answered.
      void browser.runtime.lastError;
      if (portRef.current === port) portRef.current = null;
      setStatus('unavailable');
    });
    return () => {
      if (portRef.current === port) portRef.current = null;
      port.disconnect();
    };
  }, [tabId, pageKey]);

  const send = useCallback((message: PanelToPage) => {
    try {
      portRef.current?.postMessage(message);
    } catch {
      setStatus('unavailable');
    }
  }, []);

  /** Listen for page events such as a picked element. Returns the unsubscribe. */
  const subscribe = useCallback((listener: (message: PageToPanel) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  return { status, send, subscribe };
}
