import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND_NAMES, type Hit, type SearchIndex } from '../data/search';
import { Icon } from './icons';

export function SearchBar({ index, onOpen, onPick }: { index: SearchIndex | null; onOpen(): void; onPick(h: Hit): void }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => (index && q ? index.find(q) : []), [index, q]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && document.activeElement !== input.current) { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const pick = (h?: Hit) => { if (!h) return; onPick(h); setQ(h.label); setOpen(false); input.current?.blur(); };
  return (
    <div className="search" role="search">
      <label className="panel field">
        <Icon name="search" />
        <input
          ref={input} value={q} placeholder="Find your block, street or MRT station" aria-label="Search Singapore" role="combobox" aria-expanded={open && !!q} aria-controls="hits" autoComplete="off" spellCheck={false}
          onFocus={(e) => { onOpen(); setOpen(true); e.target.select(); }} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter') pick(hits[at]);
            if (e.key === 'Escape') input.current?.blur();
          }}
        />
        {q ? <button className="bare" aria-label="Clear search" onMouseDown={(e) => { e.preventDefault(); setQ(''); }}><Icon name="close" size={16} /></button> : <kbd>/</kbd>}
      </label>
      {open && q && (
        <ul className="panel hits" id="hits" role="listbox">
          {hits.map((h, i) => (
            <li key={`${h.kind}${h.label}${h.x}${h.y}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(h); }}>
              <span>{h.label}</span><small>{KIND_NAMES[h.kind]}</small>
            </li>
          ))}
          {!hits.length && <li className="none">{index ? 'Nothing matches. Try a block number with its street, such as “406 Ang Mo Kio Avenue 10”.' : 'Loading places…'}</li>}
        </ul>
      )}
    </div>
  );
}
