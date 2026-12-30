// Package config loads runtime configuration from environment variables
// (optionally via a .env file for local development). No secret ever has
// a hardcoded fallback in source -- everything sensitive is required.
package config

import (
	"fmt"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	// Port the HTTP server listens on.
	Port string
	// DatabaseURL is the Supabase/Postgres connection string
	// (postgres://user:pass@host:port/dbname?sslmode=require).
	// This lives ONLY in the backend process; it is never sent to the
	// frontend or embedded in any client-visible response.
	DatabaseURL string
	// AllowedOrigins is the list of origins the CORS middleware accepts,
	// e.g. the Vite dev server or the deployed frontend URL.
	AllowedOrigins []string
	// GinMode is "debug", "release", or "test".
	GinMode string
}

// Load reads .env (if present -- it's fine if it isn't, e.g. in
// production where real env vars are injected by the platform) and then
// required env vars. It fails fast if anything required is missing so a
// misconfigured deployment never boots with the wrong (or no) database.
func Load() (*Config, error) {
	_ = godotenv.Load() // ignore error: .env is optional

	cfg := &Config{
		Port:        getOrDefault("PORT", "8080"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		GinMode:     getOrDefault("GIN_MODE", "release"),
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required (Supabase Postgres connection string)")
	}

	origins := getOrDefault("ALLOWED_ORIGINS", "http://localhost:5173")
	for _, o := range strings.Split(origins, ",") {
		o = strings.TrimSpace(o)
		if o != "" {
			cfg.AllowedOrigins = append(cfg.AllowedOrigins, o)
		}
	}

	return cfg, nil
}

func getOrDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
