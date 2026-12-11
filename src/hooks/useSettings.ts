import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type {
  Account,
  AccountInput,
  AppSetting,
  AppSettingInput,
  SalesChannel,
  SalesChannelInput,
} from '../lib/finance/types';

export const settingsKeys = {
  accounts: ['settings', 'accounts'] as const,
  channels: ['settings', 'channels'] as const,
  appSetting: ['settings', 'app_setting'] as const,
};

export function mapSettingsError(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const pgError = error as PostgrestError;
    if (pgError.code === '23505') {
      return 'نام واردشده تکراری است.';
    }
    if (pgError.code === '42501') {
      return 'شما مجوز انجام این عملیات را ندارید.';
    }
    if (pgError.code === '23514') {
      return 'مقدار واردشده خارج از محدوده مجاز است.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'خطا در ذخیره‌سازی اطلاعات. لطفاً دوباره تلاش کنید.';
}

function requireClient() {
  if (!supabase) {
    throw new Error('اتصال به Supabase پیکربندی نشده است.');
  }
  return supabase;
}

// -----------------------------------------------------------------------------
// Accounts
// -----------------------------------------------------------------------------

export function useAccounts() {
  return useQuery({
    queryKey: settingsKeys.accounts,
    queryFn: async (): Promise<Account[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('account')
        .select('*')
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: true });

      if (error) throw error;
      return (data ?? []) as Account[];
    },
  });
}

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AccountInput): Promise<Account> => {
      const client = requireClient();
      const { data, error } = await client
        .from('account')
        .insert({
          name: input.name.trim(),
          type: input.type,
          tax_status: input.tax_status,
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) throw error;
      return data as Account;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.accounts });
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: AccountInput }): Promise<Account> => {
      const client = requireClient();
      const { data, error } = await client
        .from('account')
        .update({
          name: input.name.trim(),
          type: input.type,
          tax_status: input.tax_status,
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return data as Account;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.accounts });
      queryClient.invalidateQueries({ queryKey: settingsKeys.channels });
    },
  });
}

export function useToggleAccountActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }): Promise<Account> => {
      const client = requireClient();
      const { data, error } = await client
        .from('account')
        .update({ is_active })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return data as Account;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.accounts });
      queryClient.invalidateQueries({ queryKey: settingsKeys.channels });
    },
  });
}

// -----------------------------------------------------------------------------
// Sales Channels
// -----------------------------------------------------------------------------

function normalizeChannel(row: SalesChannel): SalesChannel {
  return {
    ...row,
    default_commission_pct: Number(row.default_commission_pct),
  };
}

export function useSalesChannels() {
  return useQuery({
    queryKey: settingsKeys.channels,
    queryFn: async (): Promise<SalesChannel[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('sales_channel')
        .select('*')
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: true });

      if (error) throw error;
      return ((data ?? []) as SalesChannel[]).map(normalizeChannel);
    },
  });
}

export function useCreateSalesChannel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SalesChannelInput): Promise<SalesChannel> => {
      const client = requireClient();
      const { data, error } = await client
        .from('sales_channel')
        .insert({
          name: input.name.trim(),
          code: input.code,
          default_account_id: input.default_account_id,
          default_commission_pct: input.default_commission_pct,
        })
        .select('*')
        .single();

      if (error) throw error;
      return normalizeChannel(data as SalesChannel);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.channels });
    },
  });
}

export function useUpdateSalesChannel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string;
      input: SalesChannelInput;
    }): Promise<SalesChannel> => {
      const client = requireClient();
      const { data, error } = await client
        .from('sales_channel')
        .update({
          name: input.name.trim(),
          code: input.code,
          default_account_id: input.default_account_id,
          default_commission_pct: input.default_commission_pct,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return normalizeChannel(data as SalesChannel);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.channels });
    },
  });
}

export function useToggleSalesChannelActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      is_active,
    }: {
      id: string;
      is_active: boolean;
    }): Promise<SalesChannel> => {
      const client = requireClient();
      const { data, error } = await client
        .from('sales_channel')
        .update({ is_active })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return normalizeChannel(data as SalesChannel);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.channels });
    },
  });
}

// -----------------------------------------------------------------------------
// App Settings (singleton row)
// -----------------------------------------------------------------------------

function normalizeAppSetting(row: AppSetting): AppSetting {
  return {
    ...row,
    estimated_income_tax_rate: Number(row.estimated_income_tax_rate),
    default_working_days: Number(row.default_working_days),
  };
}

export function useAppSetting() {
  return useQuery({
    queryKey: settingsKeys.appSetting,
    queryFn: async (): Promise<AppSetting | null> => {
      const client = requireClient();
      const { data, error } = await client
        .from('app_setting')
        .select('*')
        .eq('id', true)
        .maybeSingle();

      if (error) throw error;
      return data ? normalizeAppSetting(data as AppSetting) : null;
    },
  });
}

export function useUpdateAppSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AppSettingInput): Promise<AppSetting> => {
      const client = requireClient();
      const { data, error } = await client
        .from('app_setting')
        .upsert(
          {
            id: true,
            estimated_income_tax_rate: input.estimated_income_tax_rate,
            default_working_days: input.default_working_days,
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single();

      if (error) throw error;
      return normalizeAppSetting(data as AppSetting);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.appSetting });
    },
  });
}
