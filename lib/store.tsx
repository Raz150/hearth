"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { saveMe } from "@/app/(app)/settings/actions";
import { addDays, klToday, weekStart } from "./date";
import { doneIn, isFor, type Habit, type HabitRating } from "./habits";
import { loadChores, loadDoa, loadHabits, loadLog, loadMembers, loadNote, loadParking, loadPlans, loadShifts, loadShopping, loadTodos, type Chore, type DoaProgress, type Item, type LogEntry, type Member, type Note, type Plan, type Shift, type Step, type Todo } from "./queries";
import { parseAmount, type Parking, type ParkingMethod } from "./parking";
import { guessAisle, parseItem } from "./shopping";
import { createClient } from "./supabase/client";

export { INKS, inkText } from "./inks";
export type { Habit } from "./habits";
export type { Parking, ParkingMethod } from "./parking";
export type { Chore, DoaProgress, Item, LogEntry, Member, Note, Plan, Shift, Step, Todo } from "./queries";
/** The editable parts of a shopping item. */
export type ItemMeta = Pick<Item, "name" | "qty" | "aisle">;
/** The editable details of a to-do besides its title. */
export type TodoMeta = Pick<Todo, "assignee" | "due" | "dueTime" | "priority" | "tags">;
/** The editable parts of a chore. */
export type ChoreMeta = Pick<Chore, "title" | "everyDays" | "owner" | "nextDue">;
/** The editable parts of a habit ("After I <cue>, I will <action>", <perWeek> days a week). */
export type HabitMeta = Pick<Habit, "cue" | "action" | "perWeek">;

export type Shared = { members: Member[]; todos: Todo[]; chores: Chore[]; note: Note | null; log: LogEntry[]; doa: DoaProgress[]; shifts: Shift[]; plans: Plan[]; shopping: Item[]; habits: Habit[]; parking: Parking[] };

/** The toast: an undoable action, or an error (no undo). */
type Flash = { id: number; label: string; undo?: () => void; error?: boolean };

type Store = Shared & {
    me: string;
    member: (id?: string) => Member | undefined;
    /** Which colour a member wears in the design: the first account is "h", the second "w". */
    person: (id?: string) => "h" | "w" | undefined;
    undo: Flash | null;
    revert: () => void;
    dismissUndo: () => void;
    addTodo: (title: string, meta: TodoMeta) => void;
    /** Change title and details together. */
    editTodo: (id: string, next: TodoMeta & { title: string }) => void;
    addStep: (todoId: string, title: string) => void;
    toggleStep: (todoId: string, stepId: string) => void;
    removeStep: (todoId: string, stepId: string) => void;
    toggleTodo: (id: string) => void;
    removeTodo: (id: string) => void;
    addChore: (meta: ChoreMeta) => void;
    editChore: (id: string, meta: ChoreMeta) => void;
    removeChore: (id: string) => void;
    /** Mark done, or (if done today) put it back how it was. */
    toggleChore: (id: string) => void;
    /** Thank whoever last did this chore (adds a line to the shared log). */
    thank: (choreId: string) => void;
    /** The log line `thank` writes; also how the page tells it's already been sent. */
    thanksText: (c: Chore) => string;
    setNote: (text: string) => void;
    /** Send a heart back for the other's note (a line in the shared log). */
    heartNote: () => void;
    /** I've already sent a heart for the current note. */
    noteHearted: boolean;
    /** Set my mark on a doa (null = not started). Memorising adds a line to the shared log, named by `title`. */
    markDoa: (doa: string, status: DoaProgress["status"] | null, title: string) => void;
    /** Put a shift on someone's day (replacing theirs), or clear the day with null. */
    setShift: (member: string, day: string, shift: Pick<Shift, "label" | "starts" | "ends"> | null) => void;
    savePlan: (plan: Plan) => void;
    removePlan: (id: string) => void;
    /** "2 susu" → on the list (an item bought before comes back with its aisle and last quantity). */
    addItem: (text: string) => void;
    editItem: (id: string, meta: ItemMeta) => void;
    /** Into the trolley, or back out. */
    toggleItem: (id: string) => void;
    /** Off the list; forgotten if never bought, else kept for "buy again". */
    removeItem: (id: string) => void;
    /** Everything in the trolley goes back to history. */
    finishShopping: () => void;
    /** together: a habit for both of us; otherwise it's mine. */
    addHabit: (meta: HabitMeta, together: boolean) => void;
    editHabit: (id: string, meta: HabitMeta) => void;
    /** Gone with its history (no undo: the other's ticks can't be put back as me). */
    removeHabit: (id: string) => void;
    /** Tick or untick my day. Hitting this week's target adds a line to the shared log. */
    toggleHabit: (id: string, day: string) => void;
    /** My answer (1-5) to "how automatic does this feel?", for today. */
    rateHabit: (id: string, score: number) => void;
    /** Graduate (it runs on its own now) or bring it back. */
    graduateHabit: (id: string, graduated: boolean) => void;
    /** Cheer `who` on for this habit (a line in the shared log, once a day). */
    cheer: (id: string, who: string) => void;
    cheered: (id: string, who: string) => boolean;
    /** Saves my own name/ink. Returns an error message or null. */
    /** Log my parking for today ("3.50"); false if the amount isn't valid. */
    addParking: (amount: string, method: ParkingMethod) => boolean;
    /** Delete my own entry (with undo). */
    removeParking: (id: string) => void;
    updateMe: (patch: Partial<Omit<Member, "id">>) => Promise<string | null>;
  };

