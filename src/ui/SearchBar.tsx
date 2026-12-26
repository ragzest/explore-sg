import { useEffect, useId, useRef, useState } from 'react';
import { KIND_NAMES, type Hit } from '../search';
import { Icon } from './icons';

export interface SearchProps {
  /** Null when the lists did not load. */
  find(q: string): Promise<Hit[] | null>;
  onOpen?(): void; onPick(h: Hit): void;
  label?: string; hint?: string; icon?: string;
  /** What the field shows before anybody types. */ value?: string;
  /** Offered while the field is empty. */ ideas?: Hit[];
  /** Takes the keys / and Ctrl+K. */ main?: boolean; focus?: boolean;
}

export function SearchBar({ find, onOpen, onPick, label = 'Search Singapore', hint = 'Where to? Address, postal code, block or place', icon = 'search', value = '', ideas, main, focus }: SearchProps) {
  const [q, setQ] = useState(value), [typed, setTyped] = useState(false), [open, setOpen] = useState(false), [at, setAt] = useState(0), [found, setFound] = useState<{ q: string; hits: Hit[] | null } | null>(null);
  const input = useRef<HTMLInputElement>(null), hurry = useRef(false), last = useRef<Hit | null>(null), id = useId(), ask = useRef(find);
  ask.current = find;
  useEffect(() => { setQ(value); setTyped(false); }, [value]);
  useEffect(() => { if (focus) input.current?.focus(); }, [focus]);
  useEffect(() => {
    if (!typed || !q.trim()) { setFound(null); return; }
    let old = false;
    void ask.current(q).then((hits) => { if (!old) setFound({ q, hits }); });
    return () => { old = true; };
  }, [q, typed]);
  const searching = typed && !!q.trim(), hits = searching ? found?.hits ?? [] : ideas ?? [];
  const pick = (h?: Hit) => { if (!h) return; hurry.current = false; last.current = h; onPick(h); setQ(h.label); setTyped(false); setOpen(false); input.current?.blur(); };
  // Somebody pressed Enter before the answer was there
  useEffect(() => { if (hurry.current && found?.q === q && found.hits?.length) pick(found.hits[0]); });
  useEffect(() => {
    if (!main) return;
    const key = (e: KeyboardEvent) => {
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !(document.activeElement instanceof HTMLInputElement)) { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [main]);
  const list = open && (searching || hits.length > 0);
  return (
    <div className="search" role="search">
      <label className="panel field">
        <Icon name={icon} />
        <input
          ref={input} value={q} placeholder={hint} aria-label={label} role="combobox" aria-expanded={list} aria-controls={id} aria-activedescendant={list && hits[at] ? `${id}${at}` : undefined} autoComplete="off" spellCheck={false}
          onFocus={(e) => { onOpen?.(); setOpen(true); setAt(0); e.target.select(); }} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setTyped(true); setAt(0); setOpen(true); hurry.current = false; }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter') { if (searching && found?.q !== q) hurry.current = true; else if (searching || at > 0) pick(hits[at]); else if (last.current?.label === q) pick(last.current); }
            if (e.key === 'Escape') { e.stopPropagation(); input.current?.blur(); }
          }}
        />
        {q ? <button className="bare" aria-label="Clear" onMouseDown={(e) => { e.preventDefault(); setQ(''); setTyped(true); input.current?.focus(); }}><Icon name="close" size={16} /></button> : main ? <kbd>/</kbd> : null}
      </label>
      {list && (
        <ul className="panel hits" id={id} role="listbox">
          {hits.map((h, i) => (
            <li key={`${h.kind}${h.label}${h.x}${h.y}`} id={`${id}${i}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(h); }}>
              <span>{h.label}</span><small>{h.note ?? KIND_NAMES[h.kind]}</small>
            </li>
          ))}
          {!hits.length && <li className="none">{!found ? 'Loading places…' : found.hits ? 'Nothing matches. Try a postal code, or a block number with its street, such as “406 Ang Mo Kio Avenue 10”.' : 'The list of places did not load. Check your connection and type again.'}</li>}
        </ul>
      )}
    </div>
  );
}
