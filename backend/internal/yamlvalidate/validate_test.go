package yamlvalidate

import "testing"

func TestValidate_AcceptsWellFormedDocument(t *testing.T) {
	result := Validate("auth-service.yaml", "service: Auth Service\ntype: API\ndependencies: []\n")
	if !result.Valid {
		t.Fatalf("expected valid document, got issues: %+v", result.Issues)
	}
}

func TestValidate_RejectsBrokenYaml(t *testing.T) {
	result := Validate("broken.yaml", "service: [unterminated")
	if result.Valid {
		t.Fatalf("expected invalid result for broken YAML")
	}
}

func TestValidate_RejectsMissingServiceName(t *testing.T) {
	result := Validate("no-name.yaml", "type: API\ndependencies: []\n")
	if result.Valid {
		t.Fatalf("expected invalid result when `service` is missing")
	}
}

func TestValidate_WarningsDoNotBlockSave(t *testing.T) {
	// Self-reference produces a warning, not an error -- should still save.
	result := Validate("cart.yaml", "service: Cart Service\ndependencies: [Cart Service]\n")
	if !result.Valid {
		t.Fatalf("expected warnings to not block save, got issues: %+v", result.Issues)
	}
}
