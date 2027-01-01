export interface MemberProfile {
  id: string;
  auth_user_id?: string | null;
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
}

export interface ExerciseItem {
  id: string;
  name: string;
  sets: string;
  reps: string;
  rest?: string;
}

export interface WorkoutDayPlan {
  day: string;
  focus: string;
  exercises: ExerciseItem[];
}

export interface WorkoutPlan {
  id: string;
  member_id: string;
  title: string;
  days: WorkoutDayPlan[];
}

export interface MealItem {
  id: string;
  time: string;
  name: string;
  items: string;
  calories?: number;
}

export interface DietPlan {
  id: string;
  member_id: string;
  title: string;
  daily_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  meals: MealItem[];
}

export interface PaymentRecord {
  id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  notes?: string | null;
}

export interface MembershipRenewalRequest {
  id: string;
  package_name: string;
  package_description: string | null;
  package_duration_days: number;
  amount: number;
  status: 'pending' | 'paid';
  payment_method: 'cash' | 'upi' | null;
  created_at: string;
  paid_at: string | null;
}

export interface CustomerPackage {
  id: string;
  name: string;
  duration_days: number;
  price: number;
  description?: string | null;
}

export interface GymContactSettings {
  gym_name: string;
  phone: string;
  whatsapp: string;
  address: string;
  currency_symbol: string;
  require_location_for_qr: boolean;
  check_in_radius_meters: number;
}
