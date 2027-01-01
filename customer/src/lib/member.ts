import { supabase } from './supabase';
import type { GymContactSettings, MemberProfile } from '../types';

export async function fetchCurrentMember(): Promise<MemberProfile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('members')
    .select('id, auth_user_id, full_name, phone, email, gender, age, weight_kg, height_cm, package_id, package_name, start_date, expiry_date, status')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (error) {
    console.error('Failed to fetch member:', error);
    return null;
  }
  return data ? { ...(data as MemberProfile), email: data.email || user.email || null } : null;
}

export async function fetchGymContact(): Promise<GymContactSettings> {
  const { data } = await supabase
    .from('gym_public_settings')
    .select('gym_name, phone, whatsapp, address, currency_symbol, require_location_for_qr, check_in_radius_meters')
    .eq('id', 'default')
    .maybeSingle();

  return {
    gym_name: data?.gym_name || 'My Gym',
    phone: data?.phone || '',
    whatsapp: data?.whatsapp || import.meta.env.VITE_SUPPORT_WHATSAPP || '',
    address: data?.address || '',
    currency_symbol: data?.currency_symbol || '₹',
    require_location_for_qr: data?.require_location_for_qr ?? true,
    check_in_radius_meters: data?.check_in_radius_meters ?? 100,
  };
}
