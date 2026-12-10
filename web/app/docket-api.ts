export type Status = "SCHEDULED" | "HEARD" | "ADJOURNED";
export type NewHearing = { reference: string; title: string; court: string; hearingDate: string };
export type Hearing = NewHearing & { id: number; status: Status };

const fields = "id reference title court hearingDate status";

async function request<T>(query: string, variables: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal,
  });
  if (!response.ok) throw new Error("Could not reach the docket API. Try again.");
  const result = await response.json();
  if (result.errors?.length) throw new Error(result.errors[0].message);
  return result.data;
}

export async function getHearings(date: string, signal: AbortSignal) {
  const result = await request<{ hearings: Hearing[] }>(
    `query Docket($date: String!) { hearings(date: $date) { ${fields} } }`, { date }, signal,
  );
  return result.hearings;
}

export function scheduleHearing(input: NewHearing) {
  return request<{ scheduleHearing: Hearing }>(
    `mutation Schedule($input: NewHearing!) { scheduleHearing(input: $input) { ${fields} } }`, { input },
  );
}

export function setStatus(id: number, status: Status) {
  return request<{ setHearingStatus: Hearing }>(
    `mutation Update($id: Int!, $status: HearingStatus!) { setHearingStatus(id: $id, status: $status) { ${fields} } }`, { id, status },
  );
}
