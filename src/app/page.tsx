"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { signIn, signOut, useSession } from "next-auth/react";

type BookingStatus = "Planned" | "In review" | "Confirmed" | "Completed";
type CalendarEvent = {
  id: string;
  title: string;
  repository: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  status: BookingStatus;
};

const STORAGE_KEY = "pr-calendar-events-v1";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS = Array.from({ length: 25 }, (_, index) => index * 30).filter((minutes) => minutes <= 20 * 60);
const TIME_ZONES = [
  { value: "America/New_York", label: "US Eastern" },
  { value: "America/Chicago", label: "US Central" },
  { value: "America/Denver", label: "US Mountain" },
  { value: "America/Phoenix", label: "Arizona" },
  { value: "America/Los_Angeles", label: "US Pacific" },
  { value: "America/Anchorage", label: "Alaska" },
  { value: "Pacific/Honolulu", label: "Hawaii" },
];
const DURATIONS = [30, 60, 90, 120, 180];

function dateKey(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function makeMonthDays(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1, 12));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index);
    return day;
  });
}

function shiftMonth(monthKey: string, offset: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1, 12));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function formatZoneTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone, hour: "numeric", minute: "2-digit", hour12: true,
  }).format(date);
}

function formatTime(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, hour, minute)).toLocaleTimeString("en-US", {
    timeZone: "UTC", hour: "numeric", minute: "2-digit",
  });
}

function getEndTime(startTime: string, duration: number) {
  const [hour, minute] = startTime.split(":").map(Number);
  const end = new Date(Date.UTC(2000, 0, 1, hour, minute + duration));
  return end.toLocaleTimeString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}

function getInitials(name?: string | null) {
  return name?.trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
}

function isCalendarEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CalendarEvent>;
  return typeof item.id === "string"
    && typeof item.title === "string"
    && typeof item.repository === "string"
    && typeof item.date === "string"
    && [ "Planned", "In review", "Confirmed", "Completed" ].includes(item.status || "");
}

