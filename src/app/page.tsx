"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { signIn, signOut, useSession } from "next-auth/react";

type CalendarEvent = {
  id: string;
  title: string;
  repository: string;
  date: string;
  status: "Planned" | "In review" | "Merged";
};

const STORAGE_KEY = "pr-calendar-events-v1";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeMonthDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

function isCalendarEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CalendarEvent>;
  return typeof item.id === "string"
    && typeof item.title === "string"
    && typeof item.repository === "string"
    && typeof item.date === "string"
    && ["Planned", "In review", "Merged"].includes(item.status || "");
}

export default function Home() {
  const { data: session, status: authStatus } = useSession();
  const userKey = session?.user?.id ? encodeURIComponent(session.user.id) : null;
  const storageKey = userKey ? `${STORAGE_KEY}:${userKey}` : null;
  const [month, setMonth] = useState(() => new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [title, setTitle] = useState("");
  const [repository, setRepository] = useState("");
  const [status, setStatus] = useState<CalendarEvent["status"]>("Planned");
  const [ready, setReady] = useState(false);

  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus === "loading") return;
    // Never carry one account's in-memory events into another account's session.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset data when the authenticated identity changes.
    setEvents([]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Wait until the selected account storage is loaded.
    setReady(false);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Invalidate the previous account storage key.
    setLoadedKey(null);
    if (!storageKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Unauthenticated visitors have no account storage to hydrate.
      setReady(true);
      return;
    }

    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydrate this account’s browser-local events.
          setEvents(parsed.filter(isCalendarEvent));
        }
      }
    } catch {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Browser storage may be disabled.
      }
    } finally {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Mark this account’s storage as hydrated.
      setLoadedKey(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Finish account-specific browser storage hydration.
      setReady(true);
    }
  }, [authStatus, storageKey]);

  useEffect(() => {
    if (!ready || !storageKey || loadedKey !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(events));
    } catch {
      // Storage may be disabled or full; keep the current session usable.
    }
  }, [events, ready, storageKey, loadedKey]);

  const days = useMemo(() => makeMonthDays(month), [month]);
  const eventsByDate = useMemo(() => events.reduce<Record<string, CalendarEvent[]>>((grouped, event) => {
    grouped[event.date] = [...(grouped[event.date] ?? []), event];
    return grouped;
  }, {}), [events]);
  const selectedEvents = eventsByDate[selectedDate] ?? [];
  const monthLabel = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  function changeMonth(offset: number) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function addEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setEvents((current) => [...current, {
      id: typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      title: cleanTitle,
      repository: repository.trim(),
      date: selectedDate,
      status,
    }]);
    setTitle("");
    setRepository("");
    setStatus("Planned");
  }

  function removeEvent(id: string) {
    setEvents((current) => current.filter((event) => event.id !== id));
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="PR Calendar home">
          <span className="brand-mark">PR</span>
          <span>PR Calendar</span>
        </Link>
        <div className="workspace-label">WORKSPACE</div>
        <a className="side-link active" href="#calendar"><span>▦</span> Calendar</a>
        <a className="side-link" href="#agenda"><span>☷</span> Agenda</a>
        <div className="sidebar-bottom">
          <div className="avatar">{session?.user?.name?.slice(0, 1) || "P"}</div>
          <div><strong>{session?.user?.name || "Personal workspace"}</strong><small>{session?.user?.email || "Sign in to personalize your calendar"}</small></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div><p className="eyebrow">WORKSPACE / CALENDAR</p><h1>Engineering calendar</h1></div>
          <div className="topbar-actions">{session?.user ? <><span className="signed-in-label"><span className="status-dot" /> {session.user.email}</span><button className="auth-button secondary" type="button" onClick={() => signOut()}>Sign out</button></> : <button className="auth-button" type="button" onClick={() => signIn("google")}>Continue with Google</button>}</div>
        </header>

        <section className="content-grid" id="calendar">
          <div className="calendar-panel">
            <div className="calendar-heading">
              <div><h2>{monthLabel}</h2><p>Plan reviews, releases, and engineering milestones.</p></div>
              <div className="month-actions">
                <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>‹</button>
                <button type="button" onClick={() => { const now = new Date(); setMonth(now); setSelectedDate(dateKey(now)); }}>Today</button>
                <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>›</button>
              </div>
            </div>
            <div className="calendar-grid">
              {WEEKDAYS.map((day) => <div className="weekday" key={day}>{day}</div>)}
              {days.map((day) => {
                const key = dateKey(day);
                const inMonth = day.getMonth() === month.getMonth();
                const isToday = key === dateKey(new Date());
                const isSelected = key === selectedDate;
                const count = eventsByDate[key]?.length ?? 0;
                return (
                  <button type="button" key={key} onClick={() => setSelectedDate(key)}
                    className={`day-cell ${inMonth ? "" : "muted"} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}>
                    <span>{day.getDate()}</span>
                    {count > 0 && <i className="event-indicator" aria-label={`${count} events`} />}
                    {count > 0 && <small>{count} item{count > 1 ? "s" : ""}</small>}
                  </button>
                );
              })}
            </div>
            <div className="legend"><span><i className="legend-dot planned" /> Planned</span><span><i className="legend-dot review" /> In review</span><span><i className="legend-dot merged" /> Merged</span></div>
          </div>

          <aside className="agenda-panel" id="agenda">
            <div className="agenda-title">
              <div>
                <p className="eyebrow">SELECTED DAY</p>
                <h2>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h2>
              </div>
              <span className="count-pill">{selectedEvents.length}</span>
            </div>
            {!session?.user && <div className="sign-in-note">Sign in with Google to create a private calendar for your account. Your events stay in this browser for now.</div>}
            {!session?.user && <div className="sign-in-note">Sign in with Google to create a calendar tied to your account. Events are kept separately for each account on this browser.</div>}
            <form className="event-form" onSubmit={addEvent}>
              <label htmlFor="event-title">Add an item</label>
              <input id="event-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Review authentication PR" maxLength={100} required />
              <input value={repository} onChange={(event) => setRepository(event.target.value)} placeholder="Repository (optional)" maxLength={80} aria-label="Repository" />
              <select value={status} onChange={(event) => setStatus(event.target.value as CalendarEvent["status"])} aria-label="Status">
                <option>Planned</option><option>In review</option><option>Merged</option>
              </select>
              <button className="primary-button" type="submit" disabled={!session?.user}>＋ Add to calendar</button>
            </form>
            <div className="event-list">
              <h3>Schedule</h3>
              {!ready ? <p className="empty-state">Loading your calendar…</p> : selectedEvents.length === 0 ? <p className="empty-state">Nothing scheduled. Add a review or milestone above.</p> :
                selectedEvents.map((item) => (
                  <article className="event-card" key={item.id}>
                    <div className={`event-status ${item.status.toLowerCase().replace(" ", "-")}`} />
                    <div className="event-copy"><strong>{item.title}</strong><small>{item.repository || "Personal task"} · {item.status}</small></div>
                    <button type="button" className="remove-button" onClick={() => removeEvent(item.id)} aria-label={`Remove ${item.title}`}>×</button>
                  </article>
                ))}
            </div>
          </aside>
        </section>
        <footer className="footer-note">PR Calendar · Google sign-in enabled. Calendar events are stored per signed-in account in this browser; cloud sync and GitHub PR sync are not connected yet.</footer>
      </section>
    </main>
  );
}
