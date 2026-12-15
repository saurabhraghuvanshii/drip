import { useRef, useState } from 'react';

import { exportFileName, parseDripFile, type ParsedTheme } from '@/lib/export';
import { exportSites, importSites } from '@/lib/storage';

/** Exports can hold many megabytes of GIFs; refuse anything absurd before reading it. */
const MAX_IMPORT_BYTES = 150 * 1024 * 1024;

/** Save JSON as a file. A blob link needs no "downloads" permission. */
export function downloadJson(file: unknown, name: string): void {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Export one site (`hostname`) or all sites, and import a Drip file. */
export function ImportExport(props: { hostname?: string; onTheme?: (theme: ParsedTheme) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const onExport = async () => {
    setStatus(null);
    try {
      const file = await exportSites(props.hostname ? [props.hostname] : undefined);
      const count = Object.keys(file.sites).length;
      if (count === 0) {
        setStatus({ ok: false, text: 'Nothing to export yet.' });
        return;
      }
      downloadJson(file, exportFileName(new Date(), props.hostname));
      setStatus({ ok: true, text: `Exported ${plural(count, 'site')}. The file never includes your API key.` });
    } catch (e: unknown) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not export.' });
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    setStatus(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus({ ok: false, text: 'That file is too large to be a Drip export.' });
      return;
    }
    setBusy(true);
    try {
      const parsed = parseDripFile(await file.text());
      if (!parsed.ok) {
        setStatus({ ok: false, text: parsed.reason });
        return;
      }
      if (parsed.kind === 'theme') {
        // A theme belongs to whichever site it is applied to, and is previewed first.
        if (props.onTheme) props.onTheme(parsed.value);
        else setStatus({ ok: false, text: 'That is a theme. Open the site you want it on, then import it from Rules → This site.' });
        return;
      }
      const result = await importSites(parsed.value);
      const parts = [`Imported ${plural(result.added, 'rule')} on ${plural(result.sites, 'site')}.`];
      if (result.skipped) parts.push(`${plural(result.skipped, 'rule')} already here, skipped.`);
      if (result.invalid) parts.push(`${result.invalid} invalid or unsafe, skipped.`);
      if (result.error) parts.push(`Stopped early: ${result.error}`);
      setStatus({ ok: !result.error, text: parts.join(' ') });
    } catch (e: unknown) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not import.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="import-export">
      <div className="actions">
        <button type="button" onClick={() => void onExport()} disabled={busy}>
          {props.hostname ? 'Export this site' : 'Export all'}
        </button>
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Importing…' : 'Import…'}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
      </div>
      {status && <p className={status.ok ? 'muted small' : 'error small'}>{status.text}</p>}
    </div>
  );
}
