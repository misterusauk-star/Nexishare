-- AI assistant: agents added by a super admin, and a credit balance per account.
CREATE TABLE IF NOT EXISTS ai_agents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  provider VARCHAR(16) NOT NULL,
  base_url VARCHAR(255) NOT NULL,
  api_key_enc TEXT NOT NULL,
  model VARCHAR(120) NOT NULL,
  system_prompt TEXT NULL,
  credits_per_message INT NOT NULL DEFAULT 1,
  max_tokens INT NOT NULL DEFAULT 1024,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_credit_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  delta INT NOT NULL,
  balance INT NOT NULL,
  reason VARCHAR(160) NOT NULL,
  agent_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ai_credit_user (user_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- NULL = the account has not received its starting credits yet (they are given on first use).
SET @c = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'ai_credits');
SET @q = IF(@c = 0, 'ALTER TABLE users ADD COLUMN ai_credits INT NULL', 'SELECT 1');
PREPARE s1 FROM @q; EXECUTE s1; DEALLOCATE PREPARE s1;
