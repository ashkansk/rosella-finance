import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isAllowed: boolean;
  allowlistError: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  retryAllowlistCheck: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'ایمیل یا رمز عبور نادرست است.';
  }
  if (lower.includes('email not confirmed')) {
    return 'ایمیل این حساب هنوز تأیید نشده است.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.';
  }
  return 'ورود با خطا مواجه شد. لطفاً دوباره تلاش کنید.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionInitialized, setSessionInitialized] = useState(!isSupabaseConfigured);
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const [isAllowed, setIsAllowed] = useState(false);
  const [allowlistError, setAllowlistError] = useState<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);

  // Subscribe to Supabase auth session changes
  useEffect(() => {
    if (!supabase) {
      setSessionInitialized(true);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setSessionInitialized(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setSessionInitialized(true);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Verify allowlist membership whenever the authenticated user changes
  const userId = session?.user?.id ?? null;
  const userEmail = session?.user?.email?.trim().toLowerCase() ?? null;
  const currentCheckKey = userId && userEmail ? `${userId}:${userEmail}:${checkAttempt}` : null;

  useEffect(() => {
    if (!supabase || !currentCheckKey || !userEmail) {
      setIsAllowed(false);
      setAllowlistError(null);
      setCheckedKey(null);
      return;
    }

    let cancelled = false;
    setAllowlistError(null);

    Promise.resolve(
      supabase
        .from('allowed_user')
        .select('email')
        .eq('email', userEmail)
        .maybeSingle(),
    )
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('[Auth] allowed_user check failed:', error);
          setIsAllowed(false);
          setAllowlistError(
            `${error.code ? `[${error.code}] ` : ''}${error.message}`,
          );
        } else if (!data) {
          setIsAllowed(false);
          setAllowlistError(null);
        } else {
          setIsAllowed(true);
          setAllowlistError(null);
        }
        setCheckedKey(currentCheckKey);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[Auth] allowed_user check threw:', err);
        setIsAllowed(false);
        setAllowlistError(err instanceof Error ? err.message : 'Unknown error');
        setCheckedKey(currentCheckKey);
      });

    return () => {
      cancelled = true;
    };
  }, [currentCheckKey, userEmail]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'تنظیمات اتصال به Supabase انجام نشده است.' };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      return { error: mapAuthError(error.message) };
    }
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    queryClient.clear();
    setIsAllowed(false);
    setAllowlistError(null);
    setCheckedKey(null);
    if (supabase) {
      await supabase.auth.signOut();
    }
  }, [queryClient]);

  const retryAllowlistCheck = useCallback(() => {
    setCheckAttempt((n) => n + 1);
  }, []);

  const allowlistPending = Boolean(currentCheckKey) && checkedKey !== currentCheckKey;
  const loading = !sessionInitialized || allowlistPending;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isAllowed,
      allowlistError,
      loading,
      signIn,
      signOut,
      retryAllowlistCheck,
    }),
    [session, isAllowed, allowlistError, loading, signIn, signOut, retryAllowlistCheck],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
