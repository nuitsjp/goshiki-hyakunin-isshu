import { voices, voiceUrl, type Voice } from './voices'
import { useState, useTransition, type FormEvent } from 'react'
import { Check, CloudOff, LoaderCircle, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { Modal } from './Lobby'
import { avatars, type FamilyAction, type FamilyProps, type Player } from './familyTypes'
import s from './Family.module.css'

type Confirmation =
  | { kind: 'profile'; id: number; name: string; phrase: '削除' }
  | { kind: 'account'; phrase: 'アカウントを削除' }

function Status({
  status,
  retry,
  disabled,
}: {
  status: FamilyProps['status']
  retry: () => void
  disabled: boolean
}) {
  if (status === 'pending') {
    return (
      <p className={s.sync} role="status" aria-live="polite">
        <LoaderCircle className={s.spin} size={18} aria-hidden="true" />
        同期中…
      </p>
    )
  }
  if (status === 'offline') {
    return (
      <div className={`${s.sync} ${s.offline}`} role="status" aria-live="polite">
        <CloudOff size={18} aria-hidden="true" />
        <span>同期できません</span>
        <button type="button" className={s.retry} onClick={retry} disabled={disabled}>
          <RefreshCw size={16} aria-hidden="true" />
          再試行
        </button>
      </div>
    )
  }
  return (
    <p className={s.sync} role="status" aria-live="polite">
      <ShieldCheck size={18} aria-hidden="true" />
      同期済み
    </p>
  )
}

function PlayerButton({
  player,
  selected,
  disabled,
  select,
}: {
  player: Player
  selected: boolean
  disabled: boolean
  select: () => void
}) {
  return (
    <button
      type="button"
      className={s.player}
      aria-label={player.name}
      aria-pressed={selected}
      onClick={select}
      disabled={disabled}
    >
      <span className={s.avatar} aria-hidden="true">
        {avatars[player.avatar].icon}
      </span>
      <span className={s.playerName}>{player.name}</span>
      {selected ? (
        <span className={s.selected}>
          <Check size={16} aria-hidden="true" />
          選択中
        </span>
      ) : null}
    </button>
  )
}

function ConfirmationPanel({
  confirmation,
  cancel,
  submit,
}: {
  confirmation: Confirmation
  cancel: () => void
  submit: () => void
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState(false)
  const profile = confirmation.kind === 'profile'
  const title = profile ? 'プロフィールを削除しますか？' : 'アカウントを削除しますか？'
  const description = profile
    ? `${confirmation.name}のプロフィールと記録を削除します。この操作は元に戻せません。`
    : 'かるた日和のアカウントと家族全員の記録が消え、元に戻せません。Googleアカウントは削除されません。'
  return (
    <section className={s.confirmation} role="alertdialog" aria-labelledby="family-confirm-title">
      <h3 id="family-confirm-title">{title}</h3>
      <p>{description}</p>
      <label htmlFor="family-confirmation">「{confirmation.phrase}」と入力してください。</label>
      <input
        id="family-confirmation"
        aria-label="確認入力"
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value)
          setError(false)
        }}
        autoComplete="off"
      />
      {error ? (
        <p className={s.error} role="alert">
          「{confirmation.phrase}」と一致しません。
        </p>
      ) : null}
      <div className={s.confirmActions}>
        <button type="button" className="secondary" onClick={cancel}>
          やめる
        </button>
        <button
          type="button"
          className={s.danger}
          onClick={() => (value === confirmation.phrase ? submit() : setError(true))}
        >
          <Trash2 size={18} aria-hidden="true" />
          削除を実行
        </button>
      </div>
    </section>
  )
}

