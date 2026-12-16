/* todo_secure.c - the fixed version of todo.c, shown on the "secure version" slide.
 * Same commands and database. Two rules remove both bugs:
 *   1. never build SQL text from user input: prepare the statement and bind the values;
 *   2. never copy input into a fixed buffer: hand SQLite the original string.
 *
 * Build (Windows): clang -o todo_secure.exe todo_secure.c -lwinsqlite3
 * Build (Linux):   cc -o todo_secure todo_secure.c -lsqlite3
 */
#include <errno.h>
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

/* Runs a prepared statement once and frees it. */
static int finish(sqlite3_stmt *st) {
    int rc = sqlite3_step(st);
    sqlite3_finalize(st);
    if (rc != SQLITE_DONE) {
        fprintf(stderr, "sql error: %s\n", sqlite3_errmsg(db));
        return 1;
    }
    return 0;
}

static sqlite3_stmt *prepare(const char *sql) {
    sqlite3_stmt *st = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &st, NULL) != SQLITE_OK) {
        fprintf(stderr, "sql error: %s\n", sqlite3_errmsg(db));
    }
    return st;
}

/* An id is a whole positive number and nothing else. */
static int parse_id(const char *text, sqlite3_int64 *id) {
    char *end = NULL;
    errno = 0;
    long long n = strtoll(text, &end, 10);
    if (errno || end == text || *end != '\0' || n <= 0) {
        fprintf(stderr, "bad id: %s\n", text);
        return 0;
    }
    *id = n;
    return 1;
}

static int cmd_add(const char *title) {
    sqlite3_stmt *st = prepare("INSERT INTO tasks(title) VALUES(?);");
    if (!st) return 1;
    sqlite3_bind_text(st, 1, title, -1, SQLITE_TRANSIENT);
    if (finish(st)) return 1;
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

/* "done" and "del": one statement with the id as its only value. */
static int with_id(const char *sql, const char *text) {
    sqlite3_int64 id;
    if (!parse_id(text, &id)) return 2;
    sqlite3_stmt *st = prepare(sql);
    if (!st) return 1;
    sqlite3_bind_int64(st, 1, id);
    return finish(st);
}

static int cmd_done(const char *id) { return with_id("UPDATE tasks SET done = 1 WHERE id = ?;", id); }

static int cmd_del(const char *id) { return with_id("DELETE FROM tasks WHERE id = ?;", id); }

static int cmd_tag(const char *text, const char *tag) {
    sqlite3_int64 id;
    if (!parse_id(text, &id)) return 2;
    sqlite3_stmt *st = prepare("INSERT OR IGNORE INTO tags(task_id, name) VALUES(?, ?);");
    if (!st) return 1;
    sqlite3_bind_int64(st, 1, id);
    sqlite3_bind_text(st, 2, tag, -1, SQLITE_TRANSIENT);
    return finish(st);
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
