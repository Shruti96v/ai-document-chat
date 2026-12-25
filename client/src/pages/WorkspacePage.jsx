import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  MessageSquare,
  LogOut,
  Menu,
  FileSearch,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, streamChatQuestion } from '../api/client.js';
import { PdfUploadZone } from '../components/documents/PdfUploadZone.jsx';
import { DocumentList } from '../components/documents/DocumentList.jsx';
import { ChatSidebar } from '../components/chat/ChatSidebar.jsx';
import { ChatWindow } from '../components/chat/ChatWindow.jsx';
import { AlertBanner } from '../components/common/AlertBanner.jsx';

export function WorkspacePage() {
  const { user, quota, setQuota, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'documents'
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docError, setDocError] = useState('');

  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatError, setChatError] = useState('');
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef(null);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    setDocError('');
    try {
      const data = await apiRequest('/documents');
      setDocuments(data.documents || []);
    } catch (err) {
      setDocError(err.message || 'Failed to load documents');
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  const loadChats = useCallback(async () => {
    try {
      const data = await apiRequest('/chats');
      const list = data.chats || [];
      setChats(list);
      setActiveChatId((prev) => prev || list[0]?._id || null);
    } catch (err) {
      setChatError(err.message || 'Failed to load conversations');
    }
  }, []);

  useEffect(() => {
    loadDocuments();
    loadChats();
  }, [loadDocuments, loadChats]);

  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setChatError('');

    apiRequest(`/chats/${activeChatId}`)
      .then((data) => {
        if (!cancelled) {
          setMessages(data.messages || []);
        }
      })
      .catch((err) => {
        if (!cancelled) setChatError(err.message || 'Failed to load messages');
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  const handleUploadPdf = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const data = await apiRequest('/documents/upload', {
      method: 'POST',
      body: formData,
    });
    setDocuments((prev) => [data.document, ...prev]);
    return data.document;
  };

  const handleDeleteDocument = async (documentId) => {
    try {
      await apiRequest(`/documents/${documentId}`, { method: 'DELETE' });
      setDocuments((prev) => prev.filter((d) => d._id !== documentId));
    } catch (err) {
      setDocError(err.message || 'Failed to delete document');
    }
  };

  const handleCreateChat = async (documentIds = [], title = 'New Chat') => {
    setChatError('');
    try {
      const data = await apiRequest('/chats', {
        method: 'POST',
        body: JSON.stringify({ title, documentIds }),
      });
      setChats((prev) => [data.chat, ...prev]);
      setActiveChatId(data.chat._id);
      setActiveTab('chat');
    } catch (err) {
      setChatError(err.message || 'Failed to create chat');
    }
  };

  const handleStartChatWithDoc = (doc) => {
    handleCreateChat([doc._id], `Chat: ${doc.originalName.slice(0, 40)}`);
  };

  const handleDeleteChat = async (chatId) => {
    try {
      await apiRequest(`/chats/${chatId}`, { method: 'DELETE' });
      setChats((prev) => {
        const next = prev.filter((c) => c._id !== chatId);
        if (activeChatId === chatId) {
          setActiveChatId(next[0]?._id || null);
        }
        return next;
      });
    } catch (err) {
      setChatError(err.message || 'Failed to delete chat');
    }
  };

  const handleUpdateDocumentScope = async (chatId, documentIds) => {
    try {
      const data = await apiRequest(`/chats/${chatId}`, {
        method: 'PATCH',
        body: JSON.stringify({ documentIds }),
      });
      setChats((prev) => prev.map((c) => (c._id === chatId ? data.chat : c)));
    } catch (err) {
      setChatError(err.message || 'Failed to update chat documents');
    }
  };

  const handleSendQuestion = async (question) => {
    if (!activeChatId || streaming) return;

    setChatError('');
    setStreaming(true);

    const tempUserMsg = { _id: `temp-user-${Date.now()}`, role: 'user', content: question };
    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const tempAssistantMsg = {
      _id: tempAssistantId,
      role: 'assistant',
      content: '',
      citations: [],
      isStreaming: true,
    };

    setMessages((prev) => [...prev, tempUserMsg, tempAssistantMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChatQuestion({
        chatId: activeChatId,
        question,
        signal: controller.signal,
        onCitations: ({ citations }) => {
          setMessages((prev) =>
            prev.map((m) => (m._id === tempAssistantId ? { ...m, citations } : m))
          );
        },
        onToken: (token) => {
          setMessages((prev) =>
            prev.map((m) =>
              m._id === tempAssistantId ? { ...m, content: m.content + token } : m
            )
          );
        },
        onDone: (payload) => {
          setMessages((prev) =>
            prev.map((m) =>
              m._id === tempAssistantId
                ? {
                    ...m,
                    _id: payload.assistantMessageId || m._id,
                    citations: payload.citations ?? m.citations,
                    isStreaming: false,
                  }
                : m
            )
          );
          if (payload.quota) {
            setQuota((prev) => ({
              ...prev,
              limit: payload.quota.limit,
              remaining: payload.quota.remaining,
              resetInSeconds: payload.quota.resetInSeconds,
            }));
          }
          // Refresh chat title in sidebar after first question
          loadChats();
        },
        onError: (err) => {
          setChatError(err.message);
        },
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        setChatError(err.message || 'Failed to stream response');
        setMessages((prev) => prev.filter((m) => m._id !== tempAssistantId));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const activeChat = chats.find((c) => c._id === activeChatId) || null;

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-3">
          {activeTab === 'chat' && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversations"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
              <FileSearch className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-bold tracking-tight text-slate-900">DocChat AI</span>
          </div>

          <nav className="ml-4 flex items-center gap-1" aria-label="Workspace sections">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === 'chat'
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === 'documents'
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Documents
              <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-xs text-slate-700">
                {documents.length}
              </span>
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-slate-600 sm:inline">{user?.name}</span>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeTab === 'chat' ? (
        <div className="flex min-h-0 flex-1">
          <ChatSidebar
            chats={chats}
            activeChatId={activeChatId}
            onSelectChat={setActiveChatId}
            onNewChat={() => handleCreateChat()}
            onDeleteChat={handleDeleteChat}
            quota={quota}
            mobileOpen={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
          />
          <ChatWindow
            chat={activeChat}
            messages={messages}
            documents={documents}
            loadingMessages={loadingMessages}
            streaming={streaming}
            onSendQuestion={handleSendQuestion}
            onStopStreaming={handleStopStreaming}
            onUpdateDocumentScope={handleUpdateDocumentScope}
            onCreateNewChat={() => handleCreateChat()}
            onGoToDocuments={() => setActiveTab('documents')}
            error={chatError}
            onDismissError={() => setChatError('')}
          />
        </div>
      ) : (
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Your PDF Documents</h1>
              <p className="mt-1 text-sm text-slate-600">
                Upload PDFs to extract text, split into overlapping chunks, and index vector embeddings.
              </p>
            </div>

            <AlertBanner variant="error" message={docError} onDismiss={() => setDocError('')} />

            <PdfUploadZone onUpload={handleUploadPdf} />

            <section aria-label="Document library">
              <h2 className="mb-3 text-sm font-semibold text-slate-700">
                Uploaded Files ({documents.length})
              </h2>
              <DocumentList
                documents={documents}
                loading={loadingDocs}
                onDelete={handleDeleteDocument}
                onStartChatWithDoc={handleStartChatWithDoc}
              />
            </section>
          </div>
        </main>
      )}
    </div>
  );
}
