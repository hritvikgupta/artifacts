/**
 * pi's connection to folio.db: AgentRun's run journals (journal-storage.ts, RunStorage) read and write their tables
 * (schema.ts, pi_*) through it, one partition per Agent run (Journal.ts).
 *
 * A connection of its own, beside the server's (db.ts), on the same file and the same SQLite library (better-sqlite3):
 * a pi commit is a transaction that awaits between its statements, and on the server's connection the server's own writes
 * made meanwhile would land inside it. Two copies of SQLite in one process on one file would break each other's locks
 * (SQLite's "multiple copies of SQLite linked into the same application"), so it is not node:sqlite.
 *
 * Every call on it runs in the order it was asked, one at a time: a transaction holds the connection from its BEGIN to
 * its COMMIT or ROLLBACK, and a read asked meanwhile runs after it (as chord's node:sqlite adapter queues them). A commit
 * takes the writer's lock at once (BEGIN IMMEDIATE); a read transaction (`read`) reads one snapshot and takes none.
 */
import path from 'node:path'
import Database from 'better-sqlite3'
import { DATA_DIR } from '../../../db.ts'
import type { JournalConnection as Connection, SqliteExecutor } from './journal-storage.ts'
import { PI_DDL } from './schema.ts'

type Value = null | number | bigint | string | Uint8Array

/** Prepared statements kept by SQL text, the most recently used first out of the way of eviction (chord's 256). */
const STATEMENT_CACHE_LIMIT = 256

export class JournalConnection implements Connection {
  private static opened: JournalConnection | undefined

  /** pi's connection, opened (and its tables made) at first use. */
  static shared(): JournalConnection {
    return (JournalConnection.opened ??= new JournalConnection())
  }

  private readonly sqlite: Database.Database
  private readonly statements = new Map<string, Database.Statement>()
  /** The last call asked: each call waits for the one before it to settle. */
  private tail: Promise<unknown> = Promise.resolve()
  /** Reads outside a transaction. */
  private readonly reads: SqliteExecutor

  private constructor() {
    this.sqlite = new Database(path.join(DATA_DIR, 'folio.db'), { timeout: 5_000 })
    this.sqlite.pragma('journal_mode = WAL')
    this.sqlite.exec(PI_DDL.join(';\n'))
    this.reads = this.executor(() => true)
  }

  get<R extends object>(sql: string, ...params: Value[]): Promise<R | undefined> {
    return this.inOrder(() => this.reads.get<R>(sql, ...params))
  }

  all<R extends object>(sql: string, ...params: Value[]): Promise<R[]> {
    return this.inOrder(() => this.reads.all<R>(sql, ...params))
  }

  transaction<R>(work: (tx: SqliteExecutor) => Promise<R>, options?: { read?: boolean }): Promise<R> {
    return this.inOrder(async () => {
      this.sqlite.exec(options?.read ? 'BEGIN' : 'BEGIN IMMEDIATE')
      const scope = { active: true }
      try {
        const result = await work(this.executor(() => scope.active))
        scope.active = false
        this.sqlite.exec('COMMIT')
        return result
      } catch (error) {
        scope.active = false
        try {
          this.sqlite.exec('ROLLBACK')
        } catch (rollback) {
          throw new AggregateError([error, rollback], 'SQLite transaction failed and rollback failed')
        }
        throw error
      }
    })
  }

  /** A statement for `sql`, prepared once and kept while it is used. */
  private statement(sql: string): Database.Statement {
    let s = this.statements.get(sql)
    if (s) {
      this.statements.delete(sql)
      this.statements.set(sql, s)
      return s
    }
    s = this.sqlite.prepare(sql)
    this.statements.set(sql, s)
    if (this.statements.size > STATEMENT_CACHE_LIMIT) this.statements.delete(this.statements.keys().next().value!)
    return s
  }

  /** Statements run while `live` holds (a transaction's, until it ends). */
  private executor(live: () => boolean): SqliteExecutor {
    const step = <R>(work: () => R): Promise<R> => {
      if (!live()) return Promise.reject(new Error('SQLite transaction handle is no longer active'))
      try {
        return Promise.resolve(work())
      } catch (error) {
        return Promise.reject(error)
      }
    }
    return {
      run: (sql, ...params: Value[]) => step(() => void this.statement(sql).run(...params)),
      runCounted: (sql, ...params: Value[]) => step(() => this.statement(sql).run(...params).changes),
      get: <R extends object>(sql: string, ...params: Value[]) => step(() => this.statement(sql).get(...params) as R | undefined),
      all: <R extends object>(sql: string, ...params: Value[]) => step(() => this.statement(sql).all(...params) as R[]),
    }
  }

  /** Runs `work` after every call asked before it has settled. */
  private inOrder<R>(work: () => R | Promise<R>): Promise<R> {
    const done = this.tail.then(work)
    this.tail = done.then(
      () => undefined,
      () => undefined,
    )
    return done
  }
}
