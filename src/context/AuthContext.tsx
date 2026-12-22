import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  checkSupabaseConnection,
  fetchUserProfile,
  signOutUser,
  supabase,
  UserProfile,
} from '../lib/supabase';

export type AppDataMode = 'demo' | 'connected';

interface AuthContextValue {
  checkingConnection: boolean;
  checkingProfile: boolean;
  logoutError: string;
  mode: AppDataMode;
  connectedNotice: string;
  userEmail: string | null;
  profile: UserProfile | null;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [checkingConnection, setCheckingConnection] = useState(Boolean(supabase));
  const [checkingProfile, setCheckingProfile] = useState(Boolean(supabase));
  const [logoutError, setLogoutError] = useState('');
  const [mode, setMode] = useState<AppDataMode>('demo');
  const [connectedNotice, setConnectedNotice] = useState<string>(
    'Demonstration Mode — sample data, no login'
  );
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    let active = true;

    let revision = 0;
    function updateUser(user: {id: string; email?: string} | null) {
      const request = ++revision;
      setCheckingProfile(!!user);
      setUserEmail(user?.email || null);
      setProfile(previous => previous?.id === user?.id ? previous : null);
      if (user) {
        // Keep database requests outside the authentication callback.
        window.setTimeout(async () => {
          if (!active || request !== revision) return;
          const next = await fetchUserProfile(user.id).catch(() => null);
          if (active && request === revision) {
            setProfile(next?.id === user.id && ['citizen','field_worker','officer'].includes(next.role) ? next : null);
            setCheckingProfile(false);
          }
        }, 0);
      }
    }

    async function init() {
      if (!supabase) {
        if (!active) return;
        setMode('demo');
        setConnectedNotice('Demonstration Mode — sample data, no login');
        return;
      }

      const health = await checkSupabaseConnection();
      if (!active) return;

      setCheckingConnection(false);
      if (!health.ok) {
        // Safe fallback: never blank screen if Supabase is unreachable
        setMode('demo');
        setConnectedNotice(
          `Demonstration Mode — Supabase unreachable (${health.error || 'fallback active'})`
        );
        return;
      }

      setMode('connected');
      setConnectedNotice('Connected Mode — Supabase');
    }

    init();

    if (!supabase) return () => { active = false; };

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) updateUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const logout = async () => {
    setLogoutError('');
    try {
      await signOutUser();
    } catch {
      setLogoutError('Unable to log out. Check your connection and try again.');
      return;
    }
    setUserEmail(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        mode,
        checkingConnection,
        checkingProfile,
        logoutError,
        connectedNotice,
        userEmail,
        profile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
