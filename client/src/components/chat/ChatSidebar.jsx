import { Plus, MessageSquare, Trash2, X } from 'lucide-react';

export function ChatSidebar({
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  quota,
  mobileOpen,
  onCloseMobile,
}) {
  const sidebarBody = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">Conversations</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile?.();
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Chat
          </button>
          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close chat list"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {chats.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-500">
            No conversations yet. Start a new chat!
          </p>
        ) : (
          <ul className="space-y-1">
            {chats.map((chat) => {
              const isActive = chat._id === activeChatId;
              const docLabel =
                chat.documentIds?.length > 0
                  ? chat.documentIds.map((d) => d.originalName || 'Doc').join(', ')
                  : 'All documents';

              return (
                <li key={chat._id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChat(chat._id);
                      onCloseMobile?.();
                    }}
                    className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition ${
                      isActive
                        ? 'bg-blue-50 text-blue-900'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <MessageSquare
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isActive ? 'text-blue-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{chat.title}</p>
                      <p className="truncate text-[11px] text-slate-500">{docLabel}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat._id)}
                    aria-label={`Delete chat ${chat.title}`}
                    className="rounded-md p-1.5 text-slate-400 opacity-70 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {quota && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <div className="flex items-center justify-between font-medium">
            <span>Daily Questions</span>
            <span>
              {quota.remaining} / {quota.limit} left
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{
                width: `${Math.min(100, Math.round(((quota.limit - quota.remaining) / quota.limit) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 lg:block">{sidebarBody}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Conversations">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full w-72 max-w-[85vw]">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
