/** Downloads via short-lived object URLs, revoked right after the click. */

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadZip(files: Array<{ name: string; formatId: string; blob: Blob }>, zipName = 'filelynx-results.zip') {
  const [{ zipOutputs }, entries] = await Promise.all([
    import('@filelynx/engines-browser/bundle'),
    Promise.all(files.map(async (f) => ({ name: f.name, formatId: f.formatId, bytes: new Uint8Array(await f.blob.arrayBuffer()) }))),
  ]);
  const zip = zipOutputs(entries);
  downloadBlob(new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }), zipName);
}
