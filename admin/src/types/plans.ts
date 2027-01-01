export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export interface ExerciseItem {
  id: string;
  name: string;
  sets: string;
  reps: string;
  rest?: string;
  notes?: string;
}

export interface WorkoutDayPlan {
  day: DayOfWeek;
  focus: string;
  exercises: ExerciseItem[];
}

export interface MemberWorkoutPlan {
  id?: string;
  member_id: string;
  title: string;
  days: WorkoutDayPlan[];
  updated_at?: string;
}

export interface MealItem {
  id: string;
  time: string;
  name: string;
  items: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface MemberDietPlan {
  id?: string;
  member_id: string;
  title: string;
  daily_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  meals: MealItem[];
  updated_at?: string;
}

export interface PlanRequest {
  id: string;
  member_id: string;
  plan_type: 'workout' | 'diet';
  status: 'pending' | 'fulfilled';
  created_at: string;
  fulfilled_at: string | null;
}
