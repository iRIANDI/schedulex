import * as fs from "fs";
import * as path from "path";
import { Client } from "pg";
import { scheduleCatalogSeed } from "../src/lib/schedule-catalog-seed";
import { ultimateGlobalCatalogSeed } from "../src/lib/ultimate-global-catalog-seed";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.join(process.cwd(), ".env.local");
  const out: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return out;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

async function connectWithFallback(
  databaseUrl: string
): Promise<{ client: Client; hostUsed: string }> {
  const parsed = new URL(databaseUrl);
  const candidateHosts = [parsed.hostname];
  if (parsed.hostname.startsWith("aws-0-")) {
    candidateHosts.push(parsed.hostname.replace("aws-0-", "aws-1-"));
  } else if (parsed.hostname.startsWith("aws-1-")) {
    candidateHosts.push(parsed.hostname.replace("aws-1-", "aws-0-"));
  }

  let lastErr: unknown = null;
  for (const host of candidateHosts) {
    const client = new Client({
      host,
      port: Number(parsed.port || 5432),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, "") || "postgres",
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      return { client, hostUsed: host };
    } catch (err) {
      lastErr = err;
      try {
        await client.end();
      } catch {
        // ignore close error
      }
    }
  }
  throw lastErr;
}

async function tableExists(client: Client, tableName: string): Promise<boolean> {
  const res = await client.query<{ exists: boolean }>(
    `select exists (
       select 1 from information_schema.tables
       where table_schema = 'public' and table_name = $1
     ) as exists`,
    [tableName]
  );
  return Boolean(res.rows[0]?.exists);
}

