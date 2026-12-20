/**
 * Browser file helpers (PLAN.md 3.10): File System Access API on desktop Chrome when available,
 * otherwise a download link (Android Chrome) and a hidden file input.
 */

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}
interface WritableFile {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}
interface SaveFileHandle {
  readonly name: string;
  createWritable(): Promise<WritableFile>;
}
type ShowSaveFilePicker = (options: SaveFilePickerOptions) => Promise<SaveFileHandle>;

export interface SaveRequest {
  readonly name: string;
  readonly text: string;
  readonly mime: string;
  readonly description: string;
  readonly extension: string;
}

/** Saves text; resolves to the file name used, or null when the user cancelled the dialog. */
export async function saveTextFile(req: SaveRequest): Promise<string | null> {
  const blob = new Blob([req.text], { type: req.mime });
  const picker = (window as unknown as { showSaveFilePicker?: ShowSaveFilePicker }).showSaveFilePicker;
  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName: req.name,
        types: [{ description: req.description, accept: { [req.mime]: [req.extension] } }],
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return handle.name;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null;
      // Picker not allowed here (e.g. inside an iframe): fall back to a download.
      if (!(e instanceof DOMException && (e.name === 'SecurityError' || e.name === 'NotAllowedError'))) throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = req.name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke later: Android Chrome reads the blob asynchronously after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return req.name;
}

export interface OpenedFile {
  readonly name: string;
  readonly text: string;
}

/** UTF-8 if the bytes are valid UTF-8, else the legacy code page (older DXF files use ANSI_1250 here). */
export function decodeText(bytes: ArrayBuffer, legacyEncoding: string | null): string {
  if (!legacyEncoding) return new TextDecoder('utf-8').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(legacyEncoding).decode(bytes);
  }
}

/**
 * Lets the user pick a file and reads it as text; null when cancelled. accept = null shows all
 * files (Android maps unknown extensions such as .dxf to no MIME type and could grey them out).
 */
export function openTextFile(accept: string | null, legacyEncoding: string | null = null): Promise<OpenedFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = () => input.remove();
    input.addEventListener('cancel', () => {
      done();
      resolve(null);
    });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      done();
      if (!file) return resolve(null);
      file.arrayBuffer().then((b) => resolve({ name: file.name, text: decodeText(b, legacyEncoding) }), reject);
    });
    input.click();
  });
}
