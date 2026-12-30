// Command server boots the API Dependency Visualizer backend: it loads
// config from the environment, connects to Supabase Postgres, ensures
// the schema exists, and serves the REST API the frontend consumes.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"

	"github.com/ups/api-dependency-visualizer-backend/internal/config"
	"github.com/ups/api-dependency-visualizer-backend/internal/db"
	"github.com/ups/api-dependency-visualizer-backend/internal/handlers"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	store, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("database error: %v", err)
	}
	defer store.Close()

	if err := store.EnsureSchema(ctx); err != nil {
		log.Fatalf("schema error: %v", err)
	}

	gin.SetMode(cfg.GinMode)
	router := gin.New()
	router.Use(gin.Logger(), gin.Recovery())

	router.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.AllowedOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept"},
		AllowCredentials: false,
		MaxAge:           12 * time.Hour,
	}))

	router.GET("/healthz", handlers.Health)

	docHandler := handlers.NewYamlDocumentHandler(store)
	graphHandler := handlers.NewGraphHandler(store)

	api := router.Group("/api")
	{
		api.GET("/yaml-documents", docHandler.List)
		api.POST("/yaml-documents", docHandler.Create)
		api.GET("/yaml-documents/:id", docHandler.Get)
		api.PUT("/yaml-documents/:id", docHandler.Update)
		api.DELETE("/yaml-documents/:id", docHandler.Delete)
		api.GET("/yaml-documents/:id/versions", docHandler.Versions)

		api.GET("/graph", graphHandler.Get)
	}

	srv := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: router,
	}

	go func() {
		log.Printf("listening on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("shutdown error: %v", err)
	}
}
