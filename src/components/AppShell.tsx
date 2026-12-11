import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  CalendarRange,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  ShoppingBag,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, end: true },
  { to: '/sales', label: 'فروش و سفارشات', icon: ShoppingBag },
  { to: '/import', label: 'ایمپورت', icon: Upload },
  { to: '/transactions', label: 'تراکنش‌ها', icon: ReceiptText },
  { to: '/menu', label: 'منو و بهای تمام‌شده', icon: UtensilsCrossed },
  { to: '/cashflow', label: 'تقویم نقدینگی و تارگت', icon: CalendarRange },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-neutral-900 text-white'
        : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900',
    ].join(' ');

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-4">
        <div>
          <p className="text-base font-bold text-neutral-900">مدیریت مالی رزلا</p>
          <p className="text-xs text-neutral-500">Rosella Finance</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 lg:hidden"
          aria-label="بستن منو"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="منوی اصلی">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={navLinkClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-neutral-200 p-3">
        {user?.email && (
          <p
            dir="ltr"
            className="mb-2 truncate px-2 text-left text-xs text-neutral-500"
            title={user.email}
          >
            {user.email}
          </p>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
        >
          <LogOut className="h-4 w-4" />
          <span>خروج از حساب</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-l lg:border-neutral-200 lg:bg-white">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-neutral-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-72 max-w-[85vw] bg-white shadow-lg">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-md border border-neutral-200 p-2 text-neutral-700 hover:bg-neutral-100"
            aria-label="باز کردن منو"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-neutral-900">مدیریت مالی رزلا</span>
          <div className="w-9" />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
