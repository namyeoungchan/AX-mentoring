// Local-only preview data for the 성적 관리 → 동료평가 screen. Re-running replaces the preview workspace's data.
import { randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { createStore } from '../server/store.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
config({ path: resolve(root, '.env'), quiet: true })
if (process.env.DATABASE_URL || process.env.NODE_ENV === 'production') {
  console.error('미리보기 데이터는 로컬 SQLite 개발 환경에서만 만들 수 있습니다.')
  process.exit(1)
}
const dbPath = resolve(root, process.env.BOT_DB_PATH || '../data/mentoring.db')
const workspaceId = 'peer-preview', workspaceName = '동료평가 미리보기'
const derive = promisify(scrypt)
const hash = async value => { const salt = randomBytes(16).toString('hex'); return `scrypt$${salt}$${(await derive(value, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })).toString('hex')}` }

const main = new DatabaseSync(dbPath)
main.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;')
if (!main.prepare("SELECT 1 FROM sqlite_master WHERE name='lms_workspaces'").get()) {
  console.error('먼저 npm run dev로 서버를 한 번 실행해 로컬 DB를 만드세요.')
  process.exit(1)
}
main.prepare('INSERT OR IGNORE INTO lms_workspaces(id,name,description,source_id,created_at) VALUES(?,?,?,?,?)').run(workspaceId, workspaceName, '로컬 화면 점검용 샘플 데이터', workspaceId, Date.now())
const store = await createStore(join(dirname(dbPath), `${basename(dbPath)}.workspaces`, `${workspaceId}.db`), { workspaceId, defaultName: workspaceName })
const db = store.db

const course = { id: 'preview-course', title: 'AX 실무 프로젝트 1기', category: '프로젝트', description: '동료평가 미리보기용 과정', progress: 60, learners: 12, weeks: '8주', mentor: '', theme: 'green', status: '진행 중', code: 'AXP', cohort: '1기', startDate: '2026-10-01', endDate: '2026-12-31' }
const teams = ['1팀', '2팀', '3팀'].map((name, i) => ({ id: `preview-team-${i + 1}`, name, code: `T${i + 1}`, courseId: course.id, mentorId: '' }))
const names = [['김서연', '이도윤', '박하준', '최지우'], ['정민준', '강서준', '조예린', '윤시우'], ['장하은', '임지호', '한유나', '오태윤']]
const learners = names.flatMap((group, t) => group.map((name, i) => ({ id: `preview-learner-${t + 1}-${i + 1}`, name, email: '', courseId: course.id, team: teams[t].name, discordId: `9000000000000${t + 1}0${i + 1}0`, status: '정상', progress: 50, color: 'sage' })))
const put = (kind, row) => db.prepare('INSERT INTO lms_records(kind,id,data) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data').run(kind, row.id, JSON.stringify(row))
db.exec('BEGIN IMMEDIATE')
put('settings', { id: 'workspace', name: workspaceName, reminders: false, onboarding: false, qa: false })
put('courses', course)
for (const team of teams) put('teams', team)
for (const learner of learners) put('learners', learner)

// Seeded random so every run produces the same screen.
let seed = 20261130
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
const clamp = value => Math.min(5, Math.max(1, Math.round(value)))
const base = new Map(learners.map((l, i) => [l.discordId, [4.6, 3.2, 4.1, 2.4, 3.8, 4.4, 3.0, 4.8, 3.5, 2.8, 4.2, 3.9][i]]))
const remarks = ['맡은 기능을 기한 안에 끝내고 데모까지 챙겨 줬어요.', '회의 때 진행 상황을 먼저 공유해 줘서 일정 잡기가 수월했습니다.', '리뷰 요청에 답이 늦을 때가 있어 아쉬웠어요.', '막힌 문제를 같이 풀어 주는 등 팀 분위기를 끌어올렸습니다.', '마감 직전에 몰아서 하는 편이라 중간 공유가 있으면 좋겠어요.', 'PRD 정리를 거의 혼자 맡아 줘서 큰 도움이 됐습니다.', '연락이 잘 닿지 않아 일정이 밀린 적이 있습니다.', '']
db.exec('DELETE FROM peer_evaluations; DELETE FROM peer_eval_rounds;')
const round = (title, active, createdAt) => Number(db.prepare('INSERT INTO peer_eval_rounds(title,created_at,is_active) VALUES(?,?,?)').run(title, createdAt, active ? 1 : 0).lastInsertRowid)
const evaluate = (roundId, take) => {
  for (const team of teams) {
    const members = learners.filter(l => l.team === team.name)
    for (const evaluator of members) for (const target of members) {
      if (evaluator === target || !take(evaluator, target)) continue
      const scores = [0, 1, 2, 3].map(() => clamp(base.get(target.discordId) + (random() - 0.5) * 1.6))
      db.prepare('INSERT INTO peer_evaluations(round_id,team,evaluator_id,target_id,target_name,score1,score2,score3,score4,comment) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(roundId, team.name, evaluator.discordId, target.discordId, `${target.name}(${team.name})`, ...scores, remarks[Math.floor(random() * remarks.length)])
    }
  }
}
evaluate(round('1차 팀원 상호평가', false, '2026-11-03 10:00:00'), () => true)
// In progress: 3팀's 오태윤 has only one evaluation so the "표본 적음" badge shows.
const partial = new Set(['장하은', '이도윤', '박하준', '정민준', '조예린', '윤시우', '김서연'])
evaluate(round('2차 팀원 상호평가', true, '2026-11-24 10:00:00'), (evaluator, target) => target.name === '오태윤' ? evaluator.name === '장하은' : partial.has(evaluator.name))
db.exec('COMMIT')

const accounts = [{ username: 'preview-mentor', name: '메인 멘토', kind: 'main', teamIds: [] }, { username: 'preview-mentor1', name: '1팀 담당 멘토', kind: 'group', teamIds: [teams[0].id] }]
const password = 'Preview-' + randomBytes(5).toString('base64url')
for (const account of accounts) {
  const existing = main.prepare('SELECT id FROM lms_users WHERE username=?').get(account.username)
  const id = existing?.id || crypto.randomUUID(), passwordHash = await hash(password)
  if (existing) main.prepare('UPDATE lms_users SET password_hash=?,must_change_password=0,must_complete_profile=0 WHERE id=?').run(passwordHash, id)
  else main.prepare("INSERT INTO lms_users(id,username,name,password_hash,discord_id,guild_id,created_at,verified_at,platform_role,must_change_password,must_complete_profile) VALUES(?,?,?,?,?,'',?,?,'student',0,0)").run(id, account.username, account.name, passwordHash, `pending:${id}`, Date.now(), Date.now())
  main.prepare("INSERT INTO lms_workspace_members VALUES(?,?,'instructor',?) ON CONFLICT(workspace_id,user_id) DO UPDATE SET role='instructor'").run(workspaceId, id, Date.now())
  main.prepare('INSERT INTO lms_mentor_scopes VALUES(?,?,?,?) ON CONFLICT(workspace_id,subject_id) DO UPDATE SET kind=excluded.kind,team_ids=excluded.team_ids').run(workspaceId, id, account.kind, JSON.stringify(account.teamIds))
}
db.close(); main.close()
console.log(`워크스페이스 "${workspaceName}" 미리보기 데이터를 만들었습니다. (수강생 ${learners.length}명, 평가 회차 2개)`)
console.log('관리자: 기존 전체 관리자 계정으로 로그인')
for (const account of accounts) console.log(`${account.name}: ${account.username} / ${password}`)
