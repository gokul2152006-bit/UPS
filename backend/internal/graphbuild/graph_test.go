package graphbuild

import (
	"testing"

	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

func TestParseSource_Basic(t *testing.T) {
	docs, issues := ParseSource(Source{
		Name: "auth-service.yaml",
		Text: "service: Auth Service\ntype: API\ndependencies: []\nconsumers:\n  - Customer Portal\n",
	})
	if len(docs) != 1 {
		t.Fatalf("expected 1 document, got %d (issues: %+v)", len(docs), issues)
	}
	if docs[0].Service != "Auth Service" || docs[0].Type != "API" {
		t.Fatalf("unexpected doc: %+v", docs[0])
	}
	if len(docs[0].Dependencies) != 0 {
		t.Fatalf("expected no dependencies, got %v", docs[0].Dependencies)
	}
}

func TestParseSource_MissingService(t *testing.T) {
	_, issues := ParseSource(Source{Name: "bad.yaml", Text: "type: API\ndependencies: []\n"})
	if !hasLevel(issues, models.IssueError) {
		t.Fatalf("expected an error issue for missing service name, got %+v", issues)
	}
}

func TestParseSource_InvalidYaml(t *testing.T) {
	_, issues := ParseSource(Source{Name: "broken.yaml", Text: "service: [unterminated"})
	if !hasLevel(issues, models.IssueError) {
		t.Fatalf("expected a parse error, got %+v", issues)
	}
}

func TestParseSource_MultiDocument(t *testing.T) {
	text := "service: A\ntype: API\ndependencies: [B]\n---\nservice: B\ntype: API\ndependencies: []\n"
	docs, _ := ParseSource(Source{Name: "multi.yaml", Text: text})
	if len(docs) != 2 {
		t.Fatalf("expected 2 documents from multi-doc YAML, got %d", len(docs))
	}
}

func TestBuildGraph_EdgesComeFromDependenciesOnly(t *testing.T) {
	docs := []RawDocument{
		{Service: "Order Service", Type: "API", Dependencies: []string{"Inventory Service"}, Source: "order.yaml"},
		{Service: "Inventory Service", Type: "API", Consumers: []string{"Order Service"}, Source: "inventory.yaml"},
	}
	graph, _ := BuildGraph(docs)

	if len(graph.Nodes) != 2 {
		t.Fatalf("expected 2 nodes, got %d", len(graph.Nodes))
	}
	if len(graph.Edges) != 1 || graph.Edges[0].ID != "Order Service->Inventory Service" {
		t.Fatalf("expected exactly one edge Order Service->Inventory Service, got %+v", graph.Edges)
	}
}

func TestBuildGraph_InfersUndeclaredDependency(t *testing.T) {
	docs := []RawDocument{
		{Service: "Order Service", Type: "API", Dependencies: []string{"Payment Gateway"}, Source: "order.yaml"},
	}
	graph, issues := BuildGraph(docs)

	var found *models.GraphNode
	for i := range graph.Nodes {
		if graph.Nodes[i].ID == "Payment Gateway" {
			found = &graph.Nodes[i]
		}
	}
	if found == nil {
		t.Fatalf("expected an inferred node for Payment Gateway")
	}
	if found.Declared {
		t.Fatalf("inferred node should have Declared=false")
	}
	if !hasLevel(issues, models.IssueInfo) {
		t.Fatalf("expected an info issue about the inferred node")
	}
}

func TestBuildGraph_SelfReferenceIgnored(t *testing.T) {
	docs := []RawDocument{
		{Service: "Cart Service", Type: "API", Dependencies: []string{"Cart Service"}, Source: "cart.yaml"},
	}
	graph, issues := BuildGraph(docs)
	if len(graph.Edges) != 0 {
		t.Fatalf("expected no self-loop edge, got %+v", graph.Edges)
	}
	if !hasLevel(issues, models.IssueWarning) {
		t.Fatalf("expected a warning about the self-reference")
	}
}

func TestBuildGraph_NodesAndEdgesSortedById(t *testing.T) {
	docs := []RawDocument{
		{Service: "Zeta", Type: "API", Dependencies: []string{"Alpha"}, Source: "z.yaml"},
		{Service: "Alpha", Type: "API", Source: "a.yaml"},
	}
	graph, _ := BuildGraph(docs)
	if graph.Nodes[0].ID != "Alpha" || graph.Nodes[1].ID != "Zeta" {
		t.Fatalf("expected nodes sorted by id, got %+v", graph.Nodes)
	}
}

func hasLevel(issues []models.LoadIssue, level models.IssueLevel) bool {
	for _, i := range issues {
		if i.Level == level {
			return true
		}
	}
	return false
}