function formatTime(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getEndTime(startTime: string, duration: number) {
  const [hour, minute] = startTime.split(":").map(Number);
  const end = new Date(2000, 0, 1, hour, minute + duration);
  return end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getInitials(name?: string | null) {
  return name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
}

export default function Home() {
  const { data: session, status: authStatus } = useSession();
  const userKey = session?.user?.id ? encodeURIComponent(session.user.id) : null;
  const storageKey = userKey ? `${STORAGE_KEY}:${userKey}` : null;
  const [month, setMonth] = useState(() => `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-01`);
  const [systemTimeZone, setSystemTimeZone] = useState("Asia/Kolkata");
  const [workTimeZone, setWorkTimeZone] = useState("America/New_York");
  const [clockNow, setClockNow] = useState(() => new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date(), "America/New_York"));
  const [title, setTitle] = useState("");
  const [repository, setRepository] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [duration, setDuration] = useState(60);
  const [status, setStatus] = useState<BookingStatus>("Planned");
  const [ready, setReady] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setSystemTimeZone(detected);
      const savedZone = window.localStorage.getItem("pr-calendar-work-timezone");
      if (savedZone && TIME_ZONES.some((zone) => zone.value === savedZone)) {
        setWorkTimeZone(savedZone);
        setSelectedDate(dateKey(new Date(), savedZone));
        const today = dateKey(new Date(), savedZone);
        setMonth(`${today.slice(0, 7)}-01`);
      }
    } catch { /* Browser timezone detection may be unavailable. */ }
    const timer = window.setInterval(() => setClockNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (authStatus === "loading") return;
    // Reset in-memory data when the authenticated identity changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEvents([]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(false);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadedKey(null);
    if (!storageKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReady(true);
      return;
    }
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Keep previously created all-day items visible after the hourly agenda upgrade.
          const migrated = parsed.filter((item) => item && typeof item === "object").map((item) => {
            const legacy = item as Partial<CalendarEvent>;
            return {
              ...legacy,
              startTime: typeof legacy.startTime === "string" ? legacy.startTime : "09:00",
              durationMinutes: typeof legacy.durationMinutes === "number" ? legacy.durationMinutes : 60,
              status: String(legacy.status) === "Merged" ? "Completed" : legacy.status,
            };
          }).filter(isCalendarEvent);
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setEvents(migrated);
        }
      }
    } catch {
      try { window.localStorage.removeItem(storageKey); } catch { /* Storage may be disabled. */ }
    } finally {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoadedKey(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReady(true);
    }
  }, [authStatus, storageKey]);

  useEffect(() => {
    if (!ready || !storageKey || loadedKey !== storageKey) return;
    try { window.localStorage.setItem(storageKey, JSON.stringify(events)); }
    catch { /* Keep the current session usable when browser storage is unavailable. */ }
  }, [events, ready, storageKey, loadedKey]);

  const days = useMemo(() => makeMonthDays(month), [month]);
  const eventsByDate = useMemo(() => events.reduce<Record<string, CalendarEvent[]>>((grouped, event) => {
    grouped[event.date] = [...(grouped[event.date] ?? []), event];
    return grouped;
  }, {}), [events]);
  const selectedEvents = [...(eventsByDate[selectedDate] ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const monthEvents = events.filter((event) => event.date.startsWith(month.slice(0, 7)));
  const monthLabel = dateFromKey(month).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
  const today = dateKey(clockNow, workTimeZone);
  const systemClockLabel = formatZoneTime(clockNow, systemTimeZone);
  const workClockLabel = formatZoneTime(clockNow, workTimeZone);
  const systemZoneShort = new Intl.DateTimeFormat("en-US", { timeZone: systemTimeZone, timeZoneName: "short" }).formatToParts(clockNow).find((part) => part.type === "timeZoneName")?.value ?? systemTimeZone;
  const workZoneShort = new Intl.DateTimeFormat("en-US", { timeZone: workTimeZone, timeZoneName: "short" }).formatToParts(clockNow).find((part) => part.type === "timeZoneName")?.value ?? workTimeZone;
  const totalMinutes = selectedEvents.reduce((sum, event) => sum + event.durationMinutes, 0);
  const overlap = selectedEvents.some((event, index) => {
    const start = event.startTime.split(":").reduce((h, m) => h * 60 + Number(m), 0);
    const end = start + event.durationMinutes;
    return selectedEvents.slice(index + 1).some((other) => {
      const otherStart = other.startTime.split(":").reduce((h, m) => h * 60 + Number(m), 0);
      return start < otherStart + other.durationMinutes && otherStart < end;
    });
  });

  function changeMonth(offset: number) {
    setMonth((current) => shiftMonth(current, offset));
  }

  function changeWorkTimeZone(nextZone: string) {
    setWorkTimeZone(nextZone);
    try { window.localStorage.setItem("pr-calendar-work-timezone", nextZone); } catch { /* Preference is optional. */ }
    const nextToday = dateKey(new Date(), nextZone);
    setSelectedDate(nextToday);
    setMonth(`${nextToday.slice(0, 7)}-01`);
    setFormError("");
  }

  function addEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    if (!session?.user) {
      setFormError("Sign in with Google to save bookings to your personal calendar.");
      return;
    }
    const [hour, minute] = startTime.split(":").map(Number);
    const newStart = hour * 60 + minute;
    const collision = selectedEvents.some((item) => {
      const [existingHour, existingMinute] = item.startTime.split(":").map(Number);
      const existingStart = existingHour * 60 + existingMinute;
      return newStart < existingStart + item.durationMinutes && existingStart < newStart + duration;
    });
    if (collision) {
      setFormError("This time overlaps another booking. Choose a different start time.");
      return;
    }
    setEvents((current) => [...current, {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      title: cleanTitle,
      repository: repository.trim(),
      date: selectedDate,
      startTime,
      durationMinutes: duration,
      status,
    }]);
    setTitle("");
    setRepository("");
    setDuration(60);
    setStatus("Planned");
    setFormError("");
  }

  function removeEvent(id: string) {
    setEvents((current) => current.filter((event) => event.id !== id));
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="PR Calendar home">
          <span className="brand-mark"><span>PR</span><i /></span>
          <span>PR Calendar</span>
        </Link>
        <div className="workspace-label">WORKSPACE</div>
        <a className="side-link active" href="#calendar"><span className="side-icon">▦</span> Calendar</a>
        <a className="side-link" href="#agenda"><span className="side-icon">◷</span> Hourly agenda</a>
        <div className="sidebar-tip"><span className="tip-icon">✦</span><strong>Make time for great work.</strong><p>Keep reviews, pairing sessions and releases in one calm view.</p></div>
        <div className="sidebar-bottom">
          <div className="avatar">{getInitials(session?.user?.name)}</div>
          <div className="profile-copy"><strong>{session?.user?.name || "Your workspace"}</strong><small>{session?.user?.email || "Sign in to personalize"}</small></div>
          <span className="profile-menu">•••</span>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="page-heading"><p className="eyebrow">YOUR WORKSPACE <span>/</span> PLANNING</p><h1>Calendar <span className="live-indicator">LIVE</span></h1><p className="page-subtitle">A little more structure. A lot more focus.</p>
            <div className="clock-strip"><span><i className="clock-dot local" /> Your device · <strong>{systemClockLabel}</strong> <small>{systemZoneShort}</small></span><span><i className="clock-dot work" /> Work time · <strong>{workClockLabel}</strong> <small>{workZoneShort}</small></span></div></div>
          <div className="topbar-actions">
            {session?.user ? <><span className="signed-in-label"><span className="status-dot" /> Signed in as {session.user.name || session.user.email}</span><button className="auth-button secondary" type="button" onClick={() => signOut()}>Sign out</button></> : <button className="auth-button" type="button" onClick={() => signIn("google")}><span className="google-g">G</span> Continue with Google</button>}
          </div>
        </header>

        <section className="dashboard-content">
          <div className="welcome-row">
            <div><p className="eyebrow">YOUR SCHEDULE</p><h2>Make every hour count.</h2><p>Calendar dates and booking slots follow your selected US work timezone.</p></div>
            <button className="today-button" type="button" onClick={() => { const now = new Date(); const todayKey = dateKey(now, workTimeZone); setMonth(`${todayKey.slice(0, 7)}-01`); setSelectedDate(todayKey); }}>↗ Jump to today</button>
          </div>

          <div className="stats-row">
            <article className="stat-card"><span className="stat-icon indigo">▦</span><div><small>Bookings this month</small><strong>{monthEvents.length}</strong></div><span className="stat-foot">scheduled items</span></article>
            <article className="stat-card"><span className="stat-icon teal">◷</span><div><small>Time reserved today</small><strong>{Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m</strong></div><span className="stat-foot">across {selectedEvents.length} sessions</span></article>
            <article className="stat-card"><span className="stat-icon amber">✳</span><div><small>Schedule health</small><strong>{overlap ? "Review" : "Clear"}</strong></div><span className="stat-foot">{overlap ? "Overlapping bookings" : "No time conflicts"}</span></article>
          </div>

          <section className="content-grid" id="calendar">
            <div className="calendar-panel">
              <div className="calendar-heading">
                <div><p className="eyebrow">MONTH VIEW · {workZoneShort}</p><h2>{monthLabel}</h2><p>Choose a day to see its hourly plan.</p></div>
                <div className="month-actions"><button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>‹</button><button type="button" onClick={() => { const now = new Date(); const todayKey = dateKey(now, workTimeZone); setMonth(`${todayKey.slice(0, 7)}-01`); setSelectedDate(todayKey); }}>Today</button><button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>›</button></div>
              </div>
              <div className="calendar-grid">
                {WEEKDAYS.map((day) => <div className="weekday" key={day}>{day}</div>)}
                {days.map((day) => {
                  const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
                  const inMonth = key.slice(0, 7) === month.slice(0, 7);
                  const isToday = key === today;
                  const isSelected = key === selectedDate;
                  const count = eventsByDate[key]?.length ?? 0;
                  return <button type="button" key={key} onClick={() => setSelectedDate(key)} className={`day-cell ${inMonth ? "" : "muted"} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}>
                    <span className="day-number">{day.getUTCDate()}</span>
                    {count > 0 && <span className="day-events">{Array.from({ length: Math.min(count, 3) }, (_, index) => <i key={index} />)}<small>{count} {count === 1 ? "booking" : "bookings"}</small></span>}
                  </button>;
                })}
              </div>
              <div className="calendar-legend"><span><i className="legend-dot planned" /> Planned</span><span><i className="legend-dot review" /> In review</span><span><i className="legend-dot confirmed" /> Confirmed</span><span><i className="legend-dot completed" /> Completed</span></div>
            </div>

            <aside className="agenda-panel" id="agenda">
              <div className="agenda-title"><div><p className="eyebrow">DAY PLAN · {workZoneShort}</p><h2>{dateFromKey(selectedDate).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}</h2><p>{selectedEvents.length} {selectedEvents.length === 1 ? "booking" : "bookings"} · {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m reserved</p></div><span className="count-pill">{selectedEvents.length}</span></div>
              {!session?.user && <div className="sign-in-note"><strong>Your calendar, your space.</strong><span>Sign in with Google to create and manage your personal hourly schedule.</span><button type="button" onClick={() => signIn("google")}>Sign in with Google →</button></div>}
              <form className="event-form" onSubmit={addEvent}>
                <div className="timezone-setting"><label htmlFor="work-timezone">Work timezone</label><select id="work-timezone" value={workTimeZone} onChange={(event) => changeWorkTimeZone(event.target.value)}>{TIME_ZONES.map((zone) => <option key={zone.value} value={zone.value}>{zone.label} · {zone.value}</option>)}</select><small>Bookings use this timezone, including US daylight-saving changes.</small></div>
                <div className="form-heading"><div><span className="form-plus">＋</span><div><strong>New booking</strong><small>Reserve a focused time slot</small></div></div><span className="required-label">* Required</span></div>
                <label htmlFor="event-title">What are you planning?</label>
                <input id="event-title" value={title} onChange={(event) => { setTitle(event.target.value); setFormError(""); }} placeholder="e.g. PR review with the team" maxLength={100} required />
                <label htmlFor="repository">Project or repository <span>(optional)</span></label>
                <input id="repository" value={repository} onChange={(event) => setRepository(event.target.value)} placeholder="e.g. frontend / payments-api" maxLength={80} />
                <div className="time-fields">
                  <div><label htmlFor="start-time">Start time</label><select id="start-time" value={startTime} onChange={(event) => { setStartTime(event.target.value); setFormError(""); }}>{HOURS.map((minutes) => { const hour = Math.floor(minutes / 60); const minute = minutes % 60; const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`; return <option key={value} value={value}>{formatTime(value)}</option>; })}</select></div>
                  <div><label htmlFor="duration">Duration</label><select id="duration" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{DURATIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} min` : `${minutes / 60} hr${minutes > 60 ? "s" : ""}`}</option>)}</select></div>
                </div>
                <label htmlFor="booking-status">Status</label>
                <select id="booking-status" value={status} onChange={(event) => setStatus(event.target.value as BookingStatus)}><option>Planned</option><option>In review</option><option>Confirmed</option><option>Completed</option></select>
                {formError && <p className="form-error" role="alert">{formError}</p>}
                <button className="primary-button" type="submit" disabled={!session?.user || !title.trim()}>＋ Add booking</button>
              </form>
              <div className="schedule-list">
                <div className="schedule-list-heading"><h3>Hourly agenda</h3><span>8:00 AM – 8:00 PM · {workZoneShort}</span></div>
                {!ready ? <p className="empty-state">Loading your calendar…</p> : selectedEvents.length === 0 ? <div className="empty-agenda"><span>◷</span><strong>Your day is wide open.</strong><p>Add a booking to give your next session a place.</p></div> :
                  <div className="timeline">
                    {selectedEvents.map((item) => <article className={`timeline-item ${item.status.toLowerCase().replace(" ", "-")}`} key={item.id}>
                      <div className="timeline-time"><strong>{formatTime(item.startTime)}</strong><small>{getEndTime(item.startTime, item.durationMinutes)}</small></div>
                      <div className="timeline-card"><div className="timeline-card-top"><span className={`booking-status ${item.status.toLowerCase().replace(" ", "-")}`}>{item.status}</span><button type="button" className="remove-button" onClick={() => removeEvent(item.id)} aria-label={`Remove ${item.title}`}>×</button></div><strong>{item.title}</strong><p>{item.repository || "Personal session"} <span>·</span> {item.durationMinutes < 60 ? `${item.durationMinutes} min` : `${item.durationMinutes / 60} hr${item.durationMinutes > 60 ? "s" : ""}`}</p></div>
                    </article>)}
                  </div>}
              </div>
            </aside>
          </section>
          <footer className="footer-note">PR Calendar <span>·</span> Google sign-in enabled <span>·</span> Times follow {workTimeZone}; device clock detected as {systemTimeZone}. Bookings are stored per account in this browser. Cloud sync and GitHub PR sync are not connected yet.</footer>
        </section>
      </section>
    </main>
  );
}
