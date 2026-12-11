import { Navigate, Outlet } from 'react-router-dom';
import { LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured } from '../lib/supabase';

export function SupabaseSetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-4">
      <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-neutral-900">پیکربندی Supabase انجام نشده است</h1>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          برای اجرای برنامه، فایل <code dir="ltr" className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs">.env</code> را از روی{' '}
          <code dir="ltr" className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs">.env.example</code> بسازید و مقادیر زیر را تنظیم کنید:
        </p>
        <pre
          dir="ltr"
          className="mt-4 overflow-x-auto rounded-md border border-neutral-200 bg-neutral-50 p-3 text-left text-xs text-neutral-800"
        >
{`VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key`}
        </pre>
      </div>
    </div>
  );
}

export function AccessDeniedScreen({
  email,
  onSignOut,
}: {
  email?: string | null;
  onSignOut: () => Promise<void>;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-4">
      <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-neutral-900">عدم دسترسی به سامانه</h1>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          حساب کاربری شما در فهرست کاربران مجاز (<code dir="ltr" className="rounded bg-neutral-100 px-1 py-0.5 text-xs">allowed_user</code>) ثبت نشده است.
        </p>
        {email && (
          <p dir="ltr" className="mt-3 rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
            {email}
          </p>
        )}
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          <LogOut className="h-4 w-4" />
          <span>خروج از حساب</span>
        </button>
      </div>
    </div>
  );
}

export function ProtectedRoute() {
  const { session, user, isAllowed, loading, signOut } = useAuth();

  if (!isSupabaseConfigured) {
    return <SupabaseSetupNotice />;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-4">
        <p className="text-sm text-neutral-600">در حال بررسی نشست کاربری...</p>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (!isAllowed) {
    return <AccessDeniedScreen email={user?.email} onSignOut={signOut} />;
  }

  return <Outlet />;
}
