import { useId, useState, type ReactNode } from 'react';

import type { FontChoice, ImageAsset } from '@/lib/design';
import { GENERIC_FONTS, POPULAR_FONTS } from '@/lib/fonts';

import { fetchImageAsDataUrl, fontToDataUrl, imageToDataUrl } from './files';
import { useInstalledFonts } from './useInstalledFonts';

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function Section(props: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="section" open={props.open}>
      <summary>{props.title}</summary>
      <div className="section-body">{props.children}</div>
    </details>
  );
}

export function Row(props: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="row">
      <label htmlFor={props.htmlFor}>{props.label}</label>
      <div className="row-control">{props.children}</div>
    </div>
  );
}

export function ColorField(props: { label: string; value: string | null; onChange: (value: string | null) => void }) {
  const id = useId();
  return (
    <Row label={props.label} htmlFor={id}>
      <input
        id={id}
        type="color"
        value={props.value ?? '#888888'}
        className={props.value ? '' : 'unset'}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.value ? (
        <button type="button" className="link" onClick={() => props.onChange(null)}>
          Clear
        </button>
      ) : (
        <span className="muted small">Page default</span>
      )}
    </Row>
  );
}

export function RangeField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <Row label={props.label} htmlFor={id}>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        onDoubleClick={() => props.onChange(props.defaultValue)}
        title="Double-click to reset"
      />
      <span className="value">
        {props.value}
        {props.unit}
      </span>
    </Row>
  );
}

export function SelectField<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Row label={props.label} htmlFor={id}>
      <select
        id={id}
        value={props.value}
        onChange={(e) => {
          const match = props.options.find(([value]) => value === e.target.value);
          if (match) props.onChange(match[0]);
        }}
      >
        {props.options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function CheckField(props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  );
}

export function ImageField(props: {
  label: string;
  hint?: string;
  value: ImageAsset | null;
  onChange: (value: ImageAsset | null) => void;
}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<ImageAsset>) => {
    setBusy(true);
    setError(null);
    try {
      props.onChange(await work());
      setUrl('');
    } catch (e: unknown) {
      setError(errorText(e, 'Could not load the image.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field-block">
      <div className="field-label">{props.label}</div>
      {props.hint && <div className="muted small">{props.hint}</div>}
      {props.value ? (
        <div className="asset">
          <img src={props.value.dataUrl} alt="" />
          <span className="asset-name">{props.value.name}</span>
          <button type="button" className="link" onClick={() => props.onChange(null)}>
            Remove
          </button>
        </div>
      ) : null}
      <input
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp,image/svg+xml"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void run(async () => ({ name: file.name, dataUrl: await imageToDataUrl(file) }));
        }}
      />
      <div className="inline">
        <input
          type="url"
          placeholder="…or paste an image / GIF URL"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button type="button" disabled={busy || !url.trim()} onClick={() => void run(() => fetchImageAsDataUrl(url.trim()))}>
          {busy ? '…' : 'Load'}
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

function fontKey(font: FontChoice): string {
  if (font.kind === 'family') return `family:${font.family}`;
  return font.kind;
}

export function FontField(props: { label: string; value: FontChoice; onChange: (value: FontChoice) => void }) {
  const id = useId();
  const installed = useInstalledFonts();
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);

  const known = new Set<string>([...GENERIC_FONTS, ...POPULAR_FONTS, ...installed.fonts]);
  const current = props.value;

  return (
    <div className="field-block">
      <Row label={props.label} htmlFor={id}>
        <select
          id={id}
          value={fontKey(current)}
          onChange={(e) => {
            const value = e.target.value;
            if (value === 'none') props.onChange({ kind: 'none' });
            else if (value.startsWith('family:')) props.onChange({ kind: 'family', family: value.slice(7) });
          }}
        >
          <option value="none">Page default</option>
          {current.kind === 'upload' && <option value="upload">Uploaded: {current.name}</option>}
          {current.kind === 'family' && !known.has(current.family) && (
            <option value={fontKey(current)}>{current.family}</option>
          )}
          <optgroup label="Generic">
            {GENERIC_FONTS.map((name) => (
              <option key={name} value={`family:${name}`} style={{ fontFamily: name }}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Popular (if installed)">
            {POPULAR_FONTS.map((name) => (
              <option key={name} value={`family:${name}`} style={{ fontFamily: `"${name}"` }}>
                {name}
              </option>
            ))}
          </optgroup>
          {installed.fonts.length > 0 && (
            <optgroup label={`Installed on this computer (${installed.fonts.length})`}>
              {installed.fonts.map((name) => (
                <option key={name} value={`family:${name}`} style={{ fontFamily: `"${name}"` }}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Row>
      <div className="inline">
        <input
          type="text"
          placeholder="Any font name…"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
        <button
          type="button"
          disabled={!custom.trim()}
          onClick={() => {
            props.onChange({ kind: 'family', family: custom.trim() });
            setCustom('');
          }}
        >
          Use
        </button>
      </div>
      <div className="inline">
        {installed.supported && installed.fonts.length === 0 && (
          <button type="button" onClick={() => void installed.load()} disabled={installed.loading}>
            {installed.loading ? 'Loading…' : 'List my installed fonts'}
          </button>
        )}
        <label className="file-button">
          Upload font file
          <input
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setError(null);
              fontToDataUrl(file)
                .then((dataUrl) => props.onChange({ kind: 'upload', name: file.name, dataUrl }))
                .catch((err: unknown) => setError(errorText(err, 'Could not read the font.')));
            }}
          />
        </label>
      </div>
      {(error ?? installed.error) && <p className="error small">{error ?? installed.error}</p>}
    </div>
  );
}
