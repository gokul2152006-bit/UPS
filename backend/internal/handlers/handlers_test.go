package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/ups/api-dependency-visualizer-backend/internal/db"
	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

// fakeStore is an in-memory stand-in for *db.Store, so handler tests
// never touch a real database.
type fakeStore struct {
	docs     map[string]models.YamlDocument
	versions map[string][]models.YamlDocumentVersion
	nextID   int
}

func newFakeStore() *fakeStore {
	return &fakeStore{docs: map[string]models.YamlDocument{}, versions: map[string][]models.YamlDocumentVersion{}}
}

func (f *fakeStore) ListDocuments(ctx context.Context) ([]models.YamlDocument, error) {
	var out []models.YamlDocument
	for _, d := range f.docs {
		out = append(out, d)
	}
	return out, nil
}

func (f *fakeStore) GetDocument(ctx context.Context, id string) (models.YamlDocument, error) {
	d, ok := f.docs[id]
	if !ok {
		return models.YamlDocument{}, db.ErrNotFound
	}
	return d, nil
}

func (f *fakeStore) CreateDocument(ctx context.Context, filename, content string) (models.YamlDocument, error) {
	for _, d := range f.docs {
		if d.Filename == filename {
			return models.YamlDocument{}, &fakeUniqueErr{}
		}
	}
	f.nextID++
	id := itoa(f.nextID)
	d := models.YamlDocument{ID: id, Filename: filename, Content: content, Version: 1, CreatedAt: time.Now(), UpdatedAt: time.Now()}
	f.docs[id] = d
	f.versions[id] = append(f.versions[id], models.YamlDocumentVersion{ID: id + "-v1", DocumentID: id, Filename: filename, Version: 1, Content: content, ChangeType: "created", CreatedAt: time.Now()})
	return d, nil
}

func (f *fakeStore) UpdateDocument(ctx context.Context, id, filename, content string) (models.YamlDocument, error) {
	d, ok := f.docs[id]
	if !ok {
		return models.YamlDocument{}, db.ErrNotFound
	}
	d.Filename = filename
	d.Content = content
	d.Version++
	d.UpdatedAt = time.Now()
	f.docs[id] = d
	f.versions[id] = append(f.versions[id], models.YamlDocumentVersion{ID: id + "-vN", DocumentID: id, Filename: filename, Version: d.Version, Content: content, ChangeType: "updated", CreatedAt: time.Now()})
	return d, nil
}

func (f *fakeStore) DeleteDocument(ctx context.Context, id string) error {
	if _, ok := f.docs[id]; !ok {
		return db.ErrNotFound
	}
	delete(f.docs, id)
	return nil
}

func (f *fakeStore) ListVersions(ctx context.Context, documentID string) ([]models.YamlDocumentVersion, error) {
	return f.versions[documentID], nil
}

type fakeUniqueErr struct{}

func (e *fakeUniqueErr) Error() string    { return "duplicate filename" }
func (e *fakeUniqueErr) SQLState() string { return "23505" }

func itoa(n int) string {
	return time.Unix(int64(n), 0).Format("150405") + "-" + string(rune('a'+n))
}

func setupRouter(store *fakeStore) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	h := NewYamlDocumentHandler(store)
	g := NewGraphHandler(store)
	api := r.Group("/api")
	api.GET("/yaml-documents", h.List)
	api.POST("/yaml-documents", h.Create)
	api.GET("/yaml-documents/:id", h.Get)
	api.PUT("/yaml-documents/:id", h.Update)
	api.DELETE("/yaml-documents/:id", h.Delete)
	api.GET("/yaml-documents/:id/versions", h.Versions)
	api.GET("/graph", g.Get)
	return r
}

func TestCreate_ValidYaml_Returns201(t *testing.T) {
	r := setupRouter(newFakeStore())
	body, _ := json.Marshal(models.CreateYamlDocumentRequest{
		Filename: "auth-service.yaml",
		Content:  "service: Auth Service\ntype: API\ndependencies: []\n",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/yaml-documents", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", w.Code, w.Body.String())
	}
}

func TestCreate_InvalidYaml_Returns422(t *testing.T) {
	r := setupRouter(newFakeStore())
	body, _ := json.Marshal(models.CreateYamlDocumentRequest{
		Filename: "broken.yaml",
		Content:  "type: API\ndependencies: []\n", // no `service` field
	})
	req := httptest.NewRequest(http.MethodPost, "/api/yaml-documents", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 for YAML with no service name, got %d: %s", w.Code, w.Body.String())
	}
}

func TestGraph_ReflectsCreatedDocuments(t *testing.T) {
	store := newFakeStore()
	r := setupRouter(store)

	create := func(filename, content string) {
		body, _ := json.Marshal(models.CreateYamlDocumentRequest{Filename: filename, Content: content})
		req := httptest.NewRequest(http.MethodPost, "/api/yaml-documents", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("setup create failed: %d %s", w.Code, w.Body.String())
		}
	}

	create("auth-service.yaml", "service: Auth Service\ntype: API\ndependencies: []\n")
	create("customer-service.yaml", "service: Customer Service\ntype: API\ndependencies: [Auth Service]\n")

	req := httptest.NewRequest(http.MethodGet, "/api/graph", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 from /api/graph, got %d: %s", w.Code, w.Body.String())
	}

	var resp models.GraphResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to decode graph response: %v", err)
	}
	if len(resp.Graph.Nodes) != 2 {
		t.Fatalf("expected 2 nodes after 2 creates, got %d", len(resp.Graph.Nodes))
	}
	if len(resp.Graph.Edges) != 1 {
		t.Fatalf("expected 1 edge, got %d", len(resp.Graph.Edges))
	}
}

func TestDelete_ThenGraph_NoLongerIncludesDocument(t *testing.T) {
	store := newFakeStore()
	r := setupRouter(store)

	body, _ := json.Marshal(models.CreateYamlDocumentRequest{
		Filename: "cart-service.yaml",
		Content:  "service: Cart Service\ntype: API\ndependencies: []\n",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/yaml-documents", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	var created struct {
		Document models.YamlDocument `json:"document"`
	}
	json.Unmarshal(w.Body.Bytes(), &created)

	delReq := httptest.NewRequest(http.MethodDelete, "/api/yaml-documents/"+created.Document.ID, nil)
	delW := httptest.NewRecorder()
	r.ServeHTTP(delW, delReq)
	if delW.Code != http.StatusNoContent {
		t.Fatalf("expected 204 on delete, got %d", delW.Code)
	}

	graphReq := httptest.NewRequest(http.MethodGet, "/api/graph", nil)
	graphW := httptest.NewRecorder()
	r.ServeHTTP(graphW, graphReq)

	var resp models.GraphResponse
	json.Unmarshal(graphW.Body.Bytes(), &resp)
	if len(resp.Graph.Nodes) != 0 {
		t.Fatalf("expected graph to be empty after delete, got %d nodes", len(resp.Graph.Nodes))
	}
}
