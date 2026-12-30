// Package yamlvalidate validates a single submitted YAML document before
// it is written to Postgres (requirement: "Validate YAML in the Go
// backend before saving"). It reuses graphbuild.ParseSource -- the exact
// same parsing rules the graph builder applies -- so a document that
// validates here is guaranteed to parse identically when /api/graph
// later merges it with everything else.
package yamlvalidate

import (
	"github.com/ups/api-dependency-visualizer-backend/internal/graphbuild"
	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

// Result carries every issue found, plus whether the document is
// acceptable to save. Warnings and info never block a save; only
// "error"-level issues (unparsable YAML, no `service` name, or a
// document that isn't a mapping) do.
type Result struct {
	Valid  bool
	Issues []models.LoadIssue
	Docs   []graphbuild.RawDocument
}

// Validate parses filename+content as a YAML source and reports whether
// it is safe to persist.
func Validate(filename, content string) Result {
	docs, issues := graphbuild.ParseSource(graphbuild.Source{Name: filename, Text: content})

	valid := true
	for _, issue := range issues {
		if issue.Level == models.IssueError {
			valid = false
			break
		}
	}
	if len(docs) == 0 {
		valid = false
	}

	return Result{Valid: valid, Issues: issues, Docs: docs}
}
