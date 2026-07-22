USE enterprise_qa;

ALTER TABLE knowledge_spaces
  ADD COLUMN provision_status ENUM('PENDING', 'READY', 'FAILED') NOT NULL DEFAULT 'PENDING' AFTER sag_source_id,
  ADD COLUMN provision_error VARCHAR(1000) NULL AFTER provision_status;

UPDATE knowledge_spaces
   SET provision_status = CASE WHEN sag_source_id IS NULL THEN 'PENDING' ELSE 'READY' END;

ALTER TABLE document_versions
  ADD COLUMN original_filename VARCHAR(500) NOT NULL AFTER version_number,
  ADD COLUMN normalized_object_key VARCHAR(1024) NOT NULL AFTER object_key;

ALTER TABLE outbox_events
  ADD KEY idx_outbox_aggregate (aggregate_type, aggregate_id, event_type, created_at);
