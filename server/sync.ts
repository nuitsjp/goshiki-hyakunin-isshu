import { colors } from '../src/game'
import { unpack } from '../src/packed'
import { bytes, uploadLimit, type Setting, type SyncReply, type SyncRequest } from '../src/syncTypes'

const pageSize = 64
const owned = 'SELECT id FROM players WHERE id=?1 AND owner=?2'

// 同じトランザクションの中ですべての読み書きをログイン中の家族に限定する。
export async function sync(db: D1Database, owner: string, player: number, body: SyncRequest | null) {
  if (!body || !Number.isSafeInteger(body.after) || body.after < 0) throw new RangeError()
  const { blocks = [], levels = [] } = body
  if (!Array.isArray(blocks) || blocks.length > uploadLimit) throw new RangeError()
  if (!Array.isArray(levels) || levels.length > colors.length) throw new RangeError()
  const statements = [db.prepare(owned).bind(player, owner)]
  for (const block of blocks) {
    if (typeof block?.key !== 'string' || !/^[a-f0-9]{32}$/.test(block.key)) throw new RangeError()
    const data = bytes(block.data)
    // 全組を復号して検証してから、一括で確定する。
    unpack(data)
    statements.push(
      db
        .prepare(
          'INSERT INTO history(player,nonce,data) SELECT id,?3,?4 FROM players WHERE id=?1 AND owner=?2 ON CONFLICT(player,nonce) DO NOTHING',
        )
        .bind(player, owner, bytes(block.key), data),
    )
  }
  for (const change of levels) {
    if (
      !change ||
      !colors.includes(change.color) ||
      !Number.isSafeInteger(change.at) ||
      change.at < 0 ||
      change.at > Date.now() + 86400000 ||
      (change.level !== null && (!Number.isInteger(change.level) || change.level < 1 || change.level > 100))
    ) {
      throw new RangeError()
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO levels(player,color,level,at)
       SELECT id,?3,?4,?5 FROM players WHERE id=?1 AND owner=?2
       ON CONFLICT(player,color) DO UPDATE SET level=excluded.level,at=excluded.at
       WHERE excluded.at > levels.at`,
        )
        .bind(player, owner, change.color, change.level, change.at),
    )
  }
  // SQLite で BLOB を16進数に変換し、リクエストごとに過去の対戦を復号する処理を省く。
  statements.push(
    db
      .prepare(`SELECT seq,lower(hex(nonce)) AS key,hex(data) AS data FROM history
                WHERE player=(${owned}) AND seq>?3 ORDER BY seq LIMIT ?4`)
      .bind(player, owner, body.after, pageSize + 1),
    db.prepare(`SELECT color,level,at FROM levels WHERE player=(${owned})`).bind(player, owner),
  )
  const results = await db.batch(statements)
  if (!results[0].results.length) return new Response(null, { status: 404 })
  const rows = results[results.length - 2].results as SyncReply['blocks']
  return Response.json({
    blocks: rows.slice(0, pageSize),
    levels: results[results.length - 1].results as Setting[],
    more: rows.length > pageSize,
  } satisfies SyncReply)
}
