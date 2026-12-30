// Package graphbuild is a direct Go port of the frontend's
// src/lib/yamlLoader.ts parsing + merge logic. It is the ONLY piece of
// graph-building logic that had to move server-side (because it now
// needs to run over rows fetched from Postgres instead of bundled
// files) -- the frontend's BFS/impact/metrics algorithms in
// src/lib/graph.ts are completely unchanged and untouched.
//
// Field-for-field parity with the TypeScript version is intentional:
//   - `dependencies` is the sole source of truth for edges.
//   - `consumers` is only cross-checked and reported as issues, never
//     used to invent edges.
//   - Referenced-but-never-declared components become inferred nodes
//     instead of hard errors.
//   - Self-references are dropped with a warning.
//   - Node/edge slices are sorted by id for stable, diffable output.
package graphbuild

import (
	"fmt"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"

	"github.com/ups/api-dependency-visualizer-backend/internal/models"
)

const UnknownType = "Unknown"

// RawDocument is one parsed YAML component document, prior to merging.
type RawDocument struct {
	Service      string
	Type         string
	Dependencies []string
	Consumers    []string
	Source       string
}

// Source is one named YAML text blob (a filename + its content).
type Source struct {
	Name string
	Text string
}

// yamlDoc is the loose shape used to decode arbitrary YAML mappings
// before validation, mirroring how the TS loader treats fields as
// `unknown` until checked.
type yamlDoc map[string]interface{}

// ParseSource parses one YAML text (supporting a single document, a
// `---`-multi-document stream, or a document that is itself a list) into
// zero or more RawDocuments, collecting non-fatal issues along the way.
func ParseSource(source Source) (docs []RawDocument, issues []models.LoadIssue) {
	decoder := yaml.NewDecoder(strings.NewReader(source.Text))

	var rawDocs []interface{}
	for {
		var doc interface{}
		err := decoder.Decode(&doc)
		if err != nil {
			if err.Error() == "EOF" {
				break
			}
			issues = append(issues, models.LoadIssue{
				Level:   models.IssueError,
				Source:  source.Name,
				Message: fmt.Sprintf("YAML could not be parsed: %s", firstLine(err.Error())),
			})
			return docs, issues
		}
		if doc == nil {
			continue
		}
		rawDocs = append(rawDocs, doc)
	}

	// Flatten: a document may itself be a list of components.
	var candidates []interface{}
	for _, d := range rawDocs {
		if list, ok := d.([]interface{}); ok {
			candidates = append(candidates, list...)
		} else {
			candidates = append(candidates, d)
		}
	}

	for _, candidate := range candidates {
		if candidate == nil {
			continue
		}
		record, ok := toStringKeyedMap(candidate)
		if !ok {
			issues = append(issues, models.LoadIssue{
				Level:   models.IssueError,
				Source:  source.Name,
				Message: "Skipped a document that is not a key/value mapping.",
			})
			continue
		}

		rawName := firstNonEmpty(record, "service", "name", "id")
		if rawName == "" {
			issues = append(issues, models.LoadIssue{
				Level:   models.IssueError,
				Source:  source.Name,
				Message: "Skipped a document with no `service` name.",
			})
			continue
		}
		service := strings.TrimSpace(rawName)

		typ := UnknownType
		if rawType, present := record["type"]; present {
			if s, ok := rawType.(string); ok && strings.TrimSpace(s) != "" {
				typ = strings.TrimSpace(s)
			} else {
				issues = append(issues, models.LoadIssue{
					Level:   models.IssueWarning,
					Source:  source.Name,
					Message: fmt.Sprintf("\"%s\": `type` is not text, defaulted to %s.", service, UnknownType),
				})
			}
		}

		deps, depIssues := toNameList(record["dependencies"], "dependencies", service, source.Name)
		cons, consIssues := toNameList(record["consumers"], "consumers", service, source.Name)
		issues = append(issues, depIssues...)
		issues = append(issues, consIssues...)

		docs = append(docs, RawDocument{
			Service:      service,
			Type:         typ,
			Dependencies: deps,
			Consumers:    cons,
			Source:       source.Name,
		})
	}

	if len(docs) == 0 && len(issues) == 0 {
		issues = append(issues, models.LoadIssue{
			Level:   models.IssueWarning,
			Source:  source.Name,
			Message: "No components found in this file.",
		})
	}

	return docs, issues
}

