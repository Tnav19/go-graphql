package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/graphql-go/graphql"
	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
)

type hearing struct {
	ID                                           int
	Reference, Title, Court, HearingDate, Status string
}

type store interface {
	list(context.Context, string) ([]hearing, error)
	create(context.Context, hearing) (hearing, error)
	update(context.Context, int, string) (hearing, error)
}

var (
	errDuplicate = errors.New("A hearing with this case reference already exists.")
	errMissing   = errors.New("Hearing not found.")
)

type postgres struct{ *sql.DB }

const columns = "id, reference, title, court, hearing_date::text, status"

type scanner interface{ Scan(...any) error }

func scan(row scanner) (hearing, error) {
	var h hearing
	err := row.Scan(&h.ID, &h.Reference, &h.Title, &h.Court, &h.HearingDate, &h.Status)
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return h, errMissing
	case errors.As(err, &pgErr) && pgErr.Code == "23505":
		return h, errDuplicate
	}
	return h, err
}

func (db postgres) list(ctx context.Context, date string) ([]hearing, error) {
	rows, err := db.QueryContext(ctx, "SELECT "+columns+" FROM cases WHERE hearing_date = $1::date ORDER BY id", date)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []hearing{}
	for rows.Next() {
		h, err := scan(rows)
		if err != nil {
			return nil, err
		}
		result = append(result, h)
	}
	return result, rows.Err()
}

func (db postgres) create(ctx context.Context, h hearing) (hearing, error) {
	return scan(db.QueryRowContext(ctx,
		"INSERT INTO cases (reference, title, court, hearing_date) VALUES ($1, $2, $3, $4::date) RETURNING "+columns,
		h.Reference, h.Title, h.Court, h.HearingDate))
}

func (db postgres) update(ctx context.Context, id int, status string) (hearing, error) {
	return scan(db.QueryRowContext(ctx, "UPDATE cases SET status = $1 WHERE id = $2 RETURNING "+columns, status, id))
}

type demoStore struct {
	mu       sync.Mutex
	hearings []hearing
}

func (d *demoStore) list(_ context.Context, date string) ([]hearing, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	result := []hearing{}
	for _, h := range d.hearings {
		if h.HearingDate == date {
			result = append(result, h)
		}
	}
	return result, nil
}

func (d *demoStore) create(_ context.Context, h hearing) (hearing, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for _, existing := range d.hearings {
		if existing.Reference == h.Reference {
			return hearing{}, errDuplicate
		}
	}
	h.ID = len(d.hearings) + 1
	h.Status = "SCHEDULED"
	d.hearings = append(d.hearings, h)
	return h, nil
}

func (d *demoStore) update(_ context.Context, id int, status string) (hearing, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if id < 1 || id > len(d.hearings) {
		return hearing{}, errMissing
	}
	d.hearings[id-1].Status = status
	return d.hearings[id-1], nil
}

func validDate(value string) bool {
	date, err := time.Parse(time.DateOnly, value)
	return err == nil && date.Year() > 0 && date.Format(time.DateOnly) == value
}

func apiResult(value any, err error) (any, error) {
	if err == nil || errors.Is(err, errMissing) || errors.Is(err, errDuplicate) {
		return value, err
	}
	log.Printf("data operation: %v", err)
	return nil, errors.New("The docket is temporarily unavailable.")
}

