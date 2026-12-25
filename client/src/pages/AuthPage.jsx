import { useState } from 'react';
import { FileSearch, Sparkles, ShieldCheck, BookOpenCheck } from 'lucide-react';
import { AuthForm } from '../components/auth/AuthForm.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Instant Streaming Answers',
    description: 'Token-by-token responses powered by semantic vector retrieval.',
  },
  {
    icon: BookOpenCheck,
    title: 'Page-Level Citations',
    description: 'Verify every answer against exact PDF page excerpts.',
  },
  {
    icon: ShieldCheck,
    title: 'Private & Scoped Search',
    description: 'Each conversation queries only your own selected documents.',
  },
];

export function AuthPage() {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState('login');

  const handleSubmit = async (credentials) => {
    if (mode === 'signup') {
      await signup(credentials);
    } else {
      await login(credentials);
    }
  };

  return (
    <main className="flex min-h-screen bg-slate-50">
      {/* Left Hero Panel (Desktop) */}
      <section className="hidden w-1/2 flex-col justify-between bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
            <FileSearch className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="text-lg font-bold tracking-tight">DocChat AI</span>
        </div>

        <div className="max-w-md space-y-8">
          <div>
            <span className="inline-flex items-center rounded-full bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-200 ring-1 ring-blue-400/30">
              RAG · Vector Search · Streaming AI
            </span>
            <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight">
              Turn any PDF into an interactive conversation.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Upload resumes, reports, or technical manuals and get clear, grounded answers with page-level sources in seconds.
            </p>
          </div>

          <ul className="space-y-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-blue-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="text-xs leading-relaxed text-slate-300">{item.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="text-xs text-slate-400">
          Built with MongoDB Atlas Vector Search, Express, React &amp; Gemini
        </p>
      </section>

      {/* Right Auth Card */}
      <section className="flex flex-1 items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 text-center lg:text-left">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm lg:hidden">
              <FileSearch className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {mode === 'login'
                ? 'Sign in to continue chatting with your PDFs.'
                : 'Start uploading PDFs and asking questions in seconds.'}
            </p>
          </div>

          <AuthForm
            mode={mode}
            onSubmit={handleSubmit}
            onToggleMode={() => setMode((m) => (m === 'login' ? 'signup' : 'login'))}
          />
        </div>
      </section>
    </main>
  );
}
