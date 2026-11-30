import { useEffect, useState } from 'react'
import { ChevronDown, FileSpreadsheet, Lock, MessageSquareText, RefreshCw } from 'lucide-react'
import { Badge, CardHeading } from './components'
import { apiDownload, workspaceRequest } from './api'
import type { Course } from './data'
import './PeerEvaluations.css'

type Round = { id: number; title: string; createdAt: string; active: boolean }
type Evaluation = { label: string; scores: number[]; average: number; comment: string }
type Member = { name: string; courseId: string; received: number; expected: number | null; scores: number[]; overall: number | null; comments: number; evaluations: Evaluation[] }
type Team = { name: string; members: Member[]; roster: number; commentsVisible: boolean; evaluators: number; average: number | null }
type Summary = { rounds: Round[]; round: number | null; teams: Team[] }
const marks = ['①', '②', '③', '④']
const indicators = ['과업 완수', '협업·소통', '책임·약속', '팀 기여']
const sorts = { name: '이름 순', high: '종합 높은 순', low: '종합 낮은 순' } as const
const fewer = 3
const message = (error: unknown) => error instanceof Error ? error.message : '동료평가 결과를 불러오지 못했습니다.'
const tone = (value: number) => value >= 4 ? 'high' : value >= 3 ? 'mid' : 'low'

function Meter({ value, label }: { value: number; label: string }) {
  return <span className={`peer-meter ${tone(value)}`} title={`${label} ${value.toFixed(2)}점`}><span><i style={{ width: `${value / 5 * 100}%` }} /></span><b>{value.toFixed(1)}</b></span>
}

