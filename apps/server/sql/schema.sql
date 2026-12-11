-- Tax Consultant server schema (MySQL 5.7+ / MariaDB 10.3+).
-- The server stores accounts and published updates only. It never stores salary or tax data.

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  office        VARCHAR(200) NULL,
  state         VARCHAR(60)  NULL,
  role          ENUM('user','admin') NOT NULL DEFAULT 'user',
  disabled      TINYINT(1) NOT NULL DEFAULT 0,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at  DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_resets (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per user per app, so the admin page can count users by app.
CREATE TABLE IF NOT EXISTS app_usage (
  user_id      INT UNSIGNED NOT NULL,
  app          ENUM('web','desktop','android','ios') NOT NULL,
  app_version  VARCHAR(30) NULL,
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, app),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rule_packs (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rules_version  VARCHAR(40) NOT NULL UNIQUE,
  schema_version INT NOT NULL,
  body           LONGTEXT NOT NULL,
  published_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_by   INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_versions (
  platform        ENUM('web','desktop-windows','desktop-linux','android','ios') PRIMARY KEY,
  latest_version  VARCHAR(30) NOT NULL,
  min_version     VARCHAR(30) NULL,
  download_url    VARCHAR(300) NULL,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
