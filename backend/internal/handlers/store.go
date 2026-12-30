package handlers

import (
	"context"

	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

// DocumentStore is the subset of *db.Store the handlers depend on.
// Defining it here (consumer-side) lets tests substitute an in-memory
// fake without touching the real Postgres-backed implementation.
type DocumentStore interface {
	ListDocuments(ctx context.Context) ([]models.YamlDocument, error)
	GetDocument(ctx context.Context, id string) (models.YamlDocument, error)
	CreateDocument(ctx context.Context, filename, content string) (models.YamlDocument, error)
	UpdateDocument(ctx context.Context, id, filename, content string) (models.YamlDocument, error)
	DeleteDocument(ctx context.Context, id string) error
	ListVersions(ctx context.Context, documentID string) ([]models.YamlDocumentVersion, error)
}
