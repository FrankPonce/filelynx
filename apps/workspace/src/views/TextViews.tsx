import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { FANCY_STYLES, TEXT_LIMITS, smsSegments, textStats } from '@filelynx/core';
import { Callout } from '../components/bits';
import { announce } from '../lib/announce';

const DRAFT_KEY = 'filelynx.text.draft';

/** Text stays in this tab; the draft is kept in sessionStorage so a reload does not lose it. */
function useDraft(): [string, (v: string) => void] {
  const [text, setText] = useState(() => {
    try {
      return sessionStorage.getItem(DRAFT_KEY) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(DRAFT_KEY, text);
      } catch {
        /* storage full or disabled: counting still works */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [text]);
  return [text, setText];
}

function minutes(m: number): string {
  if (m === 0) return '0 s';
  const s = Math.max(1, Math.round(m * 60));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim();
}

const nf = new Intl.NumberFormat();

export function WordCounterView({ focus }: { focus: 'words' | 'characters' }) {
  const [text, setText] = useDraft();
  const deferred = useDeferredValue(text);
  const s = useMemo(() => textStats(deferred), [deferred]);
  const sms = useMemo(() => smsSegments(deferred), [deferred]);
  const primary = focus === 'words' ? { n: s.words, label: 'words' } : { n: s.characters, label: 'characters' };
  const secondary = focus === 'words' ? { n: s.characters, label: 'characters' } : { n: s.words, label: 'words' };

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">Text</p>
        <h1 className="view__title">{focus === 'words' ? 'Word counter' : 'Character counter'}</h1>
        <p className="view__lede">Type or paste text. Counts update as you write. Your text never leaves this tab.</p>
      </div>
      <div className="tool tool--split textc">
        <div className="tool__col">
          <label className="sr-only" htmlFor="textc-input">
            Your text
          </label>
          <textarea id="textc-input" className="textarea textc__input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Start typing or paste your text here…" spellCheck autoFocus />
          <div className="textc__bar">
            <span>
              {nf.format(s.lines)} lines · {nf.format(s.bytesUtf8)} bytes (UTF-8)
            </span>
            {text ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => (setText(''), announce('Text cleared'))}>
                Clear
              </button>
            ) : null}
          </div>
        </div>
        <div className="tool__col tool__col--side">
          <div className="textc__hero" aria-live="polite">
            <p className="textc__big">{nf.format(primary.n)}</p>
            <p className="textc__unit">{primary.label}</p>
            <p className="muted">
              {nf.format(secondary.n)} {secondary.label}
            </p>
          </div>
          <dl className="stats">
            <div>
              <dt>Characters without spaces</dt>
              <dd>{nf.format(s.charactersNoSpaces)}</dd>
            </div>
            <div>
              <dt>Sentences</dt>
              <dd>{nf.format(s.sentences)}</dd>
            </div>
            <div>
              <dt>Paragraphs</dt>
              <dd>{nf.format(s.paragraphs)}</dd>
            </div>
            <div>
              <dt>Reading time</dt>
              <dd>{minutes(s.readingMinutes)}</dd>
            </div>
            <div>
              <dt>Speaking time</dt>
              <dd>{minutes(s.speakingMinutes)}</dd>
            </div>
            <div>
              <dt>Unique words</dt>
              <dd>{nf.format(s.uniqueWords)}</dd>
            </div>
            <div>
              <dt>Average word length</dt>
              <dd>{s.avgWordLength.toFixed(1)} letters</dd>
            </div>
            <div>
              <dt>SMS</dt>
              <dd>
                {sms.segments} part{sms.segments === 1 ? '' : 's'} ({sms.encoding})
              </dd>
            </div>
          </dl>

          <details className="disclosure" open={focus === 'characters'}>
            <summary>Limits</summary>
            <div className="disclosure__body">
              <ul className="limits">
                {TEXT_LIMITS.map((l) => {
                  const used = l.unit === 'words' ? s.words : s.characters;
                  const over = used > l.max;
                  return (
                    <li key={l.id} className={over ? 'is-over' : undefined}>
                      <span>{l.label}</span>
                      <span>
                        {nf.format(used)} / {nf.format(l.max)} {over ? `(${nf.format(used - l.max)} over)` : ''}
                      </span>
                      <meter min={0} max={l.max} low={l.max * 0.9} high={l.max} optimum={0} value={Math.min(used, l.max)} aria-label={`${l.label}: ${used} of ${l.max}`} />
                    </li>
                  );
                })}
              </ul>
              <p className="field__hint">Platforms count differently (X counts every link as 23 characters), so treat these as guides.</p>
            </div>
          </details>

          {s.topWords.length ? (
            <details className="disclosure">
              <summary>Most used words</summary>
              <div className="disclosure__body">
                <ol className="topwords">
                  {s.topWords.map((w) => (
                    <li key={w.word}>
                      <span>{w.word}</span>
                      <span className="muted">
                        {w.count}× · {((w.count / Math.max(1, s.words)) * 100).toFixed(1)}%
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function FancyTextView() {
  const [text, setText] = useState('FileLynx converts anything');
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      announce('Copied');
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  };
  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">Text</p>
        <h1 className="view__title">Fancy text generator</h1>
        <p className="view__lede">Bold, italic, script, gothic and more, made from Unicode characters, so they paste into bios, posts and names where formatting is not allowed.</p>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="fancy-input">
          Your text
        </label>
        <input id="fancy-input" className="input fancy__input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
      </div>
      <ul className="fancy">
        {FANCY_STYLES.map((st) => {
          const out = st.convert(text);
          return (
            <li key={st.id} className="fancy__row">
              <span className="fancy__label">{st.label}</span>
              <span className="fancy__out" lang="und">
                {out || ' '}
              </span>
              <button type="button" className="btn btn--sm" onClick={() => void copy(st.id, out)} aria-label={`Copy ${st.label} text`} disabled={!text}>
                {copied === st.id ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied === st.id ? 'Copied' : 'Copy'}
              </button>
            </li>
          );
        })}
      </ul>
      <Callout tone="info" title="Use it sparingly where accessibility matters">
        Screen readers read many of these characters as mathematical symbols or skip them, and search engines may not match them as words. Keep important information, like names and links, in plain text.
      </Callout>
    </div>
  );
}
