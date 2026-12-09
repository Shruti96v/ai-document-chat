import { useId, useRef, useState } from 'react';
import { UploadCloud, Loader2 } from 'lucide-react';
import { AlertBanner } from '../common/AlertBanner.jsx';

const MAX_MB = 10;

export function PdfUploadZone({ onUpload }) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const processFile = async (file) => {
    setError('');
    setSuccessMsg('');
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files (.pdf) are supported.');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`File exceeds the ${MAX_MB} MB upload limit.`);
      return;
    }

    setUploading(true);
    try {
      const doc = await onUpload(file);
      setSuccessMsg(
        `Uploaded "${doc.originalName}" (${doc.pageCount} pages, ${doc.chunkCount} chunks indexed).`
      );
    } catch (err) {
      setError(err.message || 'Failed to upload and index PDF.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          processFile(dropped);
        }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
          dragging
            ? 'border-blue-500 bg-blue-50'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        {uploading ? (
          <div className="flex flex-col items-center gap-2 py-2" aria-live="polite">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">
              Extracting text, chunking, and generating embeddings...
            </p>
          </div>
        ) : (
          <>
            <UploadCloud className="h-8 w-8 text-blue-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              Drag &amp; drop a PDF here, or choose a file
            </p>
            <p className="mt-1 text-xs text-slate-500">PDF up to {MAX_MB} MB</p>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => processFile(e.target.files?.[0])}
            />
            <label
              htmlFor={inputId}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Select PDF
            </label>
          </>
        )}
      </div>

      <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />
      <AlertBanner variant="success" message={successMsg} onDismiss={() => setSuccessMsg('')} />
    </div>
  );
}
