// Run with @electric-sql/pglite installed. Only an in-memory PostgreSQL instance is used.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function verify() {
  const db = new PGlite();
  const migration = fs.readFileSync('supabase/005_citizen_support.sql', 'utf8');
  const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
  try {
    await db.exec(`
      create schema auth;
      create function auth.uid() returns uuid language sql as
        $$ select current_setting('test.actor')::uuid $$;
      create type user_role_type as enum ('officer','field_worker','citizen');
      create function current_user_role() returns user_role_type language sql as
        $$ select current_setting('test.role')::public.user_role_type $$;
      create table reports(id uuid primary key, reported_by uuid, status text);
      create table activity_log(report_id uuid references reports(id), actor_id uuid, actor_role text, action text, created_at timestamptz);
      insert into reports values ('${id(1)}','${id(10)}','reported'), ('${id(2)}',null,'reported'), ('${id(3)}',null,'verified_closed');
      set test.actor = '${id(11)}';
      set test.role = 'citizen';
    `);
    await db.exec(migration);
    await db.exec(migration);
    const vote = (report,actor) => db.query(
      "insert into activity_log(report_id, actor_id, actor_role, action) values ($1,$2,'citizen','Citizen supported report')",
      [id(report),id(actor)]);
    await vote(1,11);
    await assert.rejects(vote(1,11), {code:'23505'});
    await vote(2,11);
    await assert.rejects(vote(1,12), {code:'42501'});
    await assert.rejects(vote(3,11), {code:'42501'});
    await db.exec("set test.actor = '"+id(10)+"'");
    await assert.rejects(vote(1,10), {code:'42501'});
    await db.exec("set test.actor = '"+id(12)+"'; set test.role = 'field_worker'");
    await assert.rejects(vote(1,12), {code:'42501'});
    await db.exec("set test.role = 'citizen'");
    await vote(1,12);
    assert.equal((await db.query('select * from activity_log')).rows.length,3);
    console.log('PostgreSQL support constraints passed');
  } finally { await db.close(); }
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
