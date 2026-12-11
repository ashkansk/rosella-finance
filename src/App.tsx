import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './hooks/useAuth';
import { LoginPage } from './pages/LoginPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { SettingsPage } from './pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route
                  path="/"
                  element={
                    <PlaceholderPage
                      title="داشبورد"
                      description="نمای کلی سود و زیان، مانده حساب‌ها، تحلیل پروموشن‌ها و ذخیره مالیات."
                    />
                  }
                />
                <Route
                  path="/sales"
                  element={
                    <PlaceholderPage
                      title="فروش و سفارشات"
                      description="ثبت و مدیریت سفارش‌های حضوری و آنلاین، تخفیف‌ها، گیفت‌ها، کش‌بک و پیک."
                    />
                  }
                />
                <Route
                  path="/import"
                  element={
                    <PlaceholderPage
                      title="ایمپورت"
                      description="ورود خودکار فایل‌های اکسل پلتفرم‌ها به‌صورت امن در مرورگر."
                    />
                  }
                />
                <Route
                  path="/transactions"
                  element={
                    <PlaceholderPage
                      title="تراکنش‌ها"
                      description="دفتر هزینه‌ها، فاکتورهای ترکیبی، تسویه پلتفرم‌ها و تسویه تنخواه مالک."
                    />
                  }
                />
                <Route
                  path="/menu"
                  element={
                    <PlaceholderPage
                      title="منو و بهای تمام‌شده"
                      description="مدیریت مواد اولیه، رسپی‌ها و محاسبه بهای تمام‌شده اقلام منو."
                    />
                  }
                />
                <Route
                  path="/cashflow"
                  element={
                    <PlaceholderPage
                      title="تقویم نقدینگی و تارگت"
                      description="برنامه‌ریزی تعهدات نقدینگی آینده و پیگیری تارگت فروش ماهانه و روزانه."
                    />
                  }
                />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
