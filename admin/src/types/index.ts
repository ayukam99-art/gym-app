export interface GymPackage {
  id: string;
  name: string;
  duration_days: number;
  price: number;
  description?: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface Member {
  id: string;
  full_name: string;
  phone: string;
  email?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  age?: number | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  package_id?: string | null;
  package_name?: string | null;
  start_date: string;
  expiry_date: string;
  status: 'active' | 'expired' | 'frozen';
  notes?: string | null;
  created_at?: string;
}

export interface Payment {
  id: string;
  member_id: string;
  member_name?: string | null;
  package_id?: string | null;
  amount: number;
  payment_method: 'cash' | 'upi' | 'card' | 'bank_transfer';
  payment_date: string;
  notes?: string | null;
  created_at?: string;
}

export interface MembershipRenewalRequest {
  id: string;
  member_id: string;
  package_id: string | null;
  package_name: string;
  package_description: string | null;
  package_duration_days: number;
  amount: number;
  status: 'pending' | 'paid';
  payment_method: 'cash' | 'upi' | null;
  created_at: string;
  paid_at: string | null;
}

export interface GymSettings {
  id: string;
  gym_name: string;
  owner_name: string;
  phone: string;
  whatsapp: string;
  address: string;
  currency_symbol: string;
  reminder_days_before: number;
  gym_code: string;
  gym_lat: number | null;
  gym_lng: number | null;
  check_in_radius_meters: number;
  require_location_for_qr: boolean;
  theme: 'dark' | 'light';
  welcome_template: string;
  expiry_template: string;
  receipt_template: string;
  updated_at?: string;
}