func newSchema(db store) (graphql.Schema, error) {
	status := graphql.NewEnum(graphql.EnumConfig{Name: "HearingStatus", Values: graphql.EnumValueConfigMap{
		"SCHEDULED": {Value: "SCHEDULED"}, "HEARD": {Value: "HEARD"}, "ADJOURNED": {Value: "ADJOURNED"},
	}})
	requiredString := graphql.NewNonNull(graphql.String)
	hType := graphql.NewObject(graphql.ObjectConfig{Name: "Hearing", Fields: graphql.Fields{
		"id":        {Type: graphql.NewNonNull(graphql.Int)},
		"reference": {Type: requiredString},
		"title":     {Type: requiredString},
		"court":     {Type: requiredString},
		"hearingDate": {Type: requiredString, Resolve: func(p graphql.ResolveParams) (any, error) {
			return p.Source.(hearing).HearingDate, nil
		}},
		"status": {Type: graphql.NewNonNull(status)},
	}})
	input := graphql.NewInputObject(graphql.InputObjectConfig{Name: "NewHearing", Fields: graphql.InputObjectConfigFieldMap{
		"reference": {Type: requiredString}, "title": {Type: requiredString},
		"court": {Type: requiredString}, "hearingDate": {Type: requiredString},
	}})
	query := graphql.NewObject(graphql.ObjectConfig{Name: "Query", Fields: graphql.Fields{
		"hearings": {
			Type: graphql.NewNonNull(graphql.NewList(graphql.NewNonNull(hType))),
			Args: graphql.FieldConfigArgument{"date": {Type: requiredString}},
			Resolve: func(p graphql.ResolveParams) (any, error) {
				date := p.Args["date"].(string)
				if !validDate(date) {
					return nil, errors.New("Enter a valid hearing date in YYYY-MM-DD format.")
				}
				return apiResult(db.list(p.Context, date))
			},
		},
	}})
	mutation := graphql.NewObject(graphql.ObjectConfig{Name: "Mutation", Fields: graphql.Fields{
		"scheduleHearing": {
			Type: graphql.NewNonNull(hType),
			Args: graphql.FieldConfigArgument{"input": {Type: graphql.NewNonNull(input)}},
			Resolve: func(p graphql.ResolveParams) (any, error) {
				args := p.Args["input"].(map[string]any)
				h := hearing{
					Reference:   strings.ToUpper(strings.TrimSpace(args["reference"].(string))),
					Title:       strings.TrimSpace(args["title"].(string)),
					Court:       strings.TrimSpace(args["court"].(string)),
					HearingDate: args["hearingDate"].(string),
				}
				if h.Reference == "" || utf8.RuneCountInString(h.Reference) > 40 ||
					h.Title == "" || utf8.RuneCountInString(h.Title) > 160 ||
					h.Court == "" || utf8.RuneCountInString(h.Court) > 100 || !validDate(h.HearingDate) ||
					strings.ContainsRune(h.Reference+h.Title+h.Court, 0) {
					return nil, errors.New("Enter a case reference, title, courtroom and valid hearing date within the field limits.")
				}
				return apiResult(db.create(p.Context, h))
			},
		},
		"setHearingStatus": {
			Type: graphql.NewNonNull(hType),
			Args: graphql.FieldConfigArgument{"id": {Type: graphql.NewNonNull(graphql.Int)}, "status": {Type: graphql.NewNonNull(status)}},
			Resolve: func(p graphql.ResolveParams) (any, error) {
				return apiResult(db.update(p.Context, p.Args["id"].(int), p.Args["status"].(string)))
			},
		},
	}})
	return graphql.NewSchema(graphql.SchemaConfig{Query: query, Mutation: mutation})
}

func graphqlHandler(schema graphql.Schema) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Query, OperationName string
			Variables            map[string]any
		}
		r.Body = http.MaxBytesReader(w, r.Body, 65536)
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "Invalid GraphQL request", http.StatusBadRequest)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		response := graphql.Do(graphql.Params{Schema: schema, RequestString: body.Query,
			OperationName: body.OperationName, VariableValues: body.Variables, Context: ctx})
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(w).Encode(response); err != nil {
			log.Printf("write response: %v", err)
		}
	}
}

func main() {
	var storage store
	if os.Getenv("COURTFLOW_DEMO") == "1" {
		ist := time.FixedZone("IST", 5*60*60+30*60)
		today := time.Now().In(ist)
		storage = &demoStore{hearings: []hearing{
			{1, "CV-2026-014", "Mehta v. Rao", "Courtroom 01", today.Format(time.DateOnly), "SCHEDULED"},
			{2, "CV-2026-028", "Iyer v. Desai", "Courtroom 02", today.Format(time.DateOnly), "HEARD"},
			{3, "CV-2026-031", "Shah v. Verma", "Courtroom 01", today.Format(time.DateOnly), "ADJOURNED"},
			{4, "CV-2026-042", "Khan v. Sen", "Courtroom 03", today.AddDate(0, 0, 1).Format(time.DateOnly), "SCHEDULED"},
		}}
		log.Print("Using in-memory demo data")
	} else {
		dsn := os.Getenv("DATABASE_URL")
		if dsn == "" {
			log.Fatal("Set DATABASE_URL or start with COURTFLOW_DEMO=1")
		}
		db, err := sql.Open("pgx", dsn)
		if err != nil {
			log.Fatal(err)
		}
		defer db.Close()
		db.SetMaxOpenConns(10)
		db.SetMaxIdleConns(5)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		err = db.PingContext(ctx)
		cancel()
		if err != nil {
			log.Fatalf("connect to PostgreSQL: %v", err)
		}
		storage = postgres{db}
	}
	schema, err := newSchema(storage)
	if err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /graphql", graphqlHandler(schema))
	server := &http.Server{Addr: "127.0.0.1:18080", Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second}
	log.Printf("Courtflow API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
