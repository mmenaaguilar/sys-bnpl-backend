ALTER TABLE payments.payments ADD COLUMN applied_at timestamptz;
ALTER TABLE payments.refunds ADD COLUMN applied_at timestamptz;

CREATE INDEX payments_to_apply ON payments.payments (reference)
  WHERE paid_by IS NOT NULL AND applied_at IS NULL;
CREATE INDEX refunds_to_apply ON payments.refunds (id)
  WHERE status = 'completed' AND kind = 'return' AND applied_at IS NULL;

DROP INDEX payments.refunds_sequence_idx;
CREATE INDEX refunds_to_send ON payments.refunds (id)
  WHERE status <> 'completed';

DROP INDEX merchants.notices_sequence_idx;
CREATE INDEX notices_to_send ON merchants.notices (next_attempt_at)
  WHERE delivered_at IS NULL;

DROP INDEX credits.credits_sequence_idx;
DROP INDEX credits.credits_closed_at_idx;
CREATE INDEX credits_not_started ON credits.credits (created_at)
  WHERE status = 'pending';
CREATE INDEX credits_active ON credits.credits (sequence)
  WHERE status IN ('active', 'overdue');
CREATE INDEX installments_unpaid ON credits.installments (due_at)
  WHERE status IN ('pending', 'overdue');

CREATE INDEX ON auth.sessions (expires_at);
CREATE INDEX ON auth.login_codes (expires_at);