export function Family({ user, active, status, guest, close, act, voice, changeVoice }: FamilyProps) {
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState(0)
  const [formError, setFormError] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [importTarget, setImportTarget] = useState<number | null>(null)
  const [isPending, startTransition] = useTransition()
  const players = user?.players ?? []
  const hasGuestRecords = guest.games > 0 || guest.answers > 0
  const canDeleteOrSignOut = status === 'ready' && !isPending
  const selectedId = active?.id

  function run(action: FamilyAction) {
    setError('')
    startTransition(async () => {
      try {
        await act(action)
        close()
      } catch (reason) {
        setError(reason instanceof Error && reason.message ? reason.message : '処理に失敗しました。')
      }
    })
  }

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      setFormError('プロフィール名は1〜12文字で入力してください。')
      return
    }
    if (trimmed.length > 12) {
      setFormError('プロフィール名は12文字以内で入力してください。')
      return
    }
    setFormError('')
    run({ type: 'add', name: trimmed, avatar })
  }

  if (user && confirmation) {
    const cancel = () => setConfirmation(null)
    return (
      <Modal title="保護者の管理" close={close}>
        <ConfirmationPanel
          confirmation={confirmation}
          cancel={cancel}
          submit={() => {
            cancel()
            run(
              confirmation.kind === 'profile'
                ? { type: 'delete', id: confirmation.id }
                : { type: 'deleteAccount' },
            )
          }}
        />
      </Modal>
    )
  }

  return (
    <Modal title="おうちの設定" close={close}>
      <div className={s.panel}>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <section className={s.reader}>
          <label htmlFor="reader">読み手</label>
          <select id="reader" value={voice} onChange={(e) => changeVoice(e.target.value as Voice)}>
            {Object.entries(voices).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <p>この端末で使います。「村雨の」で試聴できます。</p>
          <audio key={voice} aria-label="読み手の試聴" controls preload="none" src={voiceUrl(voice, 56)}>
            <track kind="captions" src="/murasame.vtt" srcLang="ja" label="日本語" />
          </audio>
        </section>
        {user ? (
          <>
            {status === 'ready' && !active ? null : (
              <Status status={status} retry={() => run({ type: 'refresh' })} disabled={isPending} />
            )}
            {players.length > 0 ? (
              <section className={s.section} aria-labelledby="family-players-title">
                <h3 id="family-players-title">だれが遊ぶ？</h3>
                <p className={s.lead}>自分のアイコンを選ぶと、記録を分けて保存できます。</p>
                <ul className={s.players} aria-label="プロフィール一覧">
                  {players.map((player) => (
                    <li key={player.id}>
                      <PlayerButton
                        player={player}
                        selected={selectedId === player.id}
                        disabled={isPending}
                        select={() => run({ type: 'select', id: player.id })}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <details className={s.addDetails} open={players.length === 0}>
              <summary>プロフィールを追加</summary>
              <section className={s.section} aria-labelledby="family-add-title">
                <h3 id="family-add-title">プロフィールを作る</h3>
                <p className={s.hint}>実名は使わず、呼び名やニックネームにしましょう。</p>
                <form className={s.form} onSubmit={submitProfile}>
                  <label htmlFor="family-name">プロフィール名</label>
                  <input
                    id="family-name"
                    value={name}
                    maxLength={12}
                    onChange={(event) => {
                      setName(event.currentTarget.value)
                      if (formError) setFormError('')
                    }}
                    aria-invalid={formError ? true : undefined}
                    autoComplete="off"
                  />
                  <fieldset className={s.avatarPicker}>
                    <legend>アイコン</legend>
                    <div className={s.avatarChoices}>
                      {avatars.map((item, index) => (
                        <button
                          type="button"
                          key={item.name}
                          aria-label={item.name}
                          aria-pressed={avatar === index}
                          onClick={() => setAvatar(index)}
                          disabled={isPending}
                        >
                          <span aria-hidden="true">{item.icon}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {formError ? (
                    <p className={s.error} role="alert">
                      {formError}
                    </p>
                  ) : null}
                  <button type="submit" className="secondary" disabled={players.length >= 6 || isPending}>
                    プロフィールを作る
                  </button>
                </form>
                {players.length >= 6 ? <p className={s.hint}>プロフィールは6人まで作れます。</p> : null}
              </section>
            </details>

            {hasGuestRecords ? (
              <section className={`${s.section} ${s.migration}`} aria-labelledby="family-migration-title">
                <h3 id="family-migration-title">ゲストの記録</h3>
                <p>
                  この端末に{guest.games}試合・{guest.answers}問の記録があります。
                </p>
                {active ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setImportTarget(active.id)}
                    disabled={isPending}
                  >
                    {active.name}へ取り込む
                  </button>
                ) : (
                  <p className={s.hint}>先にプロフィールを選んでください。</p>
                )}
                {importTarget !== null && active?.id === importTarget ? (
                  <div className={s.confirmation} role="alertdialog" aria-labelledby="family-import-title">
                    <h3 id="family-import-title">取り込みの確認</h3>
                    <p>{active.name}に保存した分だけ、ゲストの記録から消えます。</p>
                    <div className={s.confirmActions}>
                      <button type="button" className="secondary" onClick={() => setImportTarget(null)}>
                        やめる
                      </button>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => run({ type: 'import', id: importTarget })}
                        disabled={isPending}
                      >
                        取り込む
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <details className={s.addDetails}>
              <summary>保護者の管理</summary>
              <div className={s.managementActions}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => run({ type: 'signout' })}
                  disabled={!canDeleteOrSignOut}
                >
                  ログアウト
                </button>
                <button
                  type="button"
                  className={s.subtleDanger}
                  onClick={() =>
                    active &&
                    setConfirmation({ kind: 'profile', id: active.id, name: active.name, phrase: '削除' })
                  }
                  disabled={!active || !canDeleteOrSignOut}
                >
                  <Trash2 size={17} aria-hidden="true" />
                  プロフィールを削除
                </button>
                <button
                  type="button"
                  className={s.subtleDanger}
                  onClick={() => setConfirmation({ kind: 'account', phrase: 'アカウントを削除' })}
                  disabled={!canDeleteOrSignOut}
                >
                  <Trash2 size={17} aria-hidden="true" />
                  アカウントを削除
                </button>
              </div>
            </details>
            {active && (
              <button
                type="button"
                className={s.signout}
                onClick={() => run({ type: 'guest' })}
                disabled={isPending}
              >
                ゲストに切り替える
              </button>
            )}
          </>
        ) : (
          <section className={s.login} aria-labelledby="family-login-title">
            <h3 id="family-login-title">保護者のログイン</h3>
            <p className={s.lead}>
              保護者のGoogleアカウントでログインすると、家族のプロフィールと記録を端末間で同期できます。
            </p>
            {hasGuestRecords ? (
              <p className={s.guest}>{`ゲストの記録　${guest.games}試合・${guest.answers}問`}</p>
            ) : null}
            <button
              type="button"
              className="primary"
              onClick={() => run({ type: 'login' })}
              disabled={isPending}
            >
              Googleでログイン
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => run({ type: 'guest' })}
              disabled={isPending}
            >
              このままゲストで遊ぶ
            </button>
            <p className={s.hint}>ログインしなくても、この端末に記録を保存して遊べます。</p>
            <a href="/about.html">プライバシーについて</a>
          </section>
        )}
      </div>
    </Modal>
  )
}
