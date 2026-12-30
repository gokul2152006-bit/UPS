// Package models defines the data shapes shared across the backend:
// database rows and the JSON contracts the frontend already expects.
//
// GraphNode / GraphEdge / Graph / LoadIssue intentionally mirror
// src/lib/types.ts field-for-field (same JSON keys) so the existing,
// unmodified frontend graph engine (src/lib/graph.ts, src/lib/view.ts)
// can consume the backend's /api/graph response with zero changes.
package models

import "time"

// YamlDocument is one row in the yaml_documents table: the current,
// latest version of a single YAML file.
type YamlDocument struct {
	ID        string    `json:"id"`
	Filename  string    `json:"filename"`
	Content   string    `json:"content"`
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// YamlDocumentVersion is one immutable snapshot in yaml_document_versions,
// written every time a document is created, updated, or deleted.
type YamlDocumentVersion struct {
	ID         string    `json:"id"`
	DocumentID string    `json:"document_id"`
	Filename   string    `json:"filename"`
	Version    int       `json:"version"`
	Content    string    `json:"content"`
	ChangeType string    `json:"change_type"` // "created" | "updated" | "deleted"
	CreatedAt  time.Time `json:"created_at"`
}

// CreateYamlDocumentRequest is the POST /api/yaml-documents body.
type CreateYamlDocumentRequest struct {
	Filename string `json:"filename" binding:"required"`
	Content  string `json:"content" binding:"required"`
}

// UpdateYamlDocumentRequest is the PUT /api/yaml-documents/:id body.
type UpdateYamlDocumentRequest struct {
	Filename string `json:"filename" binding:"required"`
	Content  string `json:"content" binding:"required"`
}

// IssueLevel mirrors the frontend's IssueLevel union type.
type IssueLevel string

const (
	IssueError   IssueLevel = "error"
	IssueWarning IssueLevel = "warning"
	IssueInfo    IssueLevel = "info"
)

// LoadIssue mirrors src/lib/types.ts LoadIssue.
type LoadIssue struct {
	Level   IssueLevel `json:"level"`
	Message string     `json:"message"`
	Source  string     `json:"source,omitempty"`
}

// GraphNode mirrors src/lib/types.ts GraphNode.
type GraphNode struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	Declared bool     `json:"declared"`
	Sources  []string `json:"sources"`
}

// GraphEdge mirrors src/lib/types.ts GraphEdge.
type GraphEdge struct {
	ID     string `json:"id"`
	Source string `json:"source"`
	Target string `json:"target"`
}

// Graph mirrors src/lib/types.ts Graph.
type Graph struct {
	Nodes []GraphNode `json:"nodes"`
	Edges []GraphEdge `json:"edges"`
}

// GraphResponse is the full GET /api/graph payload. It mirrors the shape
// of the frontend's existing LoadResult (src/lib/yamlLoader.ts) so
// App.tsx can set it into the store with no new parsing on the client.
type GraphResponse struct {
	Graph         Graph       `json:"graph"`
	Issues        []LoadIssue `json:"issues"`
	DocumentCount int         `json:"documentCount"`
	SourceNames   []string    `json:"sourceNames"`
	DatasetName   string      `json:"datasetName"`
	FileCount     int         `json:"fileCount"`
}

// ErrorResponse is the standard JSON error body returned by every handler.
type ErrorResponse struct {
	Error  string      `json:"error"`
	Issues []LoadIssue `json:"issues,omitempty"`
}
