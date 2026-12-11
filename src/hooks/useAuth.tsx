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
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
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
  const [allowlistLoading, setAllowlistLoading] = useState(false);
  const [isAllowed, setIsAllowed] = useState(false);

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

  useEffect(() => {
    if (!supabase || !userId || !userEmail) {
      setIsAllowed(false);
      setAllowlistLoading(false);
      return;
    }

    let cancelled = false;
    setAllowlistLoading(true);

    supabase
      .from('allowed_user')
      .select('email')
      .eq('email', userEmail)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          setIsAllowed(false);
        } else {
          setIsAllowed(true);
        }
        setAllowlistLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, userEmail]);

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
    if (supabase) {
      await supabase.auth.signOut();
    }
  }, [queryClient]);

  const loading = !sessionInitialized || allowlistLoading;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isAllowed,
      loading,
      signIn,
      signOut,
    }),
    [session, isAllowed, loading, signIn, signOut],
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
