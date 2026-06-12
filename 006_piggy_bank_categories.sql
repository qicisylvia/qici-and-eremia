INSERT INTO categories (name, color, created_by_id) VALUES
  ('零花钱', '#D8C8E8', 1),
  ('礼物', '#D6A1AD', 1),
  ('食物', '#D5B56E', 1),
  ('娱乐', '#AFC5D8', 1),
  ('学习', '#B7CFAF', 1),
  ('其他', '#C9A98B', 1);

UPDATE piggy_bank_transactions
SET updated_at = COALESCE(updated_at, created_at);