// mergedDoc is a RawDocument plus the accumulated list of source files
// it was seen in, used while merging multiple sources into one graph.
type mergedDoc struct {
	RawDocument
	sources []string
}

// BuildGraph merges parsed documents into a single deduped graph. This
// is the Go equivalent of buildGraph() in yamlLoader.ts.
func BuildGraph(documents []RawDocument) (models.Graph, []models.LoadIssue) {
	var issues []models.LoadIssue
	merged := map[string]*mergedDoc{}
	var order []string

	for _, doc := range documents {
		existing, ok := merged[doc.Service]
		if !ok {
			merged[doc.Service] = &mergedDoc{RawDocument: doc, sources: []string{doc.Source}}
			order = append(order, doc.Service)
			continue
		}
		if existing.Type != doc.Type && doc.Type != UnknownType && existing.Type != UnknownType {
			issues = append(issues, models.LoadIssue{
				Level:  models.IssueWarning,
				Source: doc.Source,
				Message: fmt.Sprintf(
					"\"%s\" is declared twice with different types (\"%s\" and \"%s\"); kept \"%s\".",
					doc.Service, existing.Type, doc.Type, existing.Type),
			})
		}
		if existing.Type == UnknownType {
			existing.Type = doc.Type
		}
		existing.Dependencies = unionStrings(existing.Dependencies, doc.Dependencies)
		existing.Consumers = unionStrings(existing.Consumers, doc.Consumers)
		if !containsString(existing.sources, doc.Source) {
			existing.sources = append(existing.sources, doc.Source)
		}
	}

	nodes := map[string]*models.GraphNode{}
	for _, name := range order {
		doc := merged[name]
		nodes[name] = &models.GraphNode{
			ID:       name,
			Name:     name,
			Type:     doc.Type,
			Declared: true,
			Sources:  doc.sources,
		}
	}

	inferred := map[string]bool{}
	ensureNode := func(name, from string) {
		if _, exists := nodes[name]; exists {
			return
		}
		nodes[name] = &models.GraphNode{
			ID:       name,
			Name:     name,
			Type:     UnknownType,
			Declared: false,
			Sources:  []string{from},
		}
		inferred[name] = true
	}

	edges := map[string]*models.GraphEdge{}
	for _, name := range order {
		doc := merged[name]
		for _, dep := range doc.Dependencies {
			ensureNode(dep, doc.Source)
			if dep == doc.Service {
				issues = append(issues, models.LoadIssue{
					Level:   models.IssueWarning,
					Source:  doc.Source,
					Message: fmt.Sprintf("\"%s\" lists itself as a dependency; the self-reference was ignored.", doc.Service),
				})
				continue
			}
			id := EdgeID(doc.Service, dep)
			edges[id] = &models.GraphEdge{ID: id, Source: doc.Service, Target: dep}
		}
		for _, consumer := range doc.Consumers {
			ensureNode(consumer, doc.Source)
			if consumer == doc.Service {
				issues = append(issues, models.LoadIssue{
					Level:   models.IssueWarning,
					Source:  doc.Source,
					Message: fmt.Sprintf("\"%s\" lists itself as a consumer; the self-reference was ignored.", doc.Service),
				})
			}
		}
	}

	// Bidirectional cross-check between `consumers` and `dependencies`,
	// exactly as the frontend does: informational only, never mutates edges.
	for _, name := range order {
		doc := merged[name]
		for _, consumer := range doc.Consumers {
			if consumer == doc.Service {
				continue
			}
			if _, exists := edges[EdgeID(consumer, doc.Service)]; !exists {
				issues = append(issues, models.LoadIssue{
					Level:  models.IssueWarning,
					Source: doc.Source,
					Message: fmt.Sprintf(
						"\"%s\" lists \"%s\" as a consumer, but \"%s\" does not list \"%s\" in its dependencies. Edges come from `dependencies`, so no edge was created.",
						doc.Service, consumer, consumer, doc.Service),
				})
			}
		}
		for _, dep := range doc.Dependencies {
			target, exists := merged[dep]
			if exists && !containsString(target.Consumers, doc.Service) {
				issues = append(issues, models.LoadIssue{
					Level:  models.IssueWarning,
					Source: doc.Source,
					Message: fmt.Sprintf(
						"\"%s\" depends on \"%s\", but \"%s\" does not list \"%s\" in its consumers. The edge was still created.",
						doc.Service, dep, dep, doc.Service),
				})
			}
		}
	}

	inferredNames := make([]string, 0, len(inferred))
	for name := range inferred {
		inferredNames = append(inferredNames, name)
	}
	sort.Strings(inferredNames)
	for _, name := range inferredNames {
		issues = append(issues, models.LoadIssue{
			Level:   models.IssueInfo,
			Message: fmt.Sprintf("\"%s\" is referenced by other components but never declared; added as an inferred %s component.", name, UnknownType),
		})
	}

	nodeList := make([]models.GraphNode, 0, len(nodes))
	for _, n := range nodes {
		nodeList = append(nodeList, *n)
	}
	sort.Slice(nodeList, func(i, j int) bool { return nodeList[i].ID < nodeList[j].ID })

	edgeList := make([]models.GraphEdge, 0, len(edges))
	for _, e := range edges {
		edgeList = append(edgeList, *e)
	}
	sort.Slice(edgeList, func(i, j int) bool { return edgeList[i].ID < edgeList[j].ID })

	return models.Graph{Nodes: nodeList, Edges: edgeList}, issues
}

