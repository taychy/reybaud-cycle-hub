import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { consumeCronTicket, hashTicket } from "./cron-ticket.ts";

const TOKEN = "ab".repeat(32);

/** Tabla ficticia en memoria con la misma regla que la base: un solo uso, sin vencidos. */
function fakeAdmin(rows: any[], opts: { fail?: boolean } = {}) {
  const calls = { n: 0 };
  const admin = {
    from(_t: string) {
      const f: Record<string, unknown> = {};
      const q: any = {
        update() { return q; },
        eq(k: string, v: unknown) { f[k] = v; return q; },
        is() { return q; },
        select() {
          calls.n++;
          if (opts.fail) return Promise.resolve({ data: null, error: { message: "x" } });
          const hit = rows.filter((r) => r.job === f.job && r.token_hash === f.token_hash && !r.consumed_at && r.expires_at > Date.now());
          hit.forEach((r) => (r.consumed_at = Date.now()));
          return Promise.resolve({ data: hit.map((r) => ({ id: r.id })), error: null });
        },
      };
      return q;
    },
  };
  return { admin, calls };
}
const row = async (over: Record<string, unknown> = {}) => ({
  id: 1, job: "monthly-plan-changes-reminder", token_hash: await hashTicket(TOKEN), expires_at: Date.now() + 60_000, consumed_at: null, ...over,
});

Deno.test("permiso válido se consume una sola vez", async () => {
  const { admin } = fakeAdmin([await row()]);
  assertEquals(await consumeCronTicket(admin, TOKEN), true);
  assertEquals(await consumeCronTicket(admin, TOKEN), false);
});
Deno.test("concurrencia: de varios llamados simultáneos pasa uno", async () => {
  const { admin } = fakeAdmin([await row()]);
  const r = await Promise.all(Array.from({ length: 8 }, () => consumeCronTicket(admin, TOKEN)));
  assertEquals(r.filter(Boolean).length, 1);
});
Deno.test("faltante, mal formado, vencido, de otro job o desconocido: cerrado", async () => {
  const { admin, calls } = fakeAdmin([await row({ expires_at: Date.now() - 1 })]);
  assertEquals(await consumeCronTicket(admin, null), false);
  assertEquals(await consumeCronTicket(admin, ""), false);
  assertEquals(await consumeCronTicket(admin, "cron"), false);
  assertEquals(await consumeCronTicket(admin, TOKEN.toUpperCase()), false);
  assertEquals(calls.n, 0);
  assertEquals(await consumeCronTicket(admin, TOKEN), false);
  assertEquals(await consumeCronTicket(fakeAdmin([await row({ job: "otro" })]).admin, TOKEN), false);
  assertEquals(await consumeCronTicket(fakeAdmin([await row()]).admin, "cd".repeat(32)), false);
});
Deno.test("error de lectura: cerrado", async () => {
  assertEquals(await consumeCronTicket(fakeAdmin([await row()], { fail: true }).admin, TOKEN), false);
  assertEquals(await consumeCronTicket({ from() { throw new Error("x"); } }, TOKEN), false);
});
