const DAYS_PER_MONTH = 30;

export function packageDurationMonths(durationDays: number): number {
  return Math.max(1, Math.round(durationDays / DAYS_PER_MONTH));
}

export function formatPackageDuration(durationDays: number): string {
  const months = packageDurationMonths(durationDays);
  return `${months} ${months === 1 ? 'month' : 'months'}`;
}

export function packageDurationDays(months: number): number {
  return months * DAYS_PER_MONTH;
}
