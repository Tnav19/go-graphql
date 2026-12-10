"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { getHearings, scheduleHearing, setStatus } from "./docket-api";
import type { Hearing, Status } from "./docket-api";

const statuses: Record<Status, { label: string; style: string }> = {
  SCHEDULED: { label: "Scheduled", style: "bg-indigo-50 text-indigo-800" },
  HEARD: { label: "Heard", style: "bg-emerald-50 text-emerald-800" },
  ADJOURNED: { label: "Adjourned", style: "bg-amber-50 text-amber-900" },
};
const statusKeys = Object.keys(statuses) as Status[];
const field = "rounded-lg border border-line bg-white px-3 py-2 text-sm";
const primary = "rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-900 disabled:opacity-60";

function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export default function DocketPage() {
  const [date, setDate] = useState("");
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [hearings, setHearings] = useState<Hearing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => setDate(today()), []);
  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    getHearings(date, controller.signal)
      .then(setHearings)
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [date, reload]);

  function refresh(nextDate = date) {
    setLoading(true);
    setError("");
    setHearings([]);
    if (nextDate === date) setReload((value) => value + 1);
    else setDate(nextDate);
  }

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const hearingDate = String(data.get("hearingDate"));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await scheduleHearing({
        reference: String(data.get("reference")), title: String(data.get("title")),
        court: String(data.get("court")), hearingDate,
      });
      setShowForm(false);
      setFilter("ALL");
      refresh(hearingDate);
      setNotice("Hearing scheduled.");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(hearing: Hearing, status: Status) {
    if (status === hearing.status) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await setStatus(hearing.id, status);
      setHearings((current) => current.map((row) => row.id === hearing.id ? result.setHearingStatus : row));
      setNotice(`${hearing.reference} marked ${statuses[status].label.toLowerCase()}.`);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const visible = hearings.filter((hearing) => filter === "ALL" || hearing.status === filter);

  return (
    <>
      <header className="border-b border-indigo-950 bg-[#252344] text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-5 sm:px-8">
          <span className="grid size-9 place-items-center rounded-lg bg-indigo-400/20 text-lg font-bold" aria-hidden>§</span>
          <span className="text-lg font-semibold tracking-tight">Courtflow</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Courtroom docket</h1>
            <p className="mt-2 text-muted">Review the daily cause list and record hearing outcomes.</p>
          </div>
          <button className={primary} aria-expanded={showForm} aria-controls="schedule-form" disabled={busy}
            onClick={() => setShowForm(!showForm)}>{showForm ? "Close form" : "+ Schedule hearing"}</button>
        </div>

        {showForm && <form id="schedule-form" onSubmit={schedule} className="mb-6 rounded-xl border border-line bg-white p-5">
          <h2 className="mb-4 text-lg font-semibold">New hearing</h2>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">Case reference<input autoFocus className={field} name="reference" required maxLength={40} /></label>
            <label className="grid gap-1 text-sm font-medium">Case title<input className={field} name="title" required maxLength={160} /></label>
            <label className="grid gap-1 text-sm font-medium">Courtroom<input className={field} name="court" required maxLength={100} /></label>
            <label className="grid gap-1 text-sm font-medium">Hearing date<input className={field} type="date" name="hearingDate" required defaultValue={date} /></label>
          </fieldset>
          <button className={primary + " mt-4"} disabled={busy || loading}>Save hearing</button>
        </form>}

        <div className="mb-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
          {statusKeys.map((status) => <div key={status} className="rounded-xl border border-line bg-white p-4 sm:p-5">
            <div className="text-sm font-medium text-muted">{statuses[status].label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{loading || (!hearings.length && error) ? "—" : hearings.filter((item) => item.status === status).length}</div>
          </div>)}
        </div>

        <section className="rounded-xl border border-line bg-white" aria-labelledby="cause-list">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line p-5">
            <h2 id="cause-list" className="text-xl font-semibold">Daily cause list</h2>
            <div className="flex flex-wrap gap-3">
              <label className="grid gap-1 text-sm font-medium">Date (IST)
                <input className={field} type="date" value={date} disabled={busy}
                  onChange={(event) => { if (event.target.value) { setNotice(""); refresh(event.target.value); } }} />
              </label>
              <label className="grid gap-1 text-sm font-medium">Status
                <select className={field} value={filter} onChange={(event) => setFilter(event.target.value as Status | "ALL")}>
                  <option value="ALL">All statuses</option>
                  {statusKeys.map((status) => <option key={status} value={status}>{statuses[status].label}</option>)}
                </select>
              </label>
            </div>
          </div>
          {error && <div role="alert" className="border-b border-line bg-red-50 p-4 text-sm text-red-900">
            {error} <button disabled={busy} className="ml-2 font-semibold underline" onClick={() => refresh()}>Reload docket</button>
          </div>}
          <p role="status" className={notice ? "border-b border-line bg-emerald-50 px-5 py-3 text-sm text-emerald-800" : "sr-only"}>{notice}</p>
          {loading ? <p role="status" className="p-6 text-muted">Loading hearings…</p> :
            visible.length === 0 ? <p className="p-6 text-muted">{error ? "No hearings to display." : "No hearings match the selected date and status."}</p> :
              <div role="region" aria-label="Hearings table" tabIndex={0} className="overflow-x-auto rounded-b-xl">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-muted">
                    <tr>{["Case reference", "Case title", "Courtroom", "Hearing status"].map((label) =>
                      <th scope="col" key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((item) => <tr key={item.id}>
                      <th scope="row" className="whitespace-nowrap px-5 py-4 font-semibold">{item.reference}</th>
                      <td className="px-5 py-4">{item.title}</td>
                      <td className="whitespace-nowrap px-5 py-4 text-muted">{item.court}</td>
                      <td className="px-5 py-4">
                        <select aria-label={`Hearing status for ${item.reference}`} value={item.status} disabled={busy}
                          className={`rounded-md px-2 py-1.5 font-medium ${statuses[item.status].style}`}
                          onChange={(event) => void changeStatus(item, event.target.value as Status)}>
                          {statusKeys.map((status) => <option key={status} value={status}>{statuses[status].label}</option>)}
                        </select>
                      </td>
                    </tr>)}
                  </tbody>
                </table>
              </div>}
        </section>
      </main>
    </>
  );
}
