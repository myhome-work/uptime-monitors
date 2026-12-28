package main

import (
	"context"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func startWorker(ctx context.Context, db *pgxpool.Pool) {
	ticker := time.NewTicker(1 * time.Minute)
	defer ticker.Stop()

	client := &http.Client{Timeout: 10 * time.Second}
	checkAllMonitors(ctx, db, client) // Initial check on startup

	for {
		select {
		case <-ctx.Done():
			log.Println("Worker shutting down")
			return
		case <-ticker.C:
			checkAllMonitors(ctx, db, client)
		}
	}
}

func checkAllMonitors(ctx context.Context, db *pgxpool.Pool, client *http.Client) {
	rows, err := db.Query(ctx, "SELECT id, url FROM monitors WHERE is_active = true")
	if err != nil {
		log.Printf("Failed to fetch monitors: %v", err)
		return
	}
	defer rows.Close()

	type target struct {
		ID  int
		URL string
	}

	var targets []target
	for rows.Next() {
		var t target
		if err := rows.Scan(&t.ID, &t.URL); err == nil {
			targets = append(targets, t)
		}
	}

	for _, t := range targets {
		go pingTarget(ctx, db, client, t.ID, t.URL)
	}
}

func pingTarget(ctx context.Context, db *pgxpool.Pool, client *http.Client, id int, url string) {
	start := time.Now()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		saveHeartbeat(ctx, db, id, "DOWN", nil, nil, err.Error())
		return
	}
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
		req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

	resp, err := client.Do(req)
	latency := int(time.Since(start).Milliseconds())

	if err != nil {
		saveHeartbeat(ctx, db, id, "DOWN", nil, &latency, err.Error())
		return
	}
	defer resp.Body.Close()

	status := "UP"
	if resp.StatusCode >= 400 {
		status = "DOWN"
	}
	saveHeartbeat(ctx, db, id, status, &resp.StatusCode, &latency, "")
}

func saveHeartbeat(ctx context.Context, db *pgxpool.Pool, monitorID int, status string, code *int, latency *int, errMsg string) {
	_, err := db.Exec(ctx, `
		INSERT INTO heartbeats (monitor_id, status, status_code, latency_ms, error_message)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''))
	`, monitorID, status, code, latency, errMsg)
	if err != nil {
		log.Printf("gagal menyimpan heartbeat monitor %d: %v", monitorID, err)
	}
}
