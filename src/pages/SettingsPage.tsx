import { useState } from 'react';
import { AccountsSection } from '../components/settings/AccountsSection';
import { AppSettingsSection } from '../components/settings/AppSettingsSection';
import { ChannelsSection } from '../components/settings/ChannelsSection';

type SettingsTab = 'accounts' | 'channels' | 'general';

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'accounts', label: 'حساب‌های مالی' },
  { id: 'channels', label: 'کانال‌های فروش' },
  { id: 'general', label: 'تنظیمات عمومی' },
];

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('accounts');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">تنظیمات پایه</h1>
        <p className="mt-1 text-sm text-neutral-500">
          پیکربندی حساب‌های مالی، کانال‌های فروش و پارامترهای محاسباتی مجموعه.
        </p>
      </div>

      <div className="border-b border-neutral-200">
        <nav className="-mb-px flex flex-wrap gap-2" aria-label="بخش‌های تنظیمات">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-neutral-900 text-neutral-900'
                    : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div>
        {activeTab === 'accounts' && <AccountsSection />}
        {activeTab === 'channels' && <ChannelsSection />}
        {activeTab === 'general' && <AppSettingsSection />}
      </div>
    </div>
  );
}
