const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Password",
};
function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
}
function arg(v) { return v === null || v === undefined ? { type: "null" } : typeof v === "number" ? { type: "integer", value: String(v) } : { type: "text", value: String(v) }; }
function val(v) { if (!v) return null; if (v.type === "null") return null; if (v.type === "integer" || v.type === "float") return Number(v.value); return v.value ?? null; }
async function db(env, sql, values = []) {
  const base = env.TURSO_DATABASE_URL.replace(/\/$/, "");
  const r = await fetch(base + "/v2/pipeline", { method: "POST", headers: { Authorization: `Bearer ${env.TURSO_AUTH_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql, args: values.map(arg) } }, { type: "close" }] }) });
  const data = await r.json(); if (!r.ok) throw Error("Turso HTTP " + r.status);
  const first = data.results?.[0]; if (!first || first.type === "error") throw Error(first?.error?.message || "Turso query failed");
  return first.response?.result;
}
async function init(env) {
  await db(env, `CREATE TABLE IF NOT EXISTS films (id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, category TEXT DEFAULT 'سایر', created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  for (const col of ["poster TEXT", "description TEXT", "release_year TEXT", "group_name TEXT"]) {
    try { await db(env, `ALTER TABLE films ADD COLUMN ${col}`); } catch (e) { if (!/duplicate column|already exists/i.test(e.message)) throw e; }
  }
}
function rowsToFilms(rows = []) { return rows.map(r => ({ id: val(r[0]), title: val(r[1]), url: val(r[2]), category: val(r[3]) || "سایر", created_at: val(r[4]), poster: val(r[5]) || "", description: val(r[6]) || "", year: val(r[7]) || "", group: val(r[8]) || "" })); }
async function upsert(env, f, isNew = false) {
  const fields = [f.title, f.url, f.category || "سایر", f.poster || "", f.description || "", f.year || "", f.group || ""];
  if (isNew) return db(env, "INSERT INTO films (id,title,url,category,poster,description,release_year,group_name) VALUES (?,?,?,?,?,?,?,?)", [f.id, ...fields]);
  return db(env, "UPDATE films SET title=?,url=?,category=?,poster=?,description=?,release_year=?,group_name=? WHERE id=?", [...fields, f.id]);
}
export default {
 async fetch(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
   if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN || !env.APP_PASSWORD) return reply({ error: "Server secrets are not configured" }, 500);
   if (request.headers.get("X-App-Password") !== env.APP_PASSWORD) return reply({ error: "رمز دسترسی اشتباه است" }, 401);
   await init(env);
   const u = new URL(request.url), p = u.pathname;
   if (p === "/api/health" && request.method === "GET") return reply({ ok: true, database: "connected" });
   if (p === "/api/films" && request.method === "GET") {
    const r = await db(env, "SELECT id,title,url,category,created_at,poster,description,release_year,group_name FROM films ORDER BY created_at DESC");
    return reply({ films: rowsToFilms(r?.rows) });
   }
   if (p === "/api/films" && request.method === "POST") {
    const f = await request.json(); if (!f.title || !f.url || !/^https?:\/\//i.test(f.url)) return reply({ error: "عنوان یا لینک معتبر نیست" }, 400);
    const id = f.id || crypto.randomUUID(); await upsert(env, { ...f, id }, true); return reply({ ok: true, id }, 201);
   }
   if (p === "/api/import" && request.method === "POST") {
    const body = await request.json(); const list = Array.isArray(body.films) ? body.films : [];
    if (list.length > 1000) return reply({ error: "حداکثر ۱۰۰۰ مورد در هر بار" }, 400);
    let imported = 0, skipped = 0;
    for (const f of list) { if (!f.title || !/^https?:\/\//i.test(f.url || "")) { skipped++; continue; }
      const exists = await db(env, "SELECT id FROM films WHERE url=? LIMIT 1", [f.url]); if (exists?.rows?.length) { skipped++; continue; }
      await upsert(env, { ...f, id: f.id || crypto.randomUUID() }, true); imported++;
    }
    return reply({ ok: true, imported, skipped });
   }
   const m = p.match(/^\/api\/films\/([^/]+)$/);
   if (m && request.method === "PUT") { const f = await request.json(); if (!f.title || !/^https?:\/\//i.test(f.url || "")) return reply({ error: "اطلاعات معتبر نیست" }, 400); await upsert(env, { ...f, id: decodeURIComponent(m[1]) }); return reply({ ok: true }); }
   if (m && request.method === "DELETE") { await db(env, "DELETE FROM films WHERE id=?", [decodeURIComponent(m[1])]); return reply({ ok: true }); }
   return reply({ error: "مسیر پیدا نشد" }, 404);
  } catch (e) { console.error(e); return reply({ error: "خطای سرور یا پایگاه داده", detail: e.message }, 500); }
 }
};
