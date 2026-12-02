-- Plans, subscriptions (Stripe, test and live kept apart) and monthly AI credits.
CREATE TABLE IF NOT EXISTS plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(40) NOT NULL,
  description VARCHAR(160) NOT NULL DEFAULT '',
  sort INT NOT NULL DEFAULT 0,
  is_free TINYINT(1) NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  ai_credits INT NOT NULL DEFAULT 0,
  limits TEXT NULL,
  features TEXT NULL,
  price_month INT NULL,
  price_six_months INT NULL,
  price_year INT NULL,
  stripe_ids TEXT NULL,
  UNIQUE KEY uq_plans_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS billing_customers (
  user_id BIGINT UNSIGNED NOT NULL,
  mode VARCHAR(8) NOT NULL,
  customer_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS subscriptions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  mode VARCHAR(8) NOT NULL,
  plan_id INT NOT NULL,
  billing_interval VARCHAR(16) NOT NULL,
  status VARCHAR(24) NOT NULL,
  stripe_subscription_id VARCHAR(64) NOT NULL,
  current_period_end TIMESTAMP NULL,
  cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sub_user_mode (user_id, mode),
  UNIQUE KEY uq_sub_stripe (stripe_subscription_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS billing_events (
  event_id VARCHAR(80) PRIMARY KEY,
  type VARCHAR(80) NOT NULL,
  mode VARCHAR(8) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO plans (code, name, description, sort, is_free, enabled, ai_credits, limits, features, price_month, price_six_months, price_year) VALUES
 ('free', 'Free', 'For trying it out.', 0, 1, 1, 10, '{"api_per_minute":10,"api_per_day":200,"max_links":25,"max_api_keys":1,"geo_per_link":3,"geo_links":3,"health_checks_per_hour":5}', NULL, NULL, NULL, NULL),
 ('plus', 'Plus', 'For a creator or a small shop.', 1, 0, 1, 100, '{"api_per_minute":60,"api_per_day":5000,"max_links":1000,"max_api_keys":5,"geo_per_link":20,"geo_links":100,"health_checks_per_hour":60}', '{"detailed_analytics":true}', 500, 2700, 5000),
 ('pro', 'Pro', 'For a busy brand or a small team.', 2, 0, 1, 500, '{"api_per_minute":120,"api_per_day":25000,"max_links":10000,"max_api_keys":10,"geo_per_link":30,"geo_links":1000,"health_checks_per_hour":200}', '{"detailed_analytics":true}', 1200, 6500, 12000),
 ('business', 'Business', 'For agencies and heavy API use.', 3, 0, 1, 2500, '{"api_per_minute":300,"api_per_day":100000,"max_links":100000,"max_api_keys":25,"geo_per_link":50,"geo_links":10000,"health_checks_per_hour":500}', '{"detailed_analytics":true}', 2900, 15900, 29000);

-- Credits reset when the calendar month (UTC) changes. NULL = not yet given for any month.
SET @c = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'ai_credits_month');
SET @q = IF(@c = 0, 'ALTER TABLE users ADD COLUMN ai_credits_month CHAR(7) NULL', 'SELECT 1');
PREPARE s1 FROM @q; EXECUTE s1; DEALLOCATE PREPARE s1;