async function main() {
  const envLocal = loadEnvLocal();
  const databaseUrl = process.env.DATABASE_URL || envLocal.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is not set in environment or app/.env.local");
    process.exit(1);
  }

  console.log("Connecting to Supabase PostgreSQL...");
  const { client, hostUsed } = await connectWithFallback(databaseUrl);
  console.log(`Connected via host: ${hostUsed}`);

  try {
    const ver = await client.query<{ version: string }>("select version()");
    console.log("PostgreSQL:", ver.rows[0].version.split(",")[0]);

    const sqlDir = path.join(process.cwd(), "supabase");

    // 1. Base schema.sql (only if profiles doesn't exist yet)
    if (!(await tableExists(client, "profiles"))) {
      console.log("Applying supabase/schema.sql ...");
      const sql = fs.readFileSync(path.join(sqlDir, "schema.sql"), "utf-8");
      await client.query(sql);
      console.log("Applied supabase/schema.sql");
    } else {
      console.log("Skipping schema.sql (public.profiles already exists)");
    }

    // 2. add-basic-plan.sql (idempotent)
    console.log("Applying supabase/add-basic-plan.sql ...");
    await client.query(
      fs.readFileSync(path.join(sqlDir, "add-basic-plan.sql"), "utf-8")
    );

    // 3. sync-table.sql (only if user_sync_data doesn't exist yet)
    if (!(await tableExists(client, "user_sync_data"))) {
      console.log("Applying supabase/sync-table.sql ...");
      await client.query(
        fs.readFileSync(path.join(sqlDir, "sync-table.sql"), "utf-8")
      );
    } else {
      console.log("Skipping sync-table.sql (public.user_sync_data already exists)");
    }

    // 4. schedule-schema.sql (idempotent ULID + O(1) Cursor + Partitioned Logs)
    console.log("Applying supabase/schedule-schema.sql ...");
    await client.query(
      fs.readFileSync(path.join(sqlDir, "schedule-schema.sql"), "utf-8")
    );
    console.log("Applied supabase/schedule-schema.sql");

    // 5. Verify PostgreSQL ULID generator
    const ulidCheck = await client.query<{ id: string }>(
      "select public.generate_ulid() as id"
    );
    console.log("Verified SQL generate_ulid():", ulidCheck.rows[0].id);

    // 6. Batch upsert all 882 ULID Schedule Catalog Objects (776 Core Skill Tree + 106 Ultimate Bilingual Pack)
    const combinedSeeds = [...scheduleCatalogSeed, ...ultimateGlobalCatalogSeed];
    console.log(
      `Seeding ${combinedSeeds.length} ULID schedule catalog objects (${scheduleCatalogSeed.length} core + ${ultimateGlobalCatalogSeed.length} ultimate global)...`
    );
    const chunkSize = 100;
    let totalUpserted = 0;

    for (let i = 0; i < combinedSeeds.length; i += chunkSize) {
      const chunk = combinedSeeds.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      chunk.forEach((item, idx) => {
        const b = idx * 18;
        placeholders.push(
          `($${b + 1}, $${b + 2}, null, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17}, $${b + 18}::jsonb, 1, null, now())`
        );
        values.push(
          item.id,
          item.catalogKey ?? `${item.objectKind}:${item.slug}`,
          item.slug,
          item.parentSkillSlug,
          item.phase,
          item.objectKind,
          item.title,
          item.summary,
          item.category,
          item.minAge,
          item.maxAge,
          item.ageBandKey,
          item.defaultDurationMin,
          item.sabbathAllowed,
          item.tags,
          item.searchKeywords ?? "",
          item.tokens,
          item.ageGuidance ? JSON.stringify(item.ageGuidance) : null
        );
      });

      const upsertSql = `
        insert into public.schedule_catalog_objects (
          id, catalog_key, owner_user_id, slug, parent_skill_slug, phase,
          object_kind, title, summary, category, min_age, max_age, age_band_key,
          default_duration_min, sabbath_allowed, tags, search_keywords, tokens,
          age_guidance, version, deleted_at, updated_at
        ) values ${placeholders.join(",\n")}
        on conflict (catalog_key) do update set
          slug = excluded.slug,
          parent_skill_slug = excluded.parent_skill_slug,
          phase = excluded.phase,
          object_kind = excluded.object_kind,
          title = excluded.title,
          summary = excluded.summary,
          category = excluded.category,
          min_age = excluded.min_age,
          max_age = excluded.max_age,
          age_band_key = excluded.age_band_key,
          default_duration_min = excluded.default_duration_min,
          sabbath_allowed = excluded.sabbath_allowed,
          tags = excluded.tags,
          search_keywords = excluded.search_keywords,
          tokens = excluded.tokens,
          age_guidance = excluded.age_guidance,
          deleted_at = null,
          updated_at = now()
      `;

      await client.query(upsertSql, values);
      totalUpserted += chunk.length;
    }

    const countRes = await client.query<{ cnt: string }>(
      "select count(*) as cnt from public.schedule_catalog_objects where deleted_at is null"
    );
    console.log(
      `Seeded ${totalUpserted} rows -> Live count in public.schedule_catalog_objects: ${countRes.rows[0].cnt}`
    );

    // 7. Live O(1) Keyset Cursor RPC verification on Supabase PostgreSQL
    const t0 = performance.now();
    const p1 = await client.query<{
      id: string;
      title: string;
      rank_score: number;
    }>(
      "select id, title, rank_score from public.search_schedule_catalog($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["active recall", 9, false, null, "all", "all", null, null, 6]
    );
    const t1 = performance.now();
    const lastP1 = p1.rows[4] ?? p1.rows[p1.rows.length - 1];
    const p2 = lastP1
      ? await client.query<{ id: string; title: string; rank_score: number }>(
          "select id, title, rank_score from public.search_schedule_catalog($1, $2, $3, $4, $5, $6, $7, $8, $9)",
          ["active recall", 9, false, null, "all", "all", lastP1.rank_score, lastP1.id, 6]
        )
      : { rows: [] };
    const t2 = performance.now();

    console.log(
      `Live RPC 'active recall' page 1: ${p1.rows.length} rows (${(t1 - t0).toFixed(1)}ms) -> top: ${p1.rows[0]?.title}`
    );
    console.log(
      `Live RPC 'active recall' page 2 (keyset cursor): ${p2.rows.length} rows (${(t2 - t1).toFixed(1)}ms) -> first: ${p2.rows[0]?.title ?? "(end)"}`
    );

    // Check Indonesian priority queries live on PostgreSQL
    for (const q of ["persepuluhan", "literasi ai", "scamper", "badminton", "win-win"]) {
      const r = await client.query<{ id: string; title: string }>(
        "select id, title from public.search_schedule_catalog($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [q, 9, false, null, "all", "all", null, null, 3]
      );
      console.log(`Live RPC '${q}' (age 9): ${r.rows.length} hits -> ${r.rows[0]?.title ?? "NONE"}`);
    }

    // List all public tables created
    const tables = await client.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'
       order by table_name`
    );
    console.log("Public tables ready:", tables.rows.map((r) => r.table_name).join(", "));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration/Seed failed:", err);
  process.exit(1);
});
