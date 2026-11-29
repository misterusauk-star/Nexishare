-- MCP server: a domain purpose "mcp", OAuth clients and one-time codes, and a link from an API key to the AI app that obtained it.
ALTER TABLE site_domains MODIFY purpose ENUM('site','api','bio','mcp') NOT NULL DEFAULT 'site';

CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id CHAR(32) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  redirect_uris TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash CHAR(64) NOT NULL PRIMARY KEY,
  client_id CHAR(32) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  redirect_uri VARCHAR(500) NOT NULL,
  code_challenge VARCHAR(128) NOT NULL,
  read_only TINYINT(1) NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  INDEX (expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @c = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'api_keys' AND column_name = 'client_id');
SET @q = IF(@c = 0, 'ALTER TABLE api_keys ADD COLUMN client_id CHAR(32) NULL', 'SELECT 1');
PREPARE s1 FROM @q; EXECUTE s1; DEALLOCATE PREPARE s1;
