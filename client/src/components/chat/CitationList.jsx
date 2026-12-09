import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

export function CitationList({ citations = [] }) {
  const [expanded, setExpanded] = useState(false);
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3 border-t border-slate-200/80 pt-2.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800"
      >
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {citations.length} {citations.length === 1 ? 'source citation' : 'source citations'}
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {!expanded ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {citations.map((c, idx) => (
            <span
              key={`${c.documentId}-${c.pageNumber}-${idx}`}
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              {c.documentName} · p. {c.pageNumber}
            </span>
          ))}
        </div>
      ) : (
        <ul className="mt-2 space-y-2">
          {citations.map((c, idx) => (
            <li
              key={`${c.documentId}-${c.pageNumber}-${idx}`}
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                <span className="truncate">
                  {c.documentName} — Page {c.pageNumber}
                </span>
                {typeof c.score === 'number' && (
                  <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    score {c.score.toFixed(2)}
                  </span>
                )}
              </div>
              <p className="mt-1 leading-relaxed text-slate-600">{c.snippet}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
