import { useEffect, useState } from 'react';

/**
 * Object URL for a Blob, owned by the effect that created it. Creating the URL in render
 * (useMemo) and revoking it in an effect cleanup breaks under StrictMode's mount/unmount/mount
 * cycle: the cleanup revokes the memoised URL and the image is left with a dead reference.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
