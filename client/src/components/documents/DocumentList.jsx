import { useState } from 'react';
import { FileText, Trash2, CheckCircle2, AlertCircle, Clock, MessageSquarePlus } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog.jsx';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function StatusBadge({ status }) {
  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Ready
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      Processing
    </span>
  );
}

export function DocumentList({ documents, loading, onDelete, onStartChatWithDoc }) {
  const [pendingDelete, setPendingDelete] = useState(null);

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading documents">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <FileText className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
        <h3 className="mt-3 text-sm font-semibold text-slate-900">No PDFs uploaded yet</h3>
        <p className="mt-1 text-sm text-slate-500">
          Upload a PDF above to index its pages and start asking questions.
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-3" aria-label="Uploaded documents">
        {documents.map((doc) => (
          <li
            key={doc._id}
            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-slate-900" title={doc.originalName}>
                    {doc.originalName}
                  </p>
                  <StatusBadge status={doc.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {formatBytes(doc.sizeBytes)} · {doc.pageCount || 0} pages · {doc.chunkCount || 0} chunks
                </p>
                {doc.errorMessage && (
                  <p className="mt-1 text-xs text-red-600">{doc.errorMessage}</p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {doc.status === 'ready' && (
                <button
                  type="button"
                  onClick={() => onStartChatWithDoc(doc)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                  Chat
                </button>
              )}
              <button
                type="button"
                onClick={() => setPendingDelete(doc)}
                aria-label={`Delete ${doc.originalName}`}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete document?"
        message={`"${pendingDelete?.originalName || ''}" and all of its indexed vector chunks will be permanently removed.`}
        confirmLabel="Delete document"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) await onDelete(target._id);
        }}
      />
    </>
  );
}