const Ctx = createContext<Store | null>(null);
const LOADERS = { members: loadMembers, todos: loadTodos, chores: loadChores, note: loadNote, log: loadLog, doa: loadDoa, shifts: loadShifts, plans: loadPlans, shopping: loadShopping, habits: loadHabits, parking: loadParking } as const;
const TABLES: Record<string, keyof typeof LOADERS> = {
  members: "members", todos: "todos", todo_steps: "todos", chores: "chores", notes: "note", activity: "log", doa_progress: "doa", shifts: "shifts", events: "plans", shopping_items: "shopping", habits: "habits", habit_checks: "habits", habit_ratings: "habits", parking: "parking",
};

export function HouseholdProvider({ children, initial, me, household }: { children: ReactNode; initial: Shared; me: string; household: string }) {
  const [sb] = useState(createClient);
  const [data, setData] = useState(initial);
  const [undo, setUndo] = useState<Flash | null>(null);
  const dismissUndo = useCallback(() => setUndo(null), []); // stable, so the toast timer isn't reset on every render

  // Live sync: when either phone changes a table, reload that table. Also reload everything when the app comes
  // back to the foreground, because iOS drops the realtime connection while a PWA is in the background.
  useEffect(() => {
    const timers: Partial<Record<keyof typeof LOADERS, number>> = {};
    const reload = (key: keyof typeof LOADERS) => {
      clearTimeout(timers[key]);
      timers[key] = window.setTimeout(async () => {
        try {
          const value = await LOADERS[key](sb);
          setData((p) => ({ ...p, [key]: value }));
        } catch {
          // Keep showing what we have; the next change or foregrounding retries.
        }
      }, 150);
    };
    const channel = sb.channel("household");
    for (const [table, key] of Object.entries(TABLES)) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => reload(key));
    }
    let cancelled = false;
    // Realtime must carry the user's token, or RLS hides every change from us.
    sb.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;
      if (session) sb.realtime.setAuth(session.access_token);
      channel.subscribe();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") (Object.keys(LOADERS) as (keyof typeof LOADERS)[]).forEach(reload);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      Object.values(timers).forEach(clearTimeout);
      sb.removeChannel(channel);
    };
  }, [sb]);

  const setTodos = (fn: (t: Todo[]) => Todo[]) => setData((p) => ({ ...p, todos: fn(p.todos) }));
  const setSteps = (todoId: string, fn: (s: Step[]) => Step[]) => setTodos((p) => p.map((t) => (t.id === todoId ? { ...t, steps: fn(t.steps) } : t)));
  const row = (m: TodoMeta) => ({ assignee: m.assignee ?? null, due_date: m.due ?? null, due_time: (m.due && m.dueTime) || null, priority: m.priority, tags: m.tags });
  const setLog = (fn: (l: LogEntry[]) => LogEntry[]) => setData((p) => ({ ...p, log: fn(p.log) }));
  const setChores = (fn: (c: Chore[]) => Chore[]) => setData((p) => ({ ...p, chores: fn(p.chores) }));
  const putChore = (id: string, v: Partial<Chore>) => setChores((p) => p.map((c) => (c.id === id ? { ...c, ...v } : c)));
  const choreMeta = (m: ChoreMeta) => ({ title: m.title.trim().slice(0, 100), every_days: Math.min(365, Math.max(1, Math.round(m.everyDays) || 1)), owner: m.owner ?? null, next_due: m.nextDue });
  /** Tick state of a chore, as the app holds it and as the row stores it. */
  const tickOf = (c: Pick<Chore, "nextDue" | "lastBy" | "lastOn" | "prev">) => ({ nextDue: c.nextDue, lastBy: c.lastBy, lastOn: c.lastOn, prev: c.prev });
  const tickRow = (t: ReturnType<typeof tickOf>) => ({
    next_due: t.nextDue,
    last_by: t.lastBy ?? null,
    last_on: t.lastOn ?? null,
    prev_next_due: t.prev?.nextDue ?? null,
    prev_last_by: t.prev?.lastBy ?? null,
    prev_last_on: t.prev?.lastOn ?? null,
  });
  const planRow = (p: Plan) => ({ id: p.id, title: p.title, starts_on: p.start, ends_on: p.end, at: p.at ?? null, member: p.member ?? null, note: p.note ?? null, yearly: p.yearly, important: p.important });
  const setItems = (fn: (i: Item[]) => Item[]) => setData((p) => ({ ...p, shopping: fn(p.shopping) }));
  /** Put these items back exactly as given (by id), on screen. */
  const putItems = (items: Item[]) => setItems((p) => [...items.filter((x) => !p.some((y) => y.id === x.id)), ...p.map((x) => items.find((y) => y.id === x.id) ?? x)]);
  const itemRow = (i: Item) => ({ id: i.id, name: i.name, qty: i.qty ?? null, aisle: i.aisle, on_list: i.onList, added_by: i.addedBy ?? null, got_by: i.gotBy ?? null, got_at: i.gotAt ?? null, times: i.times });
  const setDoa = (fn: (d: DoaProgress[]) => DoaProgress[]) => setData((p) => ({ ...p, doa: fn(p.doa) }));
  const choreLine = (c: Chore) => `did ${c.title}`;
  const thanksText = (c: Chore) => `thanked ${data.members.find((m) => m.id === c.lastBy)?.name ?? "you"} for ${c.title}`;
  const setHabits = (fn: (h: Habit[]) => Habit[]) => setData((p) => ({ ...p, habits: fn(p.habits) }));
  const putHabit = (id: string, fn: (h: Habit) => Habit) => setHabits((p) => p.map((h) => (h.id === id ? fn(h) : h)));
  const habitRow = (m: HabitMeta) => ({ cue: m.cue.trim().slice(0, 80), action: m.action.trim().slice(0, 80), per_week: Math.min(7, Math.max(1, Math.round(m.perWeek) || 7)) });
  const goalText = (h: Habit) => `hit their goal this week: ${h.action}`;
  const cheerText = (h: Habit, who: string) => `cheered ${data.members.find((m) => m.id === who)?.name ?? "you"} on: ${h.action}`;
  const cheered = (id: string, who: string) => {
    const h = data.habits.find((x) => x.id === id);
    return !!h && data.log.some((l) => l.kind === "habit" && l.by === me && l.text === cheerText(h, who) && klToday(new Date(l.at)) === klToday());
  };
  const setParking = (fn: (p: Parking[]) => Parking[]) => setData((d) => ({ ...d, parking: fn(d.parking) }));
  const parkingRow = (p: Parking) => ({ id: p.id, member: p.by, day: p.day, amount: p.amount, method: p.method, created_at: p.at });
  const flashError = () => setUndo({ id: Date.now(), label: "Couldn't save. Check your connection.", error: true });

  /** Run DB writes; if any fails, put the screen back and say so. */
  const write = (rollback: () => void, ...queries: PromiseLike<{ error: unknown }>[]) => {
    Promise.all(queries).then(
      (results) => {
        if (results.some((r) => r.error)) {
          rollback();
          flashError();
        }
      },
      () => {
        rollback();
        flashError();
      },
    );
  };

  /** Add a log line (shown at once, saved in the background). Returns its id so undo can remove it. */
  const heartText = () => `sent ${data.members.find((m) => m.id === data.note?.by)?.name ?? "you"} a heart for their note`;
  const noteHearted = !!data.note && data.log.some((l) => l.kind === "thanks" && l.by === me && l.text === heartText() && Date.parse(l.at) >= Date.parse(data.note!.at));
  const logLine = (kind: LogEntry["kind"], text: string) => {
    const entry: LogEntry = { id: crypto.randomUUID(), kind, text, by: me, at: new Date().toISOString() };
    setLog((l) => [entry, ...l]);
    return { entry, query: sb.from("activity").insert({ id: entry.id, kind, body: text.slice(0, 240) }) };
  };
  const unlog = (id: string) => {
    setLog((l) => l.filter((x) => x.id !== id));
    return sb.from("activity").delete().eq("id", id);
  };

  const store: Store = {
    ...data,
    me,
    undo,
    dismissUndo,
    member: (id) => data.members.find((m) => m.id === id),
    person: (id) => {
      const i = data.members.findIndex((m) => m.id === id);
      return i < 0 ? undefined : i === 0 ? "h" : "w";
    },
    revert: () => {
      undo?.undo?.();
      setUndo(null);
    },

    addTodo: (raw, meta) => {
      const title = raw.trim().slice(0, 200);
      if (!title) return;
      const t: Todo = { id: crypto.randomUUID(), title, ...meta, steps: [] };
      setTodos((p) => [t, ...p]);
      write(() => setTodos((p) => p.filter((x) => x.id !== t.id)), sb.from("todos").insert({ id: t.id, title, ...row(meta) }));
    },

    editTodo: (id, next) => {
      const title = next.title.trim().slice(0, 200);
      const old = data.todos.find((t) => t.id === id);
      if (!old || !title) return;
      const put = (v: TodoMeta & { title: string }) => setTodos((p) => p.map((t) => (t.id === id ? { ...t, ...v } : t)));
      const was = { title: old.title, due: old.due, dueTime: old.dueTime, assignee: old.assignee, priority: old.priority, tags: old.tags };
      put({ ...next, title });
      write(() => put(was), sb.from("todos").update({ title, ...row(next) }).eq("id", id));
    },

    addStep: (todoId, raw) => {
      const title = raw.trim().slice(0, 120);
      if (!title) return;
      const step: Step = { id: crypto.randomUUID(), title, done: false };
      setSteps(todoId, (s) => [...s, step]);
      write(() => setSteps(todoId, (s) => s.filter((x) => x.id !== step.id)), sb.from("todo_steps").insert({ id: step.id, todo_id: todoId, title }));
    },

    toggleStep: (todoId, stepId) => {
      const step = data.todos.find((t) => t.id === todoId)?.steps.find((x) => x.id === stepId);
      if (!step) return;
      const set = (done: boolean) => setSteps(todoId, (s) => s.map((x) => (x.id === stepId ? { ...x, done } : x)));
      set(!step.done);
      write(() => set(step.done), sb.from("todo_steps").update({ done: !step.done }).eq("id", stepId));
    },

    removeStep: (todoId, stepId) => {
      const steps = data.todos.find((t) => t.id === todoId)?.steps;
      const step = steps?.find((x) => x.id === stepId);
      if (!steps || !step) return;
      setSteps(todoId, (s) => s.filter((x) => x.id !== stepId));
      write(() => setSteps(todoId, () => steps), sb.from("todo_steps").delete().eq("id", stepId));
    },

    toggleTodo: (id) => {
      const t = data.todos.find((x) => x.id === id);
      if (!t) return;
      const mark = (doneBy?: string) => setTodos((p) => p.map((x) => (x.id === id ? { ...x, doneBy } : x)));
      const clear = () => sb.from("todos").update({ done_by: null, done_at: null }).eq("id", id);

      if (t.doneBy) {
        mark(undefined);
        write(() => mark(t.doneBy), clear());
        return;
      }
      mark(me);
      const log = logLine("todo", `ticked off ${t.title}`);
      write(
        () => {
          mark(undefined);
          setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        sb.from("todos").update({ done_by: me, done_at: new Date().toISOString() }).eq("id", id),
        log.query,
      );
      setUndo({
        id: Date.now(),
        label: `Done: ${t.title}`,
        undo: () => {
          mark(undefined);
          write(() => mark(me), clear(), unlog(log.entry.id));
        },
      });
    },

    removeTodo: (id) => {
      const t = data.todos.find((x) => x.id === id);
      if (!t) return;
      const index = data.todos.indexOf(t);
      const putBack = () => setTodos((p) => [...p.slice(0, index), t, ...p.slice(index)]);
      setTodos((p) => p.filter((x) => x.id !== id));
      write(putBack, sb.from("todos").delete().eq("id", id));
      setUndo({
        id: Date.now(),
        label: "Deleted",
        undo: () => {
          putBack();
          write(
            () => setTodos((p) => p.filter((x) => x.id !== id)),
            // Deleting the to-do deleted its steps too; put them back after it (they need it to exist).
            sb
              .from("todos")
              .insert({ id: t.id, title: t.title, ...row(t), done_by: t.doneBy ?? null, done_at: t.doneBy ? new Date().toISOString() : null })
              .then((r) => (r.error || !t.steps.length ? r : sb.from("todo_steps").insert(t.steps.map((x) => ({ ...x, todo_id: t.id }))))),
          );
        },
      });
    },

    setNote: (raw) => {
      const text = raw.trim().slice(0, 140);
      const prev = data.note;
      if (text === (prev?.text ?? "")) return;
      const show = (note: Note | null) => setData((p) => ({ ...p, note }));
      const save = (note: Note | null) =>
        note
          ? sb.from("notes").upsert({ body: note.text, written_by: note.by, written_at: note.at }, { onConflict: "household_id" })
          : sb.from("notes").delete().eq("household_id", household);

      const next = text ? { text, by: me, at: new Date().toISOString() } : null;
      show(next);
      const log = next && logLine("note", "left a note");
      write(
        () => {
          show(prev);
          if (log) setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        save(next),
        ...(log ? [log.query] : []),
      );
      setUndo({
        id: Date.now(),
        label: text ? "Note sent" : "Note deleted",
        undo: () => {
          show(prev);
          write(() => show(next), save(prev), ...(log ? [unlog(log.entry.id)] : []));
        },
      });
    },

    addChore: (meta) => {
      const row = choreMeta(meta);
      if (!row.title) return;
      const c: Chore = { id: crypto.randomUUID(), title: row.title, everyDays: row.every_days, owner: meta.owner, nextDue: meta.nextDue };
      setChores((p) => [...p, c]);
      write(() => setChores((p) => p.filter((x) => x.id !== c.id)), sb.from("chores").insert({ id: c.id, ...row }));
    },

    editChore: (id, meta) => {
      const old = data.chores.find((c) => c.id === id);
      const row = choreMeta(meta);
      if (!old || !row.title) return;
      putChore(id, { title: row.title, everyDays: row.every_days, owner: meta.owner, nextDue: meta.nextDue });
      write(() => putChore(id, old), sb.from("chores").update(row).eq("id", id));
    },

    removeChore: (id) => {
      const c = data.chores.find((x) => x.id === id);
      if (!c) return;
      setChores((p) => p.filter((x) => x.id !== id));
      write(() => setChores((p) => [...p, c]), sb.from("chores").delete().eq("id", id));
      setUndo({
        id: Date.now(),
        label: "Deleted",
        undo: () => {
          setChores((p) => [...p, c]);
          write(() => setChores((p) => p.filter((x) => x.id !== id)), sb.from("chores").insert({ id, ...choreMeta(c), ...tickRow(tickOf(c)) }));
        },
      });
    },

    toggleChore: (id) => {
      const c = data.chores.find((x) => x.id === id);
      if (!c) return;
      const today = klToday();
      const before = tickOf(c);
      const save = (t: typeof before) => sb.from("chores").update(tickRow(t)).eq("id", id);

      if (c.lastOn === today) {
        // Un-tick (from either phone): back to how it was before today's tick, and drop my log line for it.
        const back = { nextDue: c.prev?.nextDue ?? today, lastBy: c.prev?.lastBy, lastOn: c.prev?.lastOn, prev: undefined };
        const mine = c.lastBy === me ? data.log.find((l) => l.kind === "chore" && l.by === me && l.text === choreLine(c)) : undefined;
        putChore(id, back);
        write(() => putChore(id, before), save(back), ...(mine ? [unlog(mine.id)] : []));
        return;
      }
      const done = { nextDue: addDays(today, c.everyDays), lastBy: me, lastOn: today, prev: { nextDue: c.nextDue, lastBy: c.lastBy, lastOn: c.lastOn } };
      putChore(id, done);
      const log = logLine("chore", choreLine(c));
      write(
        () => {
          putChore(id, before);
          setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        save(done),
        log.query,
      );
      setUndo({
        id: Date.now(),
        label: `Done: ${c.title}`,
        undo: () => {
          putChore(id, before);
          write(() => putChore(id, done), save(before), unlog(log.entry.id));
        },
      });
    },

    thanksText,
    noteHearted,
    heartNote: () => {
      if (!data.note || data.note.by === me || noteHearted) return;
      const log = logLine("thanks", heartText());
      write(() => setLog((l) => l.filter((x) => x.id !== log.entry.id)), log.query);
    },

    thank: (choreId) => {
      const c = data.chores.find((x) => x.id === choreId);
      if (!c?.lastBy || c.lastBy === me) return;
      const log = logLine("thanks", thanksText(c));
      write(() => setLog((l) => l.filter((x) => x.id !== log.entry.id)), log.query);
      setUndo({
        id: Date.now(),
        label: `Thanks sent to ${data.members.find((m) => m.id === c.lastBy)?.name ?? "them"}`,
        undo: () => write(() => {}, unlog(log.entry.id)),
      });
    },

    markDoa: (doa, status, title) => {
      const before = data.doa.find((p) => p.by === me && p.doa === doa);
      if ((before?.status ?? null) === status) return;
      const next = status ? { by: me, doa, status, at: new Date().toISOString() } : undefined;
      const show = (p?: DoaProgress) => setDoa((l) => [...(p ? [p] : []), ...l.filter((x) => !(x.by === me && x.doa === doa))]);
      const save = (p?: DoaProgress) =>
        p
          ? sb.from("doa_progress").upsert({ user_id: me, doa_id: doa, status: p.status, updated_at: p.at }, { onConflict: "user_id,doa_id" })
          : sb.from("doa_progress").delete().match({ user_id: me, doa_id: doa });
      show(next);
      const log = status === "memorised" ? logLine("doa", `memorised ${title} 🌿`) : undefined;
      write(
        () => {
          show(before);
          if (log) setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        save(next),
        ...(log ? [log.query] : []),
      );
      if (log)
        setUndo({
          id: Date.now(),
          label: "Memorised. Alhamdulillah",
          undo: () => {
            show(before);
            write(() => show(next), save(before), unlog(log.entry.id));
          },
        });
    },

    setShift: (member, day, next) => {
      const old = data.shifts.find((x) => x.member === member && x.day === day);
      if (!old && !next) return;
      const show = (sh?: Shift) => setData((p) => ({ ...p, shifts: [...p.shifts.filter((x) => !(x.member === member && x.day === day)), ...(sh ? [sh] : [])] }));
      show(next ? { id: old?.id ?? crypto.randomUUID(), member, day, ...next } : undefined);
      write(
        () => show(old),
        next
          ? sb.from("shifts").upsert({ member, day, label: next.label.trim().slice(0, 20), starts: next.starts, ends: next.ends }, { onConflict: "household_id,member,day" })
          : sb.from("shifts").delete().match({ member, day }),
      );
    },

    savePlan: (plan) => {
      const title = plan.title.trim().slice(0, 100);
      if (!title || plan.end < plan.start) return;
      const p: Plan = { ...plan, title, note: plan.note?.trim().slice(0, 500) || undefined };
      const old = data.plans.find((x) => x.id === p.id);
      const show = (v?: Plan) => setData((d) => ({ ...d, plans: [...d.plans.filter((x) => x.id !== p.id), ...(v ? [v] : [])].sort((a, b) => a.start.localeCompare(b.start)) }));
      show(p);
      write(
        () => show(old),
        sb.from("events").upsert(planRow(p)),
      );
    },

    removePlan: (id) => {
      const p = data.plans.find((x) => x.id === id);
      if (!p) return;
      const without = () => setData((d) => ({ ...d, plans: d.plans.filter((x) => x.id !== id) }));
      const putBack = () => setData((d) => ({ ...d, plans: [...d.plans, p].sort((a, b) => a.start.localeCompare(b.start)) }));
      without();
      write(putBack, sb.from("events").delete().eq("id", id));
      setUndo({
        id: Date.now(),
        label: "Deleted",
        undo: () => {
          putBack();
          write(without, sb.from("events").insert(planRow(p)));
        },
      });
    },

    addItem: (text) => {
      const parsed = parseItem(text);
      const name = parsed.name.slice(0, 60).trim();
      const qty = parsed.qty?.slice(0, 20);
      if (!name) return;
      const old = data.shopping.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
      if (old?.onList && !old.gotBy && (!qty || qty === old.qty)) {
        setUndo({ id: Date.now(), label: `${old.name} is already on the list` });
        return;
      }
      const next: Item = old
        ? { ...old, onList: true, gotBy: undefined, qty: qty ?? old.qty, addedBy: old.onList ? old.addedBy : me }
        : { id: crypto.randomUUID(), name, qty, aisle: guessAisle(name), onList: true, addedBy: me, times: 0 };
      putItems([next]);
      write(() => (old ? putItems([old]) : setItems((p) => p.filter((x) => x.id !== next.id))), old ? sb.from("shopping_items").update(itemRow(next)).eq("id", old.id) : sb.from("shopping_items").insert(itemRow(next)));
    },

    editItem: (id, meta) => {
      const old = data.shopping.find((x) => x.id === id);
      const name = meta.name.trim().slice(0, 60);
      if (!old || !name) return;
      const next = { ...old, name, qty: meta.qty?.trim().slice(0, 20) || undefined, aisle: meta.aisle };
      putItems([next]);
      write(() => putItems([old]), sb.from("shopping_items").update({ name, qty: next.qty ?? null, aisle: next.aisle }).eq("id", id));
    },

    toggleItem: (id) => {
      const old = data.shopping.find((x) => x.id === id);
      if (!old?.onList) return;
      const next = old.gotBy ? { ...old, gotBy: undefined } : { ...old, gotBy: me, gotAt: new Date().toISOString() };
      putItems([next]);
      write(() => putItems([old]), sb.from("shopping_items").update({ got_by: next.gotBy ?? null, got_at: next.gotAt ?? null }).eq("id", id));
    },

    removeItem: (id) => {
      const old = data.shopping.find((x) => x.id === id);
      if (!old) return;
      const forget = old.times === 0;
      const gone = () => (forget ? setItems((p) => p.filter((x) => x.id !== id)) : putItems([{ ...old, onList: false, gotBy: undefined }]));
      gone();
      write(() => putItems([old]), forget ? sb.from("shopping_items").delete().eq("id", id) : sb.from("shopping_items").update({ on_list: false, got_by: null }).eq("id", id));
      setUndo({
        id: Date.now(),
        label: `Removed ${old.name}`,
        undo: () => {
          putItems([old]);
          write(gone, sb.from("shopping_items").upsert(itemRow(old)));
        },
      });
    },

    finishShopping: () => {
      const got = data.shopping.filter((x) => x.onList && x.gotBy);
      if (!got.length) return;
      const done = got.map((x) => ({ ...x, onList: false, gotBy: undefined, times: x.times + 1 }));
      putItems(done);
      const log = logLine("shop", `finished shopping (${got.length} ${got.length === 1 ? "item" : "items"})`);
      write(
        () => {
          putItems(got);
          setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        sb.rpc("finish_shopping"),
        log.query,
      );
      setUndo({
        id: Date.now(),
        label: "Shopping done",
        undo: () => {
          putItems(got);
          write(() => putItems(done), sb.from("shopping_items").upsert(got.map(itemRow)), unlog(log.entry.id));
        },
      });
    },

    addHabit: (meta, together) => {
      const row = habitRow(meta);
      if (!row.cue || !row.action) return;
      const h: Habit = { id: crypto.randomUUID(), owner: together ? undefined : me, cue: row.cue, action: row.action, perWeek: row.per_week, since: klToday(), checks: [], ratings: [] };
      setHabits((p) => [...p, h]);
      write(() => setHabits((p) => p.filter((x) => x.id !== h.id)), sb.from("habits").insert({ id: h.id, owner: h.owner ?? null, ...row }));
    },

    editHabit: (id, meta) => {
      const old = data.habits.find((h) => h.id === id);
      const row = habitRow(meta);
      if (!old || !row.cue || !row.action) return;
      putHabit(id, (h) => ({ ...h, cue: row.cue, action: row.action, perWeek: row.per_week }));
      write(() => putHabit(id, () => old), sb.from("habits").update(row).eq("id", id));
    },

    removeHabit: (id) => {
      const h = data.habits.find((x) => x.id === id);
      if (!h) return;
      const i = data.habits.indexOf(h);
      setHabits((p) => p.filter((x) => x.id !== id));
      write(() => setHabits((p) => [...p.slice(0, i), h, ...p.slice(i)]), sb.from("habits").delete().eq("id", id));
    },

    toggleHabit: (id, day) => {
      const h = data.habits.find((x) => x.id === id);
      const today = klToday();
      if (!h || !isFor(h, me) || day > today || day < addDays(today, -6)) return;
      const had = h.checks.some((c) => c.by === me && c.day === day);
      const set = (on: boolean) =>
        putHabit(id, (x) => ({ ...x, checks: [...x.checks.filter((c) => !(c.by === me && c.day === day)), ...(on ? [{ by: me, day }] : [])] }));
      const save = (on: boolean) => (on ? sb.from("habit_checks").insert({ habit_id: id, member: me, day }) : sb.from("habit_checks").delete().match({ habit_id: id, member: me, day }));
      const monday = weekStart(today);
      const week = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(monday, n));
      const count = week.includes(day) ? doneIn(h, me, week) : -1;
      set(!had);

      if (!had && count + 1 === h.perWeek) {
        const log = logLine("habit", goalText(h));
        write(
          () => {
            set(false);
            setLog((l) => l.filter((x) => x.id !== log.entry.id));
          },
          save(true),
          log.query,
        );
        return;
      }
      // Dropping back under the target takes this week's "hit their goal" line with it.
      const line = had && count === h.perWeek ? data.log.find((l) => l.kind === "habit" && l.by === me && l.text === goalText(h)) : undefined;
      write(() => set(had), save(!had), ...(line ? [unlog(line.id)] : []));
    },

    rateHabit: (id, score) => {
      const h = data.habits.find((x) => x.id === id);
      if (!h || !isFor(h, me) || !(score >= 1 && score <= 5)) return;
      const today = klToday();
      const old = h.ratings.find((r) => r.by === me && r.day === today);
      const show = (r?: HabitRating) => putHabit(id, (x) => ({ ...x, ratings: [...x.ratings.filter((y) => !(y.by === me && y.day === today)), ...(r ? [r] : [])] }));
      show({ by: me, day: today, score: Math.round(score) });
      write(() => show(old), sb.from("habit_ratings").upsert({ habit_id: id, member: me, day: today, score: Math.round(score) }, { onConflict: "habit_id,member,day" }));
    },

    graduateHabit: (id, graduated) => {
      const h = data.habits.find((x) => x.id === id);
      if (!h || !!h.graduatedOn === graduated) return;
      const on = graduated ? klToday() : undefined;
      putHabit(id, (x) => ({ ...x, graduatedOn: on }));
      const log = graduated ? logLine("habit", `graduated a habit: ${h.action} 🎓`) : undefined;
      write(
        () => {
          putHabit(id, (x) => ({ ...x, graduatedOn: h.graduatedOn }));
          if (log) setLog((l) => l.filter((x) => x.id !== log.entry.id));
        },
        sb.from("habits").update({ graduated_on: on ?? null }).eq("id", id),
        ...(log ? [log.query] : []),
      );
    },

    cheered,
    cheer: (id, who) => {
      const h = data.habits.find((x) => x.id === id);
      if (!h || who === me || cheered(id, who)) return;
      const log = logLine("habit", cheerText(h, who));
      write(() => setLog((l) => l.filter((x) => x.id !== log.entry.id)), log.query);
    },

    addParking: (raw, method) => {
      const amount = parseAmount(raw);
      if (amount === null) return false;
      const p: Parking = { id: crypto.randomUUID(), by: me, day: klToday(), amount, method, at: new Date().toISOString() };
      const without = () => setParking((l) => l.filter((x) => x.id !== p.id));
      setParking((l) => [p, ...l]);
      write(without, sb.from("parking").insert(parkingRow(p)));
      setUndo({
        id: Date.now(),
        label: `Logged RM${amount.toFixed(2)} ${method === "tng" ? "TNG" : "Maybank"}`,
        undo: () => {
          without();
          write(() => setParking((l) => [p, ...l]), sb.from("parking").delete().eq("id", p.id));
        },
      });
      return true;
    },

    removeParking: (id) => {
      const p = data.parking.find((x) => x.id === id);
      if (!p || p.by !== me) return;
      const putBack = () => setParking((l) => [...l, p].sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at)));
      const without = () => setParking((l) => l.filter((x) => x.id !== id));
      without();
      write(putBack, sb.from("parking").delete().eq("id", id));
      setUndo({
        id: Date.now(),
        label: "Deleted",
        undo: () => {
          putBack();
          write(without, sb.from("parking").insert(parkingRow(p)));
        },
      });
    },

    updateMe: async (patch) => {
      const before = data.members;
      setData((p) => ({ ...p, members: p.members.map((m) => (m.id === me ? { ...m, ...patch } : m)) }));
      const error = await saveMe(patch);
      if (error) setData((p) => ({ ...p, members: before }));
      return error;
    },
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside HouseholdProvider");
  return s;
}

export const klTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "numeric", minute: "2-digit" });
