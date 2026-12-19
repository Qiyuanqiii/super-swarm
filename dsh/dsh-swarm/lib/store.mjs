import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'
import {check, key} from './validation.mjs'

export function dataFile() {
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh')
  return path.join(home, 'storages', 'dsh-swarm', 'boards.sqlite')
}

export class Store {
  constructor(filename = dataFile()) {
    mkdirSync(path.dirname(filename), {recursive:true, mode:0o700})
    this.db = new DatabaseSync(filename)
    this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        root TEXT NOT NULL,
        state TEXT NOT NULL,
        updated INTEGER NOT NULL,
        doc TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS board_root ON boards(root,updated DESC);
      CREATE TABLE IF NOT EXISTS posts (
        board TEXT REFERENCES boards(id) ON DELETE CASCADE,
        seq INTEGER,
        entry TEXT NOT NULL,
        PRIMARY KEY(board,seq)
      ) WITHOUT ROWID;
    `)
  }

  transaction(edit, fn) {
    this.db.exec(edit ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  get(id) {
    check(typeof id === 'string' && /^sw_[0-9a-f]{16}$/.test(id), 'Use the run ID returned by start')
    const row = this.db.prepare('SELECT doc FROM boards WHERE id = ?').get(id)
    check(row, 'Unknown swarm')
    return JSON.parse(row.doc)
  }

  find(root, activeOnly = false) {
    // Every open board still reserves its files. Only bound the closed history.
    const dir = key(root)
    const rows = this.db.prepare(`SELECT doc FROM boards WHERE root=? AND state IN ('running','paused')
      ORDER BY updated DESC, rowid DESC`).all(dir)
    if (!activeOnly) rows.push(...this.db.prepare(`SELECT doc FROM boards WHERE root=? AND state IN ('finished','stopped')
      ORDER BY updated DESC, rowid DESC LIMIT 30`).all(dir))
    return rows.map(row => JSON.parse(row.doc))
  }

  // Apply membership checks before the limit so other sessions can't crowd out this one.
  forSession(actor, root) {
    const sql = `SELECT doc FROM boards WHERE ${root ? 'root = ? AND' : ''}
      (json_extract(doc,'$.owner') = ? OR EXISTS (
        SELECT 1 FROM json_each(doc,'$.members') AS m
        WHERE json_extract(m.value,'$.thread') = ? AND json_extract(m.value,'$.state') != 'retired'
      ))`
    const params = root ? [key(root),actor,actor] : [actor,actor]
    const rows = this.db.prepare(sql + " AND state IN ('running','paused') ORDER BY updated DESC, rowid DESC").all(...params)
    rows.push(...this.db.prepare(sql + " AND state IN ('finished','stopped') ORDER BY updated DESC, rowid DESC LIMIT 30").all(...params))
    return rows.map(row => JSON.parse(row.doc))
  }

  save(board, entries) {
    this.db.prepare(`INSERT INTO boards VALUES(?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET doc=excluded.doc,state=excluded.state,updated=excluded.updated`)
      .run(board.id, key(board.workspace), board.state, board.updated, JSON.stringify(board))
    const add = this.db.prepare('INSERT INTO posts VALUES(?,?,?)')
    for (const item of entries) add.run(board.id, item.seq, JSON.stringify(item))
  }

  history(id, after, limit) {
    return this.db.prepare('SELECT entry FROM posts WHERE board=? AND seq>? ORDER BY seq LIMIT ?')
      .all(id, after, limit).map(row => JSON.parse(row.entry))
  }

  close() { this.db.close() }
}
