import React, { useState } from 'react';
import { LogIn, UserPlus } from 'lucide-react';
import { signInWithEmail, signUpCitizen, supabase } from '../../lib/supabase';
import { Button, Input, Modal, Tabs } from '../ui';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, onSuccess }) => {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError('Supabase is not configured in this environment. Continue in Demonstration Mode.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (tab === 'login') {
        const { error: err } = await signInWithEmail(email.trim(), password);
        if (err) throw err;
        onSuccess('Signed in.');
        onClose();
      } else {
        const { error: err } = await signUpCitizen(email.trim(), password, fullName);
        if (err) throw err;
        onSuccess('Citizen account created.');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Sign in" maxWidthClass="max-w-sm">
      <Tabs
        className="px-2"
        value={tab}
        onChange={(v) => {
          setTab(v);
          setError('');
        }}
        options={[
          { value: 'login', label: 'Log in' },
          { value: 'signup', label: 'Citizen sign up' },
        ]}
      />

      <form onSubmit={handleSubmit} className="space-y-3.5 p-5 text-[13px]">
        {!supabase && (
          <p className="rounded-[4px] border border-border bg-surface-muted px-3 py-2 text-[12px] text-text-secondary">
            Live login isn’t configured yet. You can continue exploring in Demonstration Mode.
          </p>
        )}

        {error && (
          <div className="rounded-[4px] border border-[#e6c1c1] bg-[#fbf0f0] px-3 py-2 text-[12px] text-danger">
            {error}
          </div>
        )}

        {tab === 'signup' && (
          <div>
            <label className="mb-1 block text-[12px] font-medium text-text-secondary">
              Full name
            </label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-[12px] font-medium text-text-secondary">Email</label>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium text-text-secondary">
            Password
          </label>
          <Input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
          />
        </div>

        {tab === 'signup' && (
          <p className="text-[11px] text-text-muted">
            New accounts are created with the Citizen role only.
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={busy || !supabase}
          className="w-full"
        >
          {tab === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
          {busy ? 'Please wait...' : tab === 'login' ? 'Log in' : 'Create citizen account'}
        </Button>
      </form>
    </Modal>
  );
};
