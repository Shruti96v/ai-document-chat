import { useEffect, useId, useRef, useState } from 'react';
import {
  Send,
  Loader2,
  Bot,
  User as UserIcon,
  StopCircle,
  FileText,
  Copy,
  Check,
  Sparkles,
  UploadCloud,
  Plus,
} from 'lucide-react';
import { CitationList } from './CitationList.jsx';
import { MarkdownText } from './MarkdownText.jsx';
import { AlertBanner } from '../common/AlertBanner.jsx';

const STARTER_PROMPTS = [
  'Summarize the key points of this document',
  'List the main projects or sections mentioned',
  'What skills, tools, or technologies are covered?',
];

export function ChatWindow({
  chat,
  messages,
  documents,
  loadingMessages,
  streaming,
  onSendQuestion,
  onStopStreaming,
  onUpdateDocumentScope,
  onCreateNewChat,
  onGoToDocuments,
  error,
  onDismissError,
}) {
  const [question, setQuestion] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const endRef = useRef(null);
  const inputId = useId();
  const readyDocs = documents.filter((d) => d.status === 'ready');

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const selectedDocIds = (chat?.documentIds || []).map((d) =>
    typeof d === 'string' ? d : d._id
  );

  const handleToggleDocScope = (docId) => {
    if (!chat) return;
    if (docId === 'ALL') {
      onUpdateDocumentScope(chat._id, []);
      return;
    }
    const exists = selectedDocIds.includes(docId);
    const next = exists
      ? selectedDocIds.filter((id) => id !== docId)
      : [...selectedDocIds, docId];
    onUpdateDocumentScope(chat._id, next);
  };

  const handleCopy = async (id, content) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || streaming || !chat) return;
    setQuestion('');
    onSendQuestion(trimmed);
  };

  if (!chat) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-slate-50/60 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
          <Bot className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-xl font-semibold text-slate-900">
          {readyDocs.length === 0 ? 'Upload your first PDF' : 'Ready to chat with your PDFs'}
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-slate-500">
          {readyDocs.length === 0
            ? 'Upload a PDF document first so DocChat AI can index it and answer your questions.'
            : 'Start a new conversation or pick an existing chat from the sidebar.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {readyDocs.length === 0 ? (
            <button
              type="button"
              onClick={onGoToDocuments}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              Upload PDF
            </button>
          ) : (
            <button
              type="button"
              onClick={onCreateNewChat}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Chat
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50/70">
      {/* Document Scope Bar */}
      <div className="border-b border-slate-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Search scope:
          </span>
          <button
            type="button"
            onClick={() => handleToggleDocScope('ALL')}
            className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
              selectedDocIds.length === 0
                ? 'bg-blue-600 text-white shadow-sm'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            All ready PDFs ({readyDocs.length})
          </button>
          {readyDocs.map((doc) => {
            const active = selectedDocIds.includes(doc._id);
            return (
              <button
                key={doc._id}
                type="button"
                onClick={() => handleToggleDocScope(doc._id)}
                className={`max-w-[200px] truncate rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-blue-100 text-blue-800 ring-1 ring-blue-300'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title={doc.originalName}
              >
                {doc.originalName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
        <div className="mx-auto max-w-3xl space-y-5">
          {error && (
            <AlertBanner variant="error" message={error} onDismiss={onDismissError} />
          )}

          {loadingMessages ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-base font-semibold text-slate-900">
                Ask anything about{' '}
                {selectedDocIds.length > 0 ? 'the selected PDF(s)' : 'your uploaded PDFs'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Get clear, direct answers from your documents.
              </p>

              {readyDocs.length > 0 ? (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendQuestion(prompt)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onGoToDocuments}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  Upload a PDF to start
                </button>
              )}
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const msgKey = msg._id || `msg-${idx}`;
              const isCopied = copiedId === msgKey;

              return (
                <article
                  key={msgKey}
                  className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
                      <Bot className="h-4 w-4" aria-hidden="true" />
                    </div>
                  )}
                  <div
                    className={`group relative max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm'
                        : 'border border-slate-200/80 bg-white text-slate-800 shadow-sm'
                    }`}
                  >
                    {!isUser && msg.content && !msg.isStreaming && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msgKey, msg.content)}
                        aria-label="Copy response"
                        className="float-right ml-2 rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 focus:opacity-100 group-hover:opacity-100"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    {isUser ? (
                      <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                    ) : msg.content ? (
                      <MarkdownText content={msg.content} />
                    ) : (
                      <div className="flex items-center gap-2 text-slate-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Thinking...</span>
                      </div>
                    )}
                    {!isUser && !msg.isStreaming && <CitationList citations={msg.citations} />}
                  </div>
                  {isUser && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                      <UserIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  )}
                </article>
              );
            })
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200/80 bg-white px-4 py-3 sm:px-6">
        <form onSubmit={handleSubmit} className="mx-auto flex max-w-3xl items-end gap-2">
          <div className="flex-1">
            <label htmlFor={inputId} className="sr-only">
              Ask a question about your documents
            </label>
            <textarea
              id={inputId}
              rows={1}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              disabled={readyDocs.length === 0}
              placeholder={
                readyDocs.length === 0
                  ? 'Upload a PDF first to ask questions...'
                  : 'Ask a question about your PDFs (Enter to send)...'
              }
              className="min-h-[44px] w-full resize-none rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:bg-white focus:outline-none disabled:bg-slate-100"
            />
          </div>

          {streaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
            >
              <StopCircle className="h-4 w-4" aria-hidden="true" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!question.trim() || readyDocs.length === 0}
              aria-label="Send question"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ask</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
