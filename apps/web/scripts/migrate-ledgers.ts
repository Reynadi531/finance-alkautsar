/**
 * One-time upgrade for databases created before multiple ledgers existed. Run it before
 * `db:push`: it creates the first ledger and assigns every transaction to it, so push can
 * add the NOT NULL `ledger_id` column without touching data. Safe to re-run.
 *
 * Databases that were pushed while the short-lived Pembukuan Kecil/Besar split was in the
 * schema still have `book` columns. Those rows become two ledgers, and the columns go away.
 */
import { createDb } from "@keuangan-alkautsar/db";
import { sql } from "drizzle-orm";

const db = createDb({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function hasColumn(tx: Tx, table: string, column: string) {
  const { rows } = await tx.execute(
    sql`select 1 from information_schema.columns
        where table_schema = 'public' and table_name = ${table} and column_name = ${column}`,
  );
  return rows.length > 0;
}

async function addLedger(tx: Tx, name: string) {
  const id = crypto.randomUUID();
  await tx.execute(sql`insert into ledger (id, name) values (${id}, ${name})`);
  return id;
}

/** Categories are shared now, so ones that only differed by book need distinct names and codes. */
async function separateSmallBookCategories(tx: Tx) {
  await tx.execute(sql`
    update category small set name = small.name || ' (Pembukuan Kecil)'
    where small.book = 'kecil' and exists (
      select 1 from category big
      where big.book = 'besar' and big.kind = small.kind
        and lower(btrim(big.name)) = lower(btrim(small.name))
    )`);
  const { rows } = await tx.execute<{ id: string; kind: string }>(sql`
    select small.id, small.kind from category small
    where small.book = 'kecil' and exists (
      select 1 from category big
      where big.book = 'besar' and upper(btrim(big.code)) = upper(btrim(small.code))
    )
    order by small.code`);
  for (const row of rows) {
    const prefix = row.kind === "income" ? "PM" : "PK";
    await tx.execute(sql`
      update category set code = ${prefix} || '-' || (
        select lpad((coalesce(max(substring(upper(btrim(code)) from '[0-9]+$')::int), 0) + 1)::text, 3, '0')
        from category where upper(btrim(code)) ~ ${`^${prefix}-[0-9]{1,6}$`}
      ) where id = ${row.id}`);
  }
  return rows.length;
}

const report = await db.transaction(async (tx) => {
  const { rows: tables } = await tx.execute(
    sql`select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'ledger_transaction'`,
  );
  if (tables.length === 0) return "Empty database: run db:push, nothing to migrate.";
  if (await hasColumn(tx, "ledger_transaction", "ledger_id")) {
    return "Already migrated: ledger_transaction.ledger_id exists.";
  }

  await tx.execute(sql`
    create table if not exists ledger (
      id text primary key,
      name text not null,
      note text,
      archived_at timestamp,
      created_at timestamp not null default now(),
      updated_at timestamp not null default now()
    )`);
  await tx.execute(sql`alter table ledger_transaction add column ledger_id text`);

  const split = await hasColumn(tx, "ledger_transaction", "book");
  const smallRows = split
    ? (await tx.execute(sql`select 1 from ledger_transaction where book = 'kecil' limit 1`)).rows
    : [];

  let summary: string;
  if (smallRows.length > 0) {
    const big = await addLedger(tx, "Pembukuan Besar");
    const small = await addLedger(tx, "Pembukuan Kecil");
    await tx.execute(sql`
      update ledger_transaction
      set ledger_id = case when book = 'kecil' then ${small} else ${big} end`);
    summary = "Created ledgers Pembukuan Besar and Pembukuan Kecil from the old book column.";
  } else {
    const main = await addLedger(tx, "Kas Utama");
    await tx.execute(sql`update ledger_transaction set ledger_id = ${main}`);
    summary = "Created ledger Kas Utama and assigned every transaction to it.";
  }

  if (await hasColumn(tx, "category", "book")) {
    const recoded = await separateSmallBookCategories(tx);
    if (recoded > 0) summary += ` Gave ${recoded} categories a new code.`;
    await tx.execute(sql`alter table category drop column book`);
  }
  if (split) await tx.execute(sql`alter table ledger_transaction drop column book`);
  await tx.execute(sql`drop type if exists ledger_book`);

  await tx.execute(sql`alter table ledger_transaction alter column ledger_id set not null`);
  await tx.execute(sql`
    alter table ledger_transaction add constraint ledger_transaction_ledger_id_ledger_id_fkey
    foreign key (ledger_id) references ledger (id)`);
  return `${summary} Now run db:push.`;
});

console.log(report);
process.exit(0);
