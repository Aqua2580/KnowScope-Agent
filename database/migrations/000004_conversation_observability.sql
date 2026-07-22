ALTER TABLE conversations
  ADD COLUMN active_run_id CHAR(36) NULL AFTER status,
  ADD COLUMN active_run_started_at TIMESTAMP(3) NULL AFTER active_run_id,
  ADD KEY idx_conversations_active_run (active_run_id);

CREATE TABLE agent_runs (
  id CHAR(36) NOT NULL,
  conversation_id CHAR(36) NOT NULL,
  user_message_id CHAR(36) NOT NULL,
  status ENUM('RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'RUNNING',
  model_provider VARCHAR(64) NULL,
  model_id VARCHAR(128) NULL,
  retrieval_count INT UNSIGNED NOT NULL DEFAULT 0,
  tool_call_count INT UNSIGNED NOT NULL DEFAULT 0,
  duration_ms INT UNSIGNED NULL,
  input_tokens INT UNSIGNED NULL,
  output_tokens INT UNSIGNED NULL,
  total_tokens INT UNSIGNED NULL,
  cache_read_tokens INT UNSIGNED NULL,
  cost_usd DECIMAL(16, 8) NULL,
  failure_code VARCHAR(128) NULL,
  started_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at TIMESTAMP(3) NULL,
  PRIMARY KEY (id),
  KEY idx_agent_runs_conversation_started (conversation_id, started_at),
  KEY idx_agent_runs_status_started (status, started_at),
  CONSTRAINT fk_agent_runs_conversation
    FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_agent_runs_user_message
    FOREIGN KEY (user_message_id) REFERENCES messages (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE message_feedback (
  id CHAR(36) NOT NULL,
  message_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  rating ENUM('UP', 'DOWN') NOT NULL,
  comment VARCHAR(500) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_message_feedback_user (message_id, user_id),
  KEY idx_message_feedback_rating_updated (rating, updated_at),
  CONSTRAINT fk_message_feedback_message
    FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE,
  CONSTRAINT fk_message_feedback_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE messages
  ADD KEY idx_messages_trace (agent_trace_id);
