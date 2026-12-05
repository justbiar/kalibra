import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { PayMode, Quiz, QuizResult } from "@/lib/quiz";
import { promises as fs } from "node:fs";
import path from "node:path";

// Key-value JSON store. Cloudflare D1 (binding `DB`) when running on Cloudflare Workers,
// otherwise a local JSON file for development. D1 is strongly consistent, unlike Workers KV.

interface KV {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
}

// Minimal slice of the D1 API used here (avoids pulling in @cloudflare/workers-types).
type D1 = {
  prepare(sql: string): { bind(...v: unknown[]): { first<T>(col?: string): Promise<T | null>; run(): Promise<unknown> } };
  exec(sql: string): Promise<unknown>;
};

async function d1(): Promise<D1 | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return ((env as unknown as { DB?: D1 }).DB ?? null) as D1 | null;
  } catch {
    return null; // not running on Workers (next dev / next start)
  }
}

let tableReady: Promise<unknown> | null = null;
function d1Store(db: D1): KV {
  tableReady ??= db.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  return {
    async get<T>(k: string) {
      await tableReady;
      const v = await db.prepare("SELECT value FROM kv WHERE key = ?").bind(k).first<string>("value");
      return v === null ? null : (JSON.parse(v) as T);
    },
    async set(k, v) {
      await tableReady;
      await db
        .prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(k, JSON.stringify(v))
        .run();
    },
  };
}

function fileStore(): KV {
  const file = process.env.KALIBRA_DB_FILE || path.join(process.cwd(), ".data", "db.json");
  let chain = Promise.resolve();
  const read = async (): Promise<Record<string, unknown>> => {
    try {
      return JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ file, "utf8"));
    } catch {
      return {};
    }
  };
  return {
    get: async <T>(k: string) => ((await read())[k] as T) ?? null,
    set: (k, v) => {
      chain = chain.then(async () => {
        const db = await read();
        db[k] = v;
        await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
        await fs.writeFile(/*turbopackIgnore: true*/ file, JSON.stringify(db, null, 2));
      });
      return chain;
    },
  };
}

let local: KV | null = null;
async function store(): Promise<KV> {
  const db = await d1();
  if (db) return d1Store(db);
  return (local ??= fileStore());
}

export const kv: KV = {
  get: async (k) => (await store()).get(k),
  set: async (k, v) => (await store()).set(k, v),
};

// ---------------- data model ----------------

import type { Choice } from "@/lib/signing";
import type { Access } from "@/lib/access";
export type { Choice };

export type Task = { id: string; prompt: string; a: string; b: string };

/** A domain the company wallet proved it controls (see server/domain.ts). */
export type CompanyDomain = { domain: string; method: "dns" | "file"; verifiedAt: number };

export type Listing = {
  title: string;
  description: string;
  category: string;
  requirements: string;
  companyName: string;
  access?: Access; // who may work on it; missing means "open"
};

export type ExpertProfile = {
  name: string;
  headline: string;
  expertise: string[];
  github: string; // verified GitHub login (see server/github.ts), or "" when none is linked
  updatedAt: number;
};

export type PoolMeta = {
  poolId: string;
  company: string;
  listing: Listing;
  ratePerTask: string; // USDC base units (6 decimals): per accepted answer, or per hour when payMode is "hour"
  payMode?: PayMode; // missing means "task"
  quiz?: Quiz; // qualification test; answers never leave the server
  tasks: Task[];
  honeypots: Record<string, Choice>; // taskId -> correct answer. Never sent to experts.
  salt: string;
  createdAt: number;
};

export type Answer = {
  choice: Choice;
  activeMs: number;
  /** What the browser reported, when the server clock cut it down (see answers/route.ts). */
  claimedMs?: number;
  /** Chain blocks the server saw when this answer's time window opened and when the answer arrived. */
  blocks?: { from: string; to: string };
  at: number;
  epoch?: number;
  paid?: boolean;
  reason?: string;
  /** The signed batch this answer came in: root, signature time and signature, and this answer's proof. */
  signed?: { root: `0x${string}`; ts: number; signature: `0x${string}`; proof: `0x${string}`[] };
  /** For a check task: the recordChecks transaction that put this answer on chain. */
  checkTx?: `0x${string}`;
};

/** Server time plus the latest chain block at that moment, so anyone can check the window against block timestamps. */
export type Clock = { t: number; block: string };

export type Epoch = {
  n: number;
  root: `0x${string}`;
  total: string;
  values: [string, string, string][]; // [poolId, account, cumulativeAmount] in tree order
  postTx: `0x${string}`;
  slashes: { account: string; amount: string; tx: `0x${string}` }[];
  /** recordChecks transactions of this epoch: every signed check answer, right or wrong, goes on chain. */
  checks?: { account: string; right: number; wrong: number; tx: `0x${string}` }[];
  at: number;
  vetoed?: boolean;
};

// Pool data is keyed by the KalibraPool address too: pool ids restart at 1 on a new contract deployment,
// and the old contract's records stay readable under their own prefix.
const P = `pool:${(process.env.NEXT_PUBLIC_POOL_ADDRESS || "").toLowerCase()}`;
const k = {
  meta: (id: string) => `${P}:${id}:meta`,
  experts: (id: string) => `${P}:${id}:experts`,
  answers: (id: string, a: string) => `${P}:${id}:ans:${a.toLowerCase()}`,
  epochs: (id: string) => `${P}:${id}:epochs`,
  profile: (a: string) => `expert:${a.toLowerCase()}:profile`,
  domain: (a: string) => `company:${a.toLowerCase()}:domain`,
  quiz: (id: string, a: string) => `${P}:${id}:quiz:${a.toLowerCase()}`,
  clock: (id: string, a: string) => `${P}:${id}:clock:${a.toLowerCase()}`,
};

export const db = {
  getMeta: (id: string) => kv.get<PoolMeta>(k.meta(id)),
  setMeta: (m: PoolMeta) => kv.set(k.meta(m.poolId), m),
  getExperts: async (id: string) => (await kv.get<string[]>(k.experts(id))) ?? [],
  async addExpert(id: string, a: string) {
    const list = await db.getExperts(id);
    if (!list.includes(a.toLowerCase())) await kv.set(k.experts(id), [...list, a.toLowerCase()]);
  },
  getAnswers: async (id: string, a: string) => (await kv.get<Record<string, Answer>>(k.answers(id, a))) ?? {},
  setAnswers: (id: string, a: string, v: Record<string, Answer>) => kv.set(k.answers(id, a), v),
  getEpochs: async (id: string) => (await kv.get<Epoch[]>(k.epochs(id))) ?? [],
  setEpochs: (id: string, v: Epoch[]) => kv.set(k.epochs(id), v),
  getProfile: (a: string) => kv.get<ExpertProfile>(k.profile(a)),
  setProfile: (a: string, v: ExpertProfile) => kv.set(k.profile(a), v),
  getQuizResult: (id: string, a: string) => kv.get<QuizResult>(k.quiz(id, a)),
  setQuizResult: (id: string, a: string, v: QuizResult) => kv.set(k.quiz(id, a), v),
  /** Server time from which an expert's next batch of answers can claim active time. */
  getClock: (id: string, a: string) => kv.get<Clock>(k.clock(id, a)),
  setClock: (id: string, a: string, c: Clock) => kv.set(k.clock(id, a), c),
  getCompanyDomain: (a: string) => kv.get<CompanyDomain>(k.domain(a)),
  setCompanyDomain: (a: string, v: CompanyDomain) => kv.set(k.domain(a), v),
};
