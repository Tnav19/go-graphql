package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDocketWorkflow(t *testing.T) {
	schema, err := newSchema(&demoStore{})
	if err != nil {
		t.Fatal(err)
	}
	handler := graphqlHandler(schema)
	request := func(query string, variables map[string]any) string {
		t.Helper()
		body, err := json.Marshal(map[string]any{"query": query, "variables": variables})
		if err != nil {
			t.Fatal(err)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/graphql", bytes.NewReader(body)))
		if response.Code != http.StatusOK {
			t.Fatalf("status %d: %s", response.Code, response.Body)
		}
		return response.Body.String()
	}
	check := func(response, want string) {
		t.Helper()
		if !strings.Contains(response, want) {
			t.Fatalf("got %s, want %s", response, want)
		}
	}

	schedule := "mutation($input: NewHearing!) { scheduleHearing(input: $input) { id reference hearingDate status } }"
	variables := map[string]any{"input": map[string]string{
		"reference": " cv-1 ", "title": "A v. B", "court": "Courtroom 01", "hearingDate": "2026-12-07",
	}}
	response := request(schedule, variables)
	check(response, `"reference":"CV-1"`)
	check(response, `"hearingDate":"2026-12-07"`)
	check(response, `"status":"SCHEDULED"`)
	check(request(schedule, variables), "already exists")
	check(request("mutation { setHearingStatus(id: 1, status: HEARD) { status } }", nil), `"status":"HEARD"`)

	docket := "query($date: String!) { hearings(date: $date) { id status } }"
	check(request(docket, map[string]any{"date": "2026-12-07"}), `"status":"HEARD"`)
	check(request(docket, map[string]any{"date": "2026-12-08"}), `"hearings":[]`)
	check(request(docket, map[string]any{"date": "2026-02-30"}), "Enter a valid hearing date")
}
