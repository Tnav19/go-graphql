CREATE TABLE cases (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference text NOT NULL UNIQUE,
    title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    court text NOT NULL CHECK (length(court) BETWEEN 1 AND 100),
    hearing_date date NOT NULL,
    status text NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'HEARD', 'ADJOURNED'))
);

CREATE INDEX cases_hearing_date_id ON cases (hearing_date, id);

INSERT INTO cases (reference, title, court, hearing_date, status) VALUES
('CV-2026-014', 'Mehta v. Rao', 'Courtroom 01', CURRENT_DATE, 'SCHEDULED'),
('CV-2026-028', 'Iyer v. Desai', 'Courtroom 02', CURRENT_DATE, 'HEARD'),
('CV-2026-031', 'Shah v. Verma', 'Courtroom 01', CURRENT_DATE, 'ADJOURNED'),
('CV-2026-042', 'Khan v. Sen', 'Courtroom 03', CURRENT_DATE + 1, 'SCHEDULED');
