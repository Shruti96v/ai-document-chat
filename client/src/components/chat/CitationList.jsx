import { useMemo, useState } from 'react';
import { FileText, ChevronDown, ChevronUp } from 'lucide-react';

/**
 * Minimal, unobtrusive source pills rendered below grounded answers.
 * Deduplicates repeated `(documentName, pageNumber)` pairs so a multi-chunk match
 * on the same page shows a single clean source chip rather than cluttering the chat.
 */
export function CitationList({ citations = [] }) {
  const [expanded, setExpanded] = useState(false);

  const uniqueSources = useMemo(() => {
    const byPage = new Map();
    for (const c of citations || []) {
      const key = `${c.documentName}::${c.pageNumber}`;
      const existing = byPage.get(key);
      if (!existing || (c.score ?? 0) > (existing.score ?? 0)) {
        byPage.set(key, c);
      }
    }
    return Array.from(byPage.values());
  }, [citations]);

  if (uniqueSources.length === 0) return null;

  return (
    <div className="mt-2.5 border-t border-slate-100 pt-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-400">Sources:</span>
        {uniqueSources.map((c) => (
          <button
            key={`${c.documentName}-${c.pageNumber}`}
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-200/80 hover:text-slate-800"
          >
            <FileText className="h-3 w-3 text-slate-400" aria-hidden="true" />
            <span>
              {c.documentName} · p. {c.pageNumber}
            </span>
            {expanded ? (
              <ChevronUp className="h-3 w-3 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>

      {expanded && (
        <ul className="mt-2 space-y-1.5">
          {citations.map((c, idx) => (
            <li
              key={`${c.documentId}-${c.pageNumber}-${idx}`}
              className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-600"
            >
              <div className="flex items-center justify-between gap-2 font-medium text-slate-700">
                <span className="truncate">
                  {c.documentName} — Page {c.pageNumber}
                </span>
                {typeof c.score === 'number' && (
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {Math.round(c.score * 100)}% match
                  </span>
                )}
              </div>
              <p className="mt-1 line-clamp-3 leading-relaxed">{c.snippet}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
