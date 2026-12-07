/* todo.c - EASY demo target #2 for the reverse-engineering talk (educational, benign).
 * A tiny todo list that keeps its data in a SQLite database (./todo.db).
 *
 *   todo add <title>        add a task
 *   todo list               show all tasks
 *   todo done <id>          mark a task as done
 *   todo del <id>           delete a task
 *   todo tag <id> <tag>     attach a tag to a task
 *
 * Why it is a good first target: it is not stripped of its imports (every sqlite3_* call is visible), the SQL is plain
 * text inside the binary, and the code is short. What to find: the database schema and the bugs.
 *
 * Build: make todo  (Windows: clang + the SDK's winsqlite3.lib; elsewhere: cc + libsqlite3)
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <winsqlite/winsqlite3.h>
#else
#include <sqlite3.h>
#endif

#define DB_FILE "todo.db"

static const char SCHEMA[] =
    "CREATE TABLE IF NOT EXISTS tasks ("
    " id INTEGER PRIMARY KEY AUTOINCREMENT,"
    " title TEXT NOT NULL,"
    " done INTEGER NOT NULL DEFAULT 0,"
    " priority INTEGER NOT NULL DEFAULT 1,"
    " created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);"
    "CREATE TABLE IF NOT EXISTS tags ("
    " task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,"
    " name TEXT NOT NULL,"
    " PRIMARY KEY (task_id, name));"
    "CREATE INDEX IF NOT EXISTS idx_tasks_done ON tasks(done, priority);";

static sqlite3 *db;

static int run(const char *sql) {
    char *err = NULL;
    if (sqlite3_exec(db, sql, NULL, NULL, &err) != SQLITE_OK) {
        fprintf(stderr, "sql error: %s\n", err);
        sqlite3_free(err);
        return 1;
    }
    return 0;
}

static int cmd_add(const char *title) {
    char buf[64];
    char sql[256];
    strcpy(buf, title);
    snprintf(sql, sizeof sql, "INSERT INTO tasks(title) VALUES('%s');", buf);
    if (run(sql)) return 1;
    printf("added task %lld\n", (long long)sqlite3_last_insert_rowid(db));
    return 0;
}

static int cmd_list(void) {
    sqlite3_stmt *st;
    if (sqlite3_prepare_v2(db, "SELECT id, title, done, priority FROM tasks ORDER BY done, priority DESC, id;", -1, &st,
                           NULL) != SQLITE_OK) {
        fprintf(stderr, "sql error: %s\n", sqlite3_errmsg(db));
        return 1;
    }
    int n = 0;
    while (sqlite3_step(st) == SQLITE_ROW) {
        printf("[%c] %d  %s  (priority %d)\n", sqlite3_column_int(st, 2) ? 'x' : ' ', sqlite3_column_int(st, 0),
               (const char *)sqlite3_column_text(st, 1), sqlite3_column_int(st, 3));
        n++;
    }
    sqlite3_finalize(st);
    printf("%d task(s)\n", n);
    return 0;
}

static int cmd_done(const char *id) {
    char sql[128];
    snprintf(sql, sizeof sql, "UPDATE tasks SET done = 1 WHERE id = %s;", id);
    return run(sql);
}

static int cmd_del(const char *id) {
    char sql[128];
    snprintf(sql, sizeof sql, "DELETE FROM tasks WHERE id = %s;", id);
    return run(sql);
}

static int cmd_tag(const char *id, const char *tag) {
    char sql[160];
    snprintf(sql, sizeof sql, "INSERT OR IGNORE INTO tags(task_id, name) VALUES(%s, '%s');", id, tag);
    return run(sql);
}

static int usage(void) {
    fputs("usage: todo add <title> | list | done <id> | del <id> | tag <id> <tag>\n", stderr);
    return 2;
}

int main(int argc, char **argv) {
    if (argc < 2) return usage();
    if (sqlite3_open(DB_FILE, &db) != SQLITE_OK) {
        fprintf(stderr, "cannot open %s: %s\n", DB_FILE, sqlite3_errmsg(db));
        return 1;
    }
    if (run("PRAGMA foreign_keys = ON;") || run(SCHEMA)) return 1;

    int rc;
    if (!strcmp(argv[1], "add") && argc == 3) rc = cmd_add(argv[2]);
    else if (!strcmp(argv[1], "list") && argc == 2) rc = cmd_list();
    else if (!strcmp(argv[1], "done") && argc == 3) rc = cmd_done(argv[2]);
    else if (!strcmp(argv[1], "del") && argc == 3) rc = cmd_del(argv[2]);
    else if (!strcmp(argv[1], "tag") && argc == 4) rc = cmd_tag(argv[2], argv[3]);
    else rc = usage();

    sqlite3_close(db);
    return rc;
}
