import { useState } from 'react';
import { FileSearch } from 'lucide-react';
import { AuthForm } from '../components/auth/AuthForm.jsx';
import { useAuth } from '../context/AuthContext.jsx';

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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white">
            <FileSearch className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            DocChat AI
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === 'login'
              ? 'Sign in to query your PDF documents with grounded citations'
              : 'Create an account to upload PDFs and start chatting'}
          </p>
        </div>

        <AuthForm
          mode={mode}
          onSubmit={handleSubmit}
          onToggleMode={() => setMode((m) => (m === 'login' ? 'signup' : 'login'))}
        />
      </div>
    </main>
  );
}
