import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, MailCheck } from 'lucide-react';
import { Wordmark } from '../components/layout/Wordmark';
import { Button, Input } from '../components/ui';
import { expiredEmailLink, signInWithEmail, signUpCitizen, supabase } from '../lib/supabase';
import './auth.css';

const params = new URLSearchParams(window.location.search);
const reportIntent = params.get('next') === 'report' || params.get('report') === '1';
const suffix = reportIntent ? '?next=report' : '';

function authMessage(error: { code?: string; status?: number; message: string }) {
  if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
    return 'Too many requests. Wait before trying again. If you already requested a link, check your inbox and spam folder.';
  }
  switch (error.code) {
    case 'invalid_credentials': return 'The email or password is incorrect. Please try again.';
    case 'email_address_not_authorized': return 'The email service cannot send to this address yet. Please contact the site administrator.';
    case 'user_already_exists':
    case 'email_exists': return 'This email is already registered. Log in with your existing password.';
    default: return error.message;
  }
}

export function AuthPage({ signup }: { signup: boolean }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState(expiredEmailLink
    ? 'This email link has expired or was already used. Log in with your email and password. If you still need to confirm, you can request a new link on the next screen.'
    : '');
  const heading = signup ? 'Create account' : 'Log in';

  useEffect(() => {
    document.title = `${heading} · Tekkali`;
    if (expiredEmailLink) window.history.replaceState(null, '', '/login' + suffix);
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) window.location.replace(reportIntent ? '/?report=1' : '/');
    });
    return () => data.subscription.unsubscribe();
  }, [heading]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    if (!supabase || busy || cooldown) return;
    setBusy(true);
    setError('');
    setResent(false);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + (reportIntent ? '/?report=1' : '/') },
      });
      if (error) setError(authMessage(error));
      else setResent(true);
      if (!error || error.status === 429) setCooldown(60);
    } catch {
      setError('Unable to request another link. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    if (signup && !name.trim()) {
      setError('Enter your full name.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const result = signup
        ? await signUpCitizen(email.trim(), password, name.trim(), reportIntent)
        : await signInWithEmail(email.trim(), password);
      if (result.error) {
        if (result.error.code === 'email_not_confirmed') {
          setSent(true);
          setPassword('');
          setVisible(false);
        } else setError(authMessage(result.error));
        return;
      }
      if (signup && !result.data.session) {
        setPassword('');
        setVisible(false);
        setCooldown(60);
        setSent(true);
      }
    } catch {
      setError('Could not reach the account service. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <header className="auth-header">
        <Wordmark />
        <a href="/" className="auth-back">
          <ArrowLeft className="h-4 w-4" />
          Back to map
        </a>
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="account-title">
          {sent ? (
            <div role="status" className="space-y-4">
              <MailCheck className="h-8 w-8 text-[#c23b22]" />
              <h1 id="account-title">Check your email</h1>
              <p>
                Check the inbox and spam folder for <strong>{email.trim()}</strong>.
                Open the confirmation link to finish signing up. Already confirmed? Log in instead.
              </p>
              {error && <p role="alert" className="auth-error">{error}</p>}
              {resent && <p>New link requested. Use the most recent email.</p>}
              <div className="flex flex-col gap-2 pt-2">
                <button type="button" className="auth-resend" disabled={busy || cooldown > 0} onClick={resend}>
                  {busy ? 'Requesting link…' : cooldown ? 'Resend in ' + cooldown + 's' : 'Resend confirmation email'}
                </button>
                <a href={'/login' + suffix} className="auth-link">
                  Return to login
                </a>
                <button type="button" disabled={busy} className="auth-text-btn" onClick={() => {
                  setSent(false);
                  setResent(false);
                  setCooldown(0);
                  setError('');
                  setEmail('');
                }}>
                  Use another email
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 id="account-title">{heading}</h1>
              <p>
                {signup
                  ? 'Sign up to report issues and track updates in Tekkali.'
                  : reportIntent
                  ? 'Log in to report an issue in Tekkali.'
                  : 'Enter your email and password to continue.'}
              </p>

              <form onSubmit={submit} aria-busy={busy} className="auth-form">
                {signup && (
                  <label htmlFor="full-name" className="auth-field">
                    <span>Full name</span>
                    <Input
                      id="full-name"
                      name="name"
                      autoComplete="name"
                      required
                      value={name}
                      placeholder="Your full name"
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                )}

                <label htmlFor="email" className="auth-field">
                  <span>Email</span>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                      readOnly={busy}
                    autoComplete={signup ? 'email' : 'username'}
                    placeholder="you@example.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>

                <div className="auth-field">
                  <label htmlFor="password">Password</label>
                  <div className="auth-password">
                    <Input
                      id="password"
                      name="password"
                      type={visible ? 'text' : 'password'}
                      required
                      minLength={signup ? 6 : undefined}
                      autoComplete={signup ? 'new-password' : 'current-password'}
                      placeholder={signup ? 'At least 6 characters' : 'Your password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Hide password' : 'Show password'}
                      onClick={() => setVisible((v) => !v)}
                    >
                      {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {!supabase && (
                  <p role="status" className="auth-note">
                    Accounts aren’t configured here. You can still explore the map.
                  </p>
                )}
                {error && (
                  <div role="alert" className="auth-error">
                    {error}
                  </div>
                )}

                <Button type="submit" variant="primary" size="md" disabled={busy || !supabase} className="w-full">
                  {busy ? 'Please wait…' : heading}
                </Button>
              </form>

              <footer className="auth-footer">
                {signup ? 'Already have an account?' : 'New here?'}{' '}
                <a href={(signup ? '/login' : '/signup') + suffix}>
                  {signup ? 'Log in' : 'Sign up'}
                </a>
              </footer>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
