// Package db owns the Postgres (Supabase) connection pool and every SQL
// statement the app runs. Handlers never write raw SQL themselves -- they
// call methods here, which keeps the query surface auditable in one place.
package db

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

var ErrNotFound = errors.New("document not found")

type Store struct {
	Pool *pgxpool.Pool
}

// Connect opens the pool and verifies connectivity with a ping so the
// server fails fast at boot rather than on the first request.
func Connect(ctx context.Context, databaseURL string) (*Store, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, fmt.Errorf("creating pool: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		return nil, fmt.Errorf("pinging database: %w", err)
	}
	return &Store{Pool: pool}, nil
}

func (s *Store) Close() {
	s.Pool.Close()
}

// EnsureSchema creates the tables if they don't already exist. The
// authoritative schema also lives in supabase/schema.sql for anyone
// managing migrations through the Supabase SQL editor; this call just
// makes local `go run` work out of the box against a fresh database.
func (s *Store) EnsureSchema(ctx context.Context) error {
	_, err := s.Pool.Exec(ctx, `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS yaml_documents (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    filename    text NOT NULL UNIQUE,
    content     text NOT NULL,
    version     integer NOT NULL DEFAULT 1,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS yaml_document_versions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id  uuid NOT NULL,
    filename     text NOT NULL,
    version      integer NOT NULL,
    content      text NOT NULL,
    change_type  text NOT NULL CHECK (change_type IN ('created','updated','deleted')),
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_yaml_document_versions_document_id
    ON yaml_document_versions (document_id, version DESC);
`)
	if err != nil {
		return fmt.Errorf("ensuring schema: %w", err)
	}
	return nil
}

// ListDocuments returns every current YAML document, filename-sorted --
// this is both the CRUD "list" response and the input to /api/graph.
func (s *Store) ListDocuments(ctx context.Context) ([]models.YamlDocument, error) {
	rows, err := s.Pool.Query(ctx, `
SELECT id, filename, content, version, created_at, updated_at
FROM yaml_documents
ORDER BY filename ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var docs []models.YamlDocument
	for rows.Next() {
		var d models.YamlDocument
		if err := rows.Scan(&d.ID, &d.Filename, &d.Content, &d.Version, &d.CreatedAt, &d.UpdatedAt); err != nil {
			return nil, err
		}
		docs = append(docs, d)
	}
	return docs, rows.Err()
}

func (s *Store) GetDocument(ctx context.Context, id string) (models.YamlDocument, error) {
	var d models.YamlDocument
	err := s.Pool.QueryRow(ctx, `
SELECT id, filename, content, version, created_at, updated_at
FROM yaml_documents WHERE id = $1`, id).
		Scan(&d.ID, &d.Filename, &d.Content, &d.Version, &d.CreatedAt, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	return d, err
}

// CreateDocument inserts a brand new document at version 1 and records
// the same content as the first version-history entry, in one transaction.
func (s *Store) CreateDocument(ctx context.Context, filename, content string) (models.YamlDocument, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return models.YamlDocument{}, err
	}
	defer tx.Rollback(ctx)

	var d models.YamlDocument
	err = tx.QueryRow(ctx, `
INSERT INTO yaml_documents (filename, content, version)
VALUES ($1, $2, 1)
RETURNING id, filename, content, version, created_at, updated_at`,
		filename, content).
		Scan(&d.ID, &d.Filename, &d.Content, &d.Version, &d.CreatedAt, &d.UpdatedAt)
	if err != nil {
		return models.YamlDocument{}, err
	}

	if err := insertVersion(ctx, tx, d, "created"); err != nil {
		return models.YamlDocument{}, err
	}

	return d, tx.Commit(ctx)
}

// UpdateDocument bumps the version, overwrites the current row, and
// appends a new version-history snapshot -- so history is append-only
// even though the "current" row is mutated in place.
func (s *Store) UpdateDocument(ctx context.Context, id, filename, content string) (models.YamlDocument, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return models.YamlDocument{}, err
	}
	defer tx.Rollback(ctx)

	var d models.YamlDocument
	err = tx.QueryRow(ctx, `
UPDATE yaml_documents
SET filename = $2, content = $3, version = version + 1, updated_at = now()
WHERE id = $1
RETURNING id, filename, content, version, created_at, updated_at`,
		id, filename, content).
		Scan(&d.ID, &d.Filename, &d.Content, &d.Version, &d.CreatedAt, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return models.YamlDocument{}, err
	}

	if err := insertVersion(ctx, tx, d, "updated"); err != nil {
		return models.YamlDocument{}, err
	}

	return d, tx.Commit(ctx)
}

// DeleteDocument removes the current row but keeps its full version
// history (including a final "deleted" snapshot) for audit purposes.
func (s *Store) DeleteDocument(ctx context.Context, id string) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var d models.YamlDocument
	err = tx.QueryRow(ctx, `
DELETE FROM yaml_documents WHERE id = $1
RETURNING id, filename, content, version, created_at, updated_at`, id).
		Scan(&d.ID, &d.Filename, &d.Content, &d.Version, &d.CreatedAt, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	if err := insertVersion(ctx, tx, d, "deleted"); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (s *Store) ListVersions(ctx context.Context, documentID string) ([]models.YamlDocumentVersion, error) {
	rows, err := s.Pool.Query(ctx, `
SELECT id, document_id, filename, version, content, change_type, created_at
FROM yaml_document_versions
WHERE document_id = $1
ORDER BY version DESC`, documentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var versions []models.YamlDocumentVersion
	for rows.Next() {
		var v models.YamlDocumentVersion
		if err := rows.Scan(&v.ID, &v.DocumentID, &v.Filename, &v.Version, &v.Content, &v.ChangeType, &v.CreatedAt); err != nil {
			return nil, err
		}
		versions = append(versions, v)
	}
	return versions, rows.Err()
}

func insertVersion(ctx context.Context, tx pgx.Tx, d models.YamlDocument, changeType string) error {
	_, err := tx.Exec(ctx, `
INSERT INTO yaml_document_versions (document_id, filename, version, content, change_type)
VALUES ($1, $2, $3, $4, $5)`,
		d.ID, d.Filename, d.Version, d.Content, changeType)
	return err
}

// IsUniqueViolation reports whether err is a Postgres unique-constraint
// error (e.g. a duplicate filename), so handlers can return 409 instead
// of a generic 500.
func IsUniqueViolation(err error) bool {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) {
		return pgErr.SQLState() == "23505"
	}
	return false
}
