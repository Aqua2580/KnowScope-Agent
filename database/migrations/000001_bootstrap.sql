CREATE DATABASE IF NOT EXISTS enterprise_qa
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE DATABASE IF NOT EXISTS keycloak
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'keycloak'@'%' IDENTIFIED BY 'keycloak_dev';
GRANT ALL PRIVILEGES ON keycloak.* TO 'keycloak'@'%';
FLUSH PRIVILEGES;

USE enterprise_qa;

CREATE TABLE organizations (
  id CHAR(36) NOT NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  status ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_organizations_code (code)
) ENGINE=InnoDB;

CREATE TABLE departments (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  parent_id CHAR(36) NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  status ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_org_code (organization_id, code),
  KEY idx_departments_parent (parent_id),
  CONSTRAINT fk_departments_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_departments_parent FOREIGN KEY (parent_id) REFERENCES departments (id)
) ENGINE=InnoDB;

CREATE TABLE users (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  oidc_subject VARCHAR(255) NOT NULL,
  email VARCHAR(320) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  status ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_oidc_subject (oidc_subject),
  UNIQUE KEY uq_users_org_email (organization_id, email),
  CONSTRAINT fk_users_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB;

CREATE TABLE roles (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description VARCHAR(500) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_org_code (organization_id, code),
  CONSTRAINT fk_roles_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB;

CREATE TABLE user_roles (
  user_id CHAR(36) NOT NULL,
  role_id CHAR(36) NOT NULL,
  granted_by CHAR(36) NULL,
  granted_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_granter FOREIGN KEY (granted_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE department_memberships (
  user_id CHAR(36) NOT NULL,
  department_id CHAR(36) NOT NULL,
  is_manager BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, department_id),
  CONSTRAINT fk_department_memberships_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_department_memberships_department FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE knowledge_spaces (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  owner_department_id CHAR(36) NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description VARCHAR(1000) NULL,
  visibility ENUM('PUBLIC', 'RESTRICTED') NOT NULL DEFAULT 'RESTRICTED',
  sag_source_id VARCHAR(255) NULL,
  status ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  acl_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_knowledge_spaces_org_code (organization_id, code),
  UNIQUE KEY uq_knowledge_spaces_sag_source (sag_source_id),
  KEY idx_knowledge_spaces_owner_department (owner_department_id),
  CONSTRAINT fk_knowledge_spaces_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_knowledge_spaces_department FOREIGN KEY (owner_department_id) REFERENCES departments (id)
) ENGINE=InnoDB;

CREATE TABLE space_acl_entries (
  id CHAR(36) NOT NULL,
  space_id CHAR(36) NOT NULL,
  principal_type ENUM('ALL_EMPLOYEES', 'DEPARTMENT', 'ROLE', 'USER') NOT NULL,
  principal_id CHAR(36) NULL,
  permission ENUM('READ', 'MANAGE') NOT NULL,
  effect ENUM('ALLOW', 'DENY') NOT NULL DEFAULT 'ALLOW',
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_space_acl_lookup (space_id, principal_type, principal_id, permission),
  CONSTRAINT fk_space_acl_space FOREIGN KEY (space_id) REFERENCES knowledge_spaces (id) ON DELETE CASCADE,
  CONSTRAINT fk_space_acl_creator FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT chk_space_acl_principal CHECK (
    (principal_type = 'ALL_EMPLOYEES' AND principal_id IS NULL)
    OR (principal_type <> 'ALL_EMPLOYEES' AND principal_id IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE documents (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  space_id CHAR(36) NOT NULL,
  title VARCHAR(500) NOT NULL,
  classification ENUM('PUBLIC', 'INTERNAL', 'CONFIDENTIAL') NOT NULL DEFAULT 'INTERNAL',
  status ENUM('PROCESSING', 'READY', 'FAILED', 'ARCHIVED', 'DELETED') NOT NULL DEFAULT 'PROCESSING',
  active_version_id CHAR(36) NULL,
  sag_document_id VARCHAR(255) NULL,
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at TIMESTAMP(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_documents_sag_document (sag_document_id),
  KEY idx_documents_space_status (space_id, status),
  KEY idx_documents_active_version (active_version_id),
  CONSTRAINT fk_documents_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_documents_space FOREIGN KEY (space_id) REFERENCES knowledge_spaces (id),
  CONSTRAINT fk_documents_creator FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE document_versions (
  id CHAR(36) NOT NULL,
  document_id CHAR(36) NOT NULL,
  version_number INT UNSIGNED NOT NULL,
  object_key VARCHAR(1024) NOT NULL,
  content_sha256 CHAR(64) NOT NULL,
  media_type VARCHAR(255) NOT NULL,
  byte_size BIGINT UNSIGNED NOT NULL,
  status ENUM('UPLOADED', 'INDEXING', 'READY', 'FAILED', 'SUPERSEDED') NOT NULL DEFAULT 'UPLOADED',
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_document_versions_number (document_id, version_number),
  UNIQUE KEY uq_document_versions_hash (document_id, content_sha256),
  CONSTRAINT fk_document_versions_document FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE,
  CONSTRAINT fk_document_versions_creator FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

ALTER TABLE documents
  ADD CONSTRAINT fk_documents_active_version
  FOREIGN KEY (active_version_id) REFERENCES document_versions (id);

CREATE TABLE conversations (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  status ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_conversations_user_updated (user_id, updated_at),
  CONSTRAINT fk_conversations_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_conversations_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE messages (
  id CHAR(36) NOT NULL,
  conversation_id CHAR(36) NOT NULL,
  role ENUM('USER', 'ASSISTANT', 'TOOL', 'SYSTEM') NOT NULL,
  content MEDIUMTEXT NOT NULL,
  citations JSON NULL,
  agent_trace_id CHAR(36) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_messages_conversation_created (conversation_id, created_at),
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) NULL,
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(128) NOT NULL,
  resource_id VARCHAR(255) NULL,
  outcome ENUM('SUCCESS', 'DENIED', 'FAILURE') NOT NULL,
  request_id CHAR(36) NULL,
  metadata JSON NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_audit_org_created (organization_id, created_at),
  KEY idx_audit_actor_created (actor_user_id, created_at),
  CONSTRAINT fk_audit_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE outbox_events (
  id CHAR(36) NOT NULL,
  organization_id CHAR(36) NOT NULL,
  aggregate_type VARCHAR(128) NOT NULL,
  aggregate_id CHAR(36) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  dedupe_key VARCHAR(255) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_error VARCHAR(1000) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at TIMESTAMP(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_outbox_dedupe (dedupe_key),
  KEY idx_outbox_dispatch (status, next_attempt_at),
  KEY idx_outbox_org_created (organization_id, created_at),
  CONSTRAINT fk_outbox_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB;

INSERT INTO organizations (id, code, name)
VALUES ('00000000-0000-4000-8000-000000000001', 'nova-demo', 'Nova Technology Demo Company');

INSERT INTO departments (id, organization_id, code, name)
VALUES
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'hr', '人力资源部'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 'finance', '财务部'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'engineering', '研发部'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000001', 'administration', '行政部');

INSERT INTO roles (id, organization_id, code, name, description)
VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'system_admin', '系统管理员', '维护组织与系统配置'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'knowledge_admin', '知识管理员', '维护知识空间和文档'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'department_admin', '部门管理员', '维护本部门成员和授权'),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', 'employee', '普通员工', '访问授权知识并发起问答'),
  ('00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-000000000001', 'auditor', '审计员', '查看授权、文档和问答审计记录');
