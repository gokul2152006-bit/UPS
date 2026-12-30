// Package handlers wires HTTP requests to the db and graphbuild/yamlvalidate
// packages. Handlers stay thin: parse input, call a store/validate
// function, shape the JSON response. No SQL and no YAML-parsing logic
// lives in this file.
package handlers

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/ups/api-dependency-visualizer-backend/internal/db"
	"github.com/ups/api-dependency-visualizer-backend/internal/models"
	"github.com/ups/api-dependency-visualizer-backend/internal/yamlvalidate"
)

type YamlDocumentHandler struct {
	Store DocumentStore
}

func NewYamlDocumentHandler(store DocumentStore) *YamlDocumentHandler {
	return &YamlDocumentHandler{Store: store}
}

// GET /api/yaml-documents
func (h *YamlDocumentHandler) List(c *gin.Context) {
	docs, err := h.Store.ListDocuments(c.Request.Context())
	if err != nil {
		respondDBError(c, err)
		return
	}
	if docs == nil {
		docs = []models.YamlDocument{}
	}
	c.JSON(http.StatusOK, gin.H{"documents": docs})
}

// GET /api/yaml-documents/:id
func (h *YamlDocumentHandler) Get(c *gin.Context) {
	id := c.Param("id")
	doc, err := h.Store.GetDocument(c.Request.Context(), id)
	if err != nil {
		respondDBError(c, err)
		return
	}
	c.JSON(http.StatusOK, doc)
}

// POST /api/yaml-documents
// Validates the YAML before writing anything to the database. Rejects
// with 422 and the validation issues if the document doesn't parse or
// has no `service` name.
func (h *YamlDocumentHandler) Create(c *gin.Context) {
	var req models.CreateYamlDocumentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: "filename and content are required"})
		return
	}

	result := yamlvalidate.Validate(req.Filename, req.Content)
	if !result.Valid {
		c.JSON(http.StatusUnprocessableEntity, models.ErrorResponse{
			Error:  "YAML failed validation",
			Issues: result.Issues,
		})
		return
	}

	doc, err := h.Store.CreateDocument(c.Request.Context(), req.Filename, req.Content)
	if err != nil {
		if db.IsUniqueViolation(err) {
			c.JSON(http.StatusConflict, models.ErrorResponse{
				Error: "a document with this filename already exists",
			})
			return
		}
		respondDBError(c, err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{"document": doc, "issues": result.Issues})
}

// PUT /api/yaml-documents/:id
// Same validate-before-write guarantee as Create, then bumps the version
// and records a version-history snapshot.
func (h *YamlDocumentHandler) Update(c *gin.Context) {
	id := c.Param("id")
	var req models.UpdateYamlDocumentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: "filename and content are required"})
		return
	}

	result := yamlvalidate.Validate(req.Filename, req.Content)
	if !result.Valid {
		c.JSON(http.StatusUnprocessableEntity, models.ErrorResponse{
			Error:  "YAML failed validation",
			Issues: result.Issues,
		})
		return
	}

	doc, err := h.Store.UpdateDocument(c.Request.Context(), id, req.Filename, req.Content)
	if err != nil {
		if db.IsUniqueViolation(err) {
			c.JSON(http.StatusConflict, models.ErrorResponse{
				Error: "another document already uses this filename",
			})
			return
		}
		respondDBError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"document": doc, "issues": result.Issues})
}

// DELETE /api/yaml-documents/:id
func (h *YamlDocumentHandler) Delete(c *gin.Context) {
	id := c.Param("id")
	if err := h.Store.DeleteDocument(c.Request.Context(), id); err != nil {
		respondDBError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// GET /api/yaml-documents/:id/versions
func (h *YamlDocumentHandler) Versions(c *gin.Context) {
	id := c.Param("id")
	versions, err := h.Store.ListVersions(c.Request.Context(), id)
	if err != nil {
		respondDBError(c, err)
		return
	}
	if versions == nil {
		versions = []models.YamlDocumentVersion{}
	}
	c.JSON(http.StatusOK, gin.H{"versions": versions})
}

func respondDBError(c *gin.Context, err error) {
	if errors.Is(err, db.ErrNotFound) {
		c.JSON(http.StatusNotFound, models.ErrorResponse{Error: "document not found"})
		return
	}
	c.JSON(http.StatusInternalServerError, models.ErrorResponse{Error: "internal server error"})
}
