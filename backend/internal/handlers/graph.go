package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/ups/api-dependency-visualizer-backend/internal/graphbuild"
	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

type GraphHandler struct {
	Store DocumentStore
}

func NewGraphHandler(store DocumentStore) *GraphHandler {
	return &GraphHandler{Store: store}
}

// GET /api/graph
//
// Reads every current YAML document from Supabase Postgres and
// dynamically rebuilds the dependency graph on every call -- nothing is
// cached, so an add/edit/delete is reflected the moment the frontend
// re-fetches this endpoint. The response shape matches the frontend's
// existing LoadResult (graph + issues + counts), so App.tsx can hand it
// straight to the store with no new client-side parsing.
func (h *GraphHandler) Get(c *gin.Context) {
	docs, err := h.Store.ListDocuments(c.Request.Context())
	if err != nil {
		respondDBError(c, err)
		return
	}

	sources := make([]graphbuild.Source, 0, len(docs))
	for _, d := range docs {
		sources = append(sources, graphbuild.Source{Name: d.Filename, Text: d.Content})
	}

	graph, issues, documentCount, sourceNames := graphbuild.LoadFromSources(sources)
	if issues == nil {
		issues = []models.LoadIssue{}
	}
	if sourceNames == nil {
		sourceNames = []string{}
	}

	c.JSON(http.StatusOK, models.GraphResponse{
		Graph:         graph,
		Issues:        issues,
		DocumentCount: documentCount,
		SourceNames:   sourceNames,
		DatasetName:   "Supabase dataset",
		FileCount:     len(docs),
	})
}
