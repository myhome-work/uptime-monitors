package main

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Server struct {
	db *pgxpool.Pool
}

type Heartbeat struct {
        ID           int       `json:"id"`
        MonitorID    int       `json:"monitor_id"`
        Status       string    `json:"status"`
        StatusCode   *int      `json:"status_code"`
        LatencyMS    *int      `json:"latency_ms"`
        ErrorMessage *string   `json:"error_message"`
        CheckedAt    time.Time `json:"checked_at"`
}

func (s *Server) healthz(w http.ResponseWriter, r *http.Request) {
	if err := s.db.Ping(r.Context()); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unhealthy"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "healthy"})
}

func (s *Server) listMonitors(w http.ResponseWriter, r *http.Request) {
	query := `
	SELECT
		m.id, m.name, m.url, m.interval_seconds, m.is_active, m.created_at,
		COALESCE(h.status, 'UNKNOWN') AS last_status,
		h.latency_ms,
		h.checked_at
	FROM monitors m
	LEFT JOIN LATERAL (
		SELECT status, latency_ms, checked_at
		FROM heartbeats
		WHERE monitor_id = m.id
		ORDER BY checked_at DESC
		LIMIT 1
	) h ON true
	ORDER BY m.id ASC;
	`

	rows, err := s.db.Query(r.Context(), query)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to fetch monitors"})
		return
	}
	defer rows.Close()

	monitors := []Monitor{}
	for rows.Next() {
		var m Monitor
		if err := rows.Scan(
			&m.ID, &m.Name, &m.URL, &m.IntervalSeconds, &m.IsActive, &m.CreatedAt,
			&m.LastStatus, &m.LastLatencyMs, &m.LastCheckedAt,
		); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to scan monitor"})
			return
		}
		monitors = append(monitors, m)
	}
	writeJSON(w, http.StatusOK, monitors)
}

func (s *Server) createMonitor(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Name            string `json:"name"`
		URL             string `json:"url"`
		IntervalSeconds int    `json:"interval_seconds"`
	}

	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request payload"})
		return
	}

	input.Name = strings.TrimSpace(input.Name)
	input.URL = strings.TrimSpace(input.URL)
	if input.Name == "" || (!strings.HasPrefix(input.URL, "http://") && !strings.HasPrefix(input.URL, "https://")) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid monitor data"})
		return
	}
	if input.IntervalSeconds <= 0 {
		input.IntervalSeconds = 60
	}

	var id int
	err := s.db.QueryRow(r.Context(), `
		INSERT INTO monitors (name, url, interval_seconds)
		VALUES ($1, $2, $3)
		RETURNING id
	`, input.Name, input.URL, input.IntervalSeconds).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to create monitor"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": id, "message": "Monitor created successfully"})
}

func (s *Server) deleteMonitor(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.Atoi(idStr)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid monitor ID"})
		return
	}
	cmd, err := s.db.Exec(r.Context(), "DELETE FROM monitors WHERE id = $1", id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to delete monitor"})
		return
	}
	if cmd.RowsAffected() == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Monitor not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "Monitor deleted successfully"})
}

func (s *Server) toggleMonitor(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.Atoi(idStr)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid monitor ID"})
		return
	}

	var isActive bool
	err = s.db.QueryRow(r.Context(), `
		UPDATE monitors
		SET is_active = NOT is_active
		WHERE id = $1
		RETURNING is_active
	`, id).Scan(&isActive)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Monitor not found"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"id": id, "is_active": isActive})
}

func (s *Server) getHeartbeats(w http.ResponseWriter, r *http.Request) {
        idStr := r.PathValue("id")
        monitorID, err := strconv.Atoi(idStr)
        if err != nil {
                writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid monitor ID"})
                return
        }

        query := `
        SELECT id, monitor_id, status, status_code, latency_ms, error_message, checked_at
        FROM heartbeats
        WHERE monitor_id = $1
        ORDER BY checked_at DESC
        LIMIT 30
        `
        rows, err := s.db.Query(r.Context(), query, monitorID)
        if err != nil {
                writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to fetch heartbeats"})
                return
        }
        defer rows.Close()

        heartbeats := []Heartbeat{}
        for rows.Next() {
                var h Heartbeat
                if err := rows.Scan(&h.ID, &h.MonitorID, &h.Status, &h.StatusCode, &h.LatencyMS, &h.ErrorMessage, &h.CheckedAt); err != nil {
                        writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to scan heartbeat"})
                        return
                }
                heartbeats = append(heartbeats, h)
        }

        writeJSON(w, http.StatusOK, heartbeats)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}
