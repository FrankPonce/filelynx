import { useState } from 'react';
import { useObjectUrl } from '../lib/useObjectUrl';

const SIZES_MM = { a4: [210, 297], letter: [215.9, 279.4] } as const;

/**
 * Live diagram of the PDF page: real proportions, the margin drawn to scale and the image
 * placed the way the PDF will place it (fitted, centred). Updates as settings change.
 */
export function PageDiagram({ file, pageSize, orientation, marginMm }: { file: File | null; pageSize: 'a4' | 'letter' | 'fit'; orientation: 'auto' | 'portrait' | 'landscape'; marginMm: number }) {
  const url = useObjectUrl(file);
  const [ratio, setRatio] = useState(4 / 3); // image width / height, known once it loads
  const landscapeImage = ratio > 1;

  let w: number;
  let h: number;
  if (pageSize === 'fit') {
    // Page sized to the image plus margins (the image is placed at 1 px = 1 pt, so use a nominal width).
    const iw = 180;
    const ih = iw / ratio;
    w = iw + 2 * marginMm;
    h = ih + 2 * marginMm;
  } else {
    const [pw, ph] = SIZES_MM[pageSize];
    const land = orientation === 'landscape' || (orientation === 'auto' && landscapeImage);
    [w, h] = land ? [ph, pw] : [pw, ph];
  }
  // Margin as a share of the page width; the CSS turns it into container units of the page itself.
  const margin = String((marginMm / w) * 100);
  const label = pageSize === 'fit' ? 'Page fitted to the image' : `${pageSize === 'a4' ? 'A4' : 'US Letter'} · ${Math.round(w)} × ${Math.round(h)} mm`;

  return (
    <figure className="pagediag" aria-label={`Preview: ${label}, ${marginMm} mm margin`}>
      <div className="pagediag__frame">
        <div className="pagediag__page" style={{ aspectRatio: `${w} / ${h}`, ['--m' as string]: margin }}>
          <div className="pagediag__content">{url ? <img src={url} alt="" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))} /> : null}</div>
        </div>
      </div>
      <figcaption className="pagediag__caption">
        {label} · {marginMm} mm margin
      </figcaption>
    </figure>
  );
}
