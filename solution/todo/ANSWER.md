# Answer key: sample/todo/todo.c (spoilers)

The prompt is `prompts/easy-todo.md`. The program is a command-line todo list backed by SQLite (`todo.db`).

## Database schema (all of it is one string in `.rdata`, run at every start)

```sql
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tags (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  PRIMARY KEY (task_id, name));
CREATE INDEX IF NOT EXISTS idx_tasks_done ON tasks(done, priority);
```

Also: `PRAGMA foreign_keys = ON;` at start. Queries: `INSERT INTO tasks(title) VALUES('%s')`,
`SELECT id, title, done, priority FROM tasks ORDER BY done, priority DESC, id`, `UPDATE tasks SET done = 1 WHERE id = %s`,
`DELETE FROM tasks WHERE id = %s`, `INSERT OR IGNORE INTO tags(task_id, name) VALUES(%s, '%s')`.
Commands: `add <title>`, `list`, `done <id>`, `del <id>`, `tag <id> <tag>`.

## Bugs

1. **Stack buffer overflow in `cmd_add`**: `strcpy(buf, title)` with `char buf[64]` and no length check. A title of
   about 100+ bytes smashes the stack (the sample is built without a stack protector on Linux; on Windows it crashes too).
   Decompiled: `strcpy(local_50, param_1)` with `char local_50[64]`.
2. **SQL injection** in `add`, `done`, `del` and `tag`: user input is formatted into the SQL with `snprintf("... %s ...")`
   and run with `sqlite3_exec` instead of bound parameters (`sqlite3_prepare_v2` + `sqlite3_bind_*`, which only `list` uses,
   and `list` has no user input). Example: `todo done "1 OR 1=1"` marks every task done; `todo add "x'); DELETE FROM tasks; --"`
   runs a second statement because `sqlite3_exec` executes several.
3. Minor: the `SQL` buffers are fixed-size and `snprintf` truncates silently (a long title or tag gets cut mid-quote,
   which breaks the statement), and `done`/`del` report success even when no row matched.

## How a reverse engineer gets there

`strings` shows the schema and the format strings at once. `sqlite3_*` imports give the structure: `main` (the one that
calls `sqlite3_open`) dispatches with `strcmp` on "add", "list", "done", "del", "tag". `xrefs` on each SQL string finds
the command function, and its decompilation shows `strcpy` + `%s`.
