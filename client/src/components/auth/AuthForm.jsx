import { useId, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AlertBanner } from '../common/AlertBanner.jsx';

export function AuthForm({ mode, onSubmit, onToggleMode }) {
  const isSignup = mode === 'signup';
  const nameId = useId();
  const emailId = useId();
  const emailHintId = useId();
  const passwordId = useId();
  const passwordHintId = useId();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validateField = (field, value) => {
    if (field === 'name' && isSignup) {
      if (value.trim().length < 2) return 'Name must be at least 2 characters.';
    }
    if (field === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        return 'Please enter a valid email address.';
      }
    }
    if (field === 'password') {
      if (isSignup && value.length < 8) {
        return 'Password must be at least 8 characters.';
      }
      if (!isSignup && value.length === 0) {
        return 'Password is required.';
      }
    }
    return '';
  };

  const handleBlur = (field, value) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleChange = (field, value, setter) => {
    setter(value);
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (serverError) setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    const nextErrors = {
      ...(isSignup ? { name: validateField('name', name) } : {}),
      email: validateField('email', email),
      password: validateField('password', password),
    };
    setTouched({ name: true, email: true, password: true });
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), email: email.trim(), password });
    } catch (err) {
      setServerError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <AlertBanner variant="error" message={serverError} onDismiss={() => setServerError('')} />

      {isSignup && (
        <div>
          <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium text-slate-700">
            Full name
          </label>
          <input
            id={nameId}
            name="name"
            type="text"
            required
            minLength={2}
            autoComplete="name"
            value={name}
            onChange={(e) => handleChange('name', e.target.value, setName)}
            onBlur={(e) => handleBlur('name', e.target.value)}
            aria-invalid={Boolean(touched.name && fieldErrors.name)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2 text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none"
            placeholder="Alex Rivera"
          />
          {touched.name && fieldErrors.name && (
            <p className="mt-1 text-xs text-red-600" role="alert">
              {fieldErrors.name}
            </p>
          )}
        </div>
      )}

      <div>
        <label htmlFor={emailId} className="mb-1 block text-sm font-medium text-slate-700">
          Email address
        </label>
        <p id={emailHintId} className="mb-1.5 text-xs text-slate-500">
          Example: you@example.com
        </p>
        <input
          id={emailId}
          name="email"
          type="email"
          required
          autoComplete={isSignup ? 'email' : 'username'}
          aria-describedby={emailHintId}
          value={email}
          onChange={(e) => handleChange('email', e.target.value, setEmail)}
          onBlur={(e) => handleBlur('email', e.target.value)}
          aria-invalid={Boolean(touched.email && fieldErrors.email)}
          className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 py-2 text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none"
          placeholder="you@example.com"
        />
        {touched.email && fieldErrors.email && (
          <p className="mt-1 text-xs text-red-600" role="alert">
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={passwordId} className="mb-1 block text-sm font-medium text-slate-700">
          Password
        </label>
        {isSignup && (
          <p id={passwordHintId} className="mb-1.5 text-xs text-slate-500">
            At least 8 characters.
          </p>
        )}
        <div className="relative">
          <input
            id={passwordId}
            name="password"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={isSignup ? 8 : 1}
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            aria-describedby={isSignup ? passwordHintId : undefined}
            value={password}
            onChange={(e) => handleChange('password', e.target.value, setPassword)}
            onBlur={(e) => handleBlur('password', e.target.value)}
            aria-invalid={Boolean(touched.password && fieldErrors.password)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 py-2 pl-3.5 pr-11 text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {touched.password && fieldErrors.password && (
          <p className="mt-1 text-xs text-red-600" role="alert">
            {fieldErrors.password}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {isSignup ? 'Create account' : 'Sign in'}
      </button>

      <p className="pt-2 text-center text-sm text-slate-600">
        {isSignup ? 'Already have an account?' : "Don't have an account?"}{' '}
        <button
          type="button"
          onClick={onToggleMode}
          className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
        >
          {isSignup ? 'Sign in' : 'Create one'}
        </button>
      </p>
    </form>
  );
}
