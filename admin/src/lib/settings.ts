import { supabase, formatSupabaseError } from './supabase';
import { cachedAdminQuery } from './adminDataCache';
import type { GymSettings } from '../types';
import {
  DEFAULT_EXPIRY_TEMPLATE,
  DEFAULT_RECEIPT_TEMPLATE,
  DEFAULT_WELCOME_TEMPLATE,
} from '../utils/whatsapp';

export const DEFAULT_SETTINGS: GymSettings = {
  id: 'default',
  gym_name: 'My Gym',
  owner_name: '',
  phone: '',
  whatsapp: '',
  address: '',
  currency_symbol: '₹',
  reminder_days_before: 3,
  gym_code: 'GYM1234',
  gym_lat: null,
  gym_lng: null,
  check_in_radius_meters: 120,
  require_location_for_qr: false,
  theme: 'dark',
  welcome_template: DEFAULT_WELCOME_TEMPLATE,
  expiry_template: DEFAULT_EXPIRY_TEMPLATE,
  receipt_template: DEFAULT_RECEIPT_TEMPLATE,
};

export function applyTheme(theme: 'dark' | 'light') {
  const root = document.documentElement;
  if (theme === 'light') {
    root.classList.remove('dark');
    root.classList.add('light-theme');
  } else {
    root.classList.add('dark');
    root.classList.remove('light-theme');
  }
}

export async function fetchSettings(): Promise<{ data: GymSettings; error: string | null }> {
  const { data, error } = await cachedAdminQuery('settings', () =>
    supabase
      .from('settings')
      .select(
        'id, gym_name, owner_name, phone, whatsapp, address, currency_symbol, reminder_days_before, gym_code, gym_lat, gym_lng, check_in_radius_meters, require_location_for_qr, theme, welcome_template, expiry_template, receipt_template, updated_at'
      )
      .eq('id', 'default')
      .maybeSingle()
  );

  if (error) {
    return { data: DEFAULT_SETTINGS, error: formatSupabaseError(error) };
  }

  const merged: GymSettings = {
    ...DEFAULT_SETTINGS,
    ...(data || {}),
  };
  applyTheme(merged.theme);
  return { data: merged, error: null };
}