export default function PeerEvaluations({ workspaceId, courses }: { workspaceId: string; courses: Course[] }) {
  const [summary, setSummary] = useState<Summary | null>(null), [round, setRound] = useState('')
  const [team, setTeam] = useState(''), [courseId, setCourseId] = useState(''), [sort, setSort] = useState<keyof typeof sorts>('name')
  const [open, setOpen] = useState<Set<string>>(new Set()), [error, setError] = useState(''), [busy, setBusy] = useState(false), [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    workspaceRequest(workspaceId, `peer-evaluations${round ? `?round=${round}` : ''}`, { signal: controller.signal })
      .then((next: Summary) => { setSummary(next); setError('') })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)) })
    return () => controller.abort()
  }, [workspaceId, round, reload])
  async function download() {
    if (busy || !summary?.round) return
    setBusy(true); setError('')
    try {
      const blob = await apiDownload(`workspaces/${encodeURIComponent(workspaceId)}/peer-evaluations/export?round=${summary.round}`)
      const current = summary.rounds.find(r => r.id === summary.round)
      const url = URL.createObjectURL(blob), link = document.createElement('a')
      link.href = url; link.download = `동료평가_${current?.title || summary.round}.xlsx`
      document.body.append(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (failure) { setError(message(failure)) } finally { setBusy(false) }
  }
  function toggle(key: string) { setOpen(previous => { const next = new Set(previous); if (!next.delete(key)) next.add(key); return next }) }
  if (!summary) return error ? <p role="alert" className="inline-note error-note">{error}</p> : <p className="muted peer-loading">동료평가 결과를 불러오는 중…</p>
  const current = summary.rounds.find(r => r.id === summary.round)
  if (!current) return <section className="panel peer-empty"><Lock size={28} /><h2>아직 진행한 동료평가가 없습니다</h2><p>Discord 과제 대시보드의 <strong>비밀평가 게시</strong>로 회차를 시작하면, 수강생이 제출한 평가가 팀별로 이곳에 모입니다.</p></section>
  const order = (a: Member, b: Member) => sort === 'name' || a.overall === b.overall ? a.name.localeCompare(b.name, 'ko') : a.overall === null ? 1 : b.overall === null ? -1 : sort === 'high' ? b.overall - a.overall : a.overall - b.overall
  const teams = summary.teams.filter(t => !team || t.name === team)
    .map(t => ({ ...t, members: t.members.filter(m => !courseId || m.courseId === courseId).sort(order) })).filter(t => t.members.length)
  const members = teams.flatMap(t => t.members), scored = members.filter(m => m.overall !== null)
  const average = scored.length ? scored.reduce((sum, m) => sum + m.overall!, 0) / scored.length : 0
  const evaluators = teams.reduce((sum, t) => sum + t.evaluators, 0), roster = teams.reduce((sum, t) => sum + t.roster, 0)
  const keys = teams.flatMap(t => t.members.filter(m => m.received).map(m => `${t.name}:${m.name}`)), allOpen = keys.length > 0 && keys.every(k => open.has(k))
  return <div className="peer-evaluations">
    <div className="operations-toolbar peer-toolbar">
      <div className="peer-filters">
        <select className="select-control" aria-label="동료평가 회차" value={summary.round ?? ''} onChange={e => { setRound(e.target.value); setOpen(new Set()) }}>{summary.rounds.map(r => <option key={r.id} value={r.id}>{r.title} · {r.active ? '진행 중' : '마감'}</option>)}</select>
        {courses.length > 1 && <select className="select-control" aria-label="과정 필터" value={courseId} onChange={e => setCourseId(e.target.value)}><option value="">전체 과정</option>{courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select>}
        <select className="select-control" aria-label="팀 필터" value={team} onChange={e => setTeam(e.target.value)}><option value="">전체 팀</option>{summary.teams.map(t => <option key={t.name}>{t.name}</option>)}</select>
        <select className="select-control" aria-label="팀 안 정렬" value={sort} onChange={e => setSort(e.target.value as keyof typeof sorts)}>{Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </div>
      <div className="flex gap-2"><button className="button secondary" disabled={!keys.length} onClick={() => setOpen(allOpen ? new Set() : new Set(keys))}>{allOpen ? '평가 내용 모두 접기' : '평가 내용 모두 펼치기'}</button><button className="button secondary" onClick={() => setReload(n => n + 1)}><RefreshCw size={15} />새로고침</button><button className="button primary" disabled={busy || !members.some(m => m.received)} onClick={() => void download()}><FileSpreadsheet size={15} />{busy ? '내려받는 중…' : '엑셀 다운로드'}</button></div>
    </div>
    {error && <p role="alert" className="inline-note error-note">{error}</p>}
    <div className="score-summary peer-stats">
      <div><span>{current.title} · {current.active ? '진행 중' : '마감'}</span><strong>{teams.length}<small>개 팀</small></strong></div>
      <div><span>평가 참여</span><strong>{evaluators}<small> / {roster || '—'}명</small></strong></div>
      <div><span>종합 평균</span><strong>{scored.length ? average.toFixed(2) : '—'}<small> / 5</small></strong></div>
      <div className={members.some(m => m.received < fewer) ? 'peer-stat-warn' : ''}><span>표본 적음 · 미평가 (받은 평가 {fewer}건 미만)</span><strong>{members.filter(m => m.received < fewer).length}<small>명</small></strong></div>
    </div>
    <p className="peer-guide"><Lock size={13} />평가자는 공개하지 않습니다. 대상자를 펼치면 받은 평가가 <strong>익명 평가 1, 2…</strong>로 한 건씩 나오고, 각 평가의 지표별 점수와 함께 남긴 코멘트를 볼 수 있습니다. 번호는 점수 순서이며 제출 순서가 아닙니다. 코멘트는 관리자와 해당 팀 담당 멘토만 볼 수 있습니다.</p>
    {teams.map(t => <section className="panel peer-team" key={t.name}>
      <CardHeading title={t.name} subtitle={`팀원 ${t.roster}명 · 평가 참여 ${t.evaluators}/${t.roster}명 · ${t.commentsVisible ? `코멘트 ${t.members.reduce((sum, m) => sum + m.comments, 0)}건` : '코멘트 비공개 (관리자·담당 멘토만 열람)'}`}>{t.average !== null ? <strong className={`peer-team-average ${tone(t.average)}`}>팀 평균 {t.average.toFixed(2)}</strong> : <Badge tone="neutral">평가 없음</Badge>}</CardHeading>
      <div className="table-scroll"><table className="peer-table">
        <thead><tr><th>대상자</th><th>받은 평가</th>{indicators.map((name, i) => <th key={name}>{marks[i]} {name}</th>)}<th>종합</th><th>평가 내용</th></tr></thead>
        <tbody>{t.members.map(m => <MemberRow key={m.name} member={m} commentsVisible={t.commentsVisible} open={open.has(`${t.name}:${m.name}`)} toggle={() => toggle(`${t.name}:${m.name}`)} />)}</tbody>
      </table></div>
    </section>)}
    {!teams.length && <section className="panel"><p className="peer-none">선택한 조건에 맞는 결과가 없습니다.</p></section>}
  </div>
}

function MemberRow({ member, commentsVisible, open, toggle }: { member: Member; commentsVisible: boolean; open: boolean; toggle: () => void }) {
  return <>
    <tr className={open ? 'peer-open' : ''}>
      <td><strong>{member.name}</strong></td>
      <td><span className="peer-received">{member.received}{member.expected !== null && <small> / {member.expected}</small>}</span>{member.received === 0 ? <Badge tone="neutral">미평가</Badge> : member.received < fewer && <Badge tone="orange">표본 적음</Badge>}</td>
      {member.overall === null ? indicators.map(i => <td key={i}><span className="muted">—</span></td>) : member.scores.map((value, i) => <td key={i}><Meter value={value} label={indicators[i]} /></td>)}
      <td>{member.overall === null ? <span className="muted">—</span> : <strong className={`peer-overall ${tone(member.overall)}`}>{member.overall.toFixed(2)}</strong>}</td>
      <td>{member.received ? <button className="text-button peer-toggle" aria-expanded={open} onClick={toggle}>평가 {member.received}건{commentsVisible && ` · 코멘트 ${member.comments}건`} <ChevronDown size={13} /></button> : <span className="muted">받은 평가 없음</span>}</td>
    </tr>
    {open && <tr className="peer-detail"><td colSpan={8}><ol>{member.evaluations.map(e => <li key={e.label}>
      <div className="peer-detail-head"><strong>{e.label}</strong><span className="peer-chips">{e.scores.map((score, i) => <span key={i} className={`peer-chip ${tone(score)}`} title={indicators[i]}>{marks[i]} {indicators[i]} <b>{score}</b></span>)}</span><span className="peer-detail-average">평균 {e.average.toFixed(2)}</span></div>
      {commentsVisible && (e.comment ? <p className="peer-comment"><MessageSquareText size={13} />{e.comment}</p> : <p className="peer-comment muted">코멘트 없음</p>)}
    </li>)}</ol></td></tr>}
  </>
}
