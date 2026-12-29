export interface PasswordAttemptsRules {
  readonly maxAttempts: number;
  readonly windowMinutes: number;
}

export interface PasswordAttemptsData {
  readonly email: string;
  readonly dates: readonly Date[];
}
