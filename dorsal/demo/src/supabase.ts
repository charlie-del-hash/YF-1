/**
 * The little of Supabase that screens call directly rather than through a
 * query: who is signed in, three selects, one upload, and the chat's channel.
 */
import type { MessageRow } from '@/features/chat/message';
import { ME, entered, keepPhoto, listeners, messageRows, profileRows, shell, sportRows, type RealtimeEvent } from './backend';

type Row = Record<string, unknown>;
type Payload = { new: MessageRow; old: MessageRow };

const TABLES: Record<string, () => Row[]> = {
  messages: messageRows,
  profiles: profileRows,
  user_sports: sportRows,
};

/** Enough of PostgREST's builder: a select, narrowed by equality, awaited. */
function from(table: string) {
  let rows = TABLES[table]?.() ?? [];
  const query = {
    select: () => query,
    order: () => query,
    eq: (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] === value);
      return query;
    },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: <T>(done: (result: { data: Row[]; error: null }) => T) =>
      Promise.resolve({ data: rows, error: null as null }).then(done),
  };
  return query;
}

function channel() {
  const handlers: { event: RealtimeEvent; filter?: string; run: (payload: Payload) => void }[] = [];
  const hear = (event: RealtimeEvent, row: MessageRow & { plan_id: string }) => {
    for (const h of handlers) {
      if (h.event !== event || (h.filter && h.filter !== `plan_id=eq.${row.plan_id}`)) continue;
      h.run({ new: row, old: row });
    }
  };
  const self = {
    on: (_kind: string, on: { event?: RealtimeEvent; filter?: string }, run: (payload: Payload) => void) => {
      if (on.event) handlers.push({ event: on.event, filter: on.filter, run });
      return self;
    },
    subscribe: () => {
      listeners.add(hear);
      return self;
    },
    close: () => listeners.delete(hear),
  };
  return self;
}

const client = {
  auth: {
    // Signing up starts with an account and no profile, as it does in the app.
    getUser: async () => ({
      data: { user: entered() || shell.path().startsWith('/alta') ? { id: ME } : null },
    }),
  },
  from,
  storage: {
    from: () => ({
      upload: async (path: string, file: File) => {
        keepPhoto(path, file);
        return { error: null };
      },
    }),
  },
  realtime: { setAuth: async () => {} },
  channel,
  removeChannel: async (open: ReturnType<typeof channel>) => void open.close(),
};

export const createClient = () => client;
export const supabaseConfigured = () => true;