// LoadFromSources parses + merges a set of YAML sources into one graph,
// mirroring loadGraphFromSources() in yamlLoader.ts.
func LoadFromSources(sources []Source) (models.Graph, []models.LoadIssue, int, []string) {
	var issues []models.LoadIssue
	var documents []RawDocument
	names := make([]string, 0, len(sources))

	for _, source := range sources {
		docs, srcIssues := ParseSource(source)
		issues = append(issues, srcIssues...)
		documents = append(documents, docs...)
		names = append(names, source.Name)
	}

	graph, buildIssues := BuildGraph(documents)
	issues = append(issues, buildIssues...)

	return graph, issues, len(documents), names
}

func EdgeID(source, target string) string {
	return source + "->" + target
}

// --- small helpers ---

func firstLine(s string) string {
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		return s[:i]
	}
	return s
}

func firstNonEmpty(record yamlDoc, keys ...string) string {
	for _, k := range keys {
		if v, ok := record[k]; ok {
			if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
				return s
			}
		}
	}
	return ""
}

// toStringKeyedMap normalizes the two shapes gopkg.in/yaml.v3 may
// produce for a mapping (map[string]interface{} or
// map[interface{}]interface{}) into a single yamlDoc.
func toStringKeyedMap(v interface{}) (yamlDoc, bool) {
	switch m := v.(type) {
	case map[string]interface{}:
		return yamlDoc(m), true
	case map[interface{}]interface{}:
		out := make(yamlDoc, len(m))
		for k, val := range m {
			ks, ok := k.(string)
			if !ok {
				return nil, false
			}
			out[ks] = val
		}
		return out, true
	default:
		return nil, false
	}
}

// toNameList accepts a list, a single scalar, or nothing, mirroring
// toNameList() in yamlLoader.ts, including its warning for non-text entries.
func toNameList(value interface{}, field, service, source string) ([]string, []models.LoadIssue) {
	if value == nil {
		return nil, nil
	}
	var raw []interface{}
	if list, ok := value.([]interface{}); ok {
		raw = list
	} else {
		raw = []interface{}{value}
	}

	var issues []models.LoadIssue
	seen := map[string]bool{}
	var names []string
	for _, entry := range raw {
		switch e := entry.(type) {
		case string:
			trimmed := strings.TrimSpace(e)
			if trimmed != "" && !seen[trimmed] {
				seen[trimmed] = true
				names = append(names, trimmed)
			}
		case int, int64, float64, bool:
			s := fmt.Sprintf("%v", e)
			if !seen[s] {
				seen[s] = true
				names = append(names, s)
			}
		default:
			issues = append(issues, models.LoadIssue{
				Level:   models.IssueWarning,
				Source:  source,
				Message: fmt.Sprintf("\"%s\": ignored a non-text entry in `%s`.", service, field),
			})
		}
	}
	return names, issues
}

func unionStrings(a, b []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range append(append([]string{}, a...), b...) {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

func containsString(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}
