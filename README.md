# Courtflow

Courtflow is a portfolio project inspired by courtroom case-flow management. Court staff can view a daily cause list in Indian Standard Time, schedule a hearing, and mark it scheduled, heard, or adjourned. The docket shows status totals and supports filtering by date and outcome. All included records are fictional.

## Run the demo on Windows

Use Go 1.24+, Node.js 20.9+ and npm. Install the frontend dependencies once, then start both servers from the repository root.

```powershell
npm.cmd ci --prefix web
npm.cmd run dev
```

Open [Courtflow](http://127.0.0.1:3000). Today's cause list contains three sample hearings. Schedule a hearing, change its status, and filter by the new status to check the workflow. Demo changes reset when the Go process restarts.

## Run with PostgreSQL

Start Docker Desktop, then run these commands from the repository root.

```powershell
docker compose up -d --wait
Remove-Item Env:COURTFLOW_DEMO -ErrorAction SilentlyContinue
$env:DATABASE_URL = 'postgres://courtflow:courtflow@127.0.0.1:5432/courtflow?sslmode=disable&timezone=Asia%2FKolkata'
npm.cmd run dev
```

The Compose volume persists changes. [The initial SQL schema](db/init.sql) runs when PostgreSQL initializes an empty data volume. Each demo record uses one unique case reference and stores one hearing date and outcome.

## Architecture

- Next.js, React, TypeScript and Tailwind render the docket and proxy API requests through `/api/graphql`.
- Go exposes `hearings(date: String!)`, `scheduleHearing(input: NewHearing!)` and `setHearingStatus(id: Int!, status: HearingStatus!)` at `POST /graphql` on port 18080.
- PostgreSQL enforces unique case references and allowed statuses. An index on hearing date and ID supports the ordered daily cause list.
- The project is for local evaluation. Authentication, authorization, an audit trail, and support for multiple hearings per case are outside the current scope.

## Checks

```powershell
go -C api test ./...
npm.cmd run check --prefix web
npm.cmd run build --prefix web
```
