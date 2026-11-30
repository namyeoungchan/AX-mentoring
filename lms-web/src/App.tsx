import HelpCenter from './HelpCenter'
import CourseManagement from './CourseManagement'
import { usePageNavigation } from './usePageNavigation'
import LogoutButton from './LogoutButton'
import AccountSettings from './AccountSettings'
import AccountMenu from './AccountMenu'
import FirstLoginSetup from './FirstLoginSetup'
import StudentAccounts from './StudentAccounts'
import AccountAdministration from './AccountAdministration'
import DataAdministration from './DataAdministration'
import DiscordIdentities from './DiscordIdentities'
import OnboardingSetup from './OnboardingSetup'
import BotData from './BotData'
import AnnouncementManager, { AnnouncementBanners, AnnouncementPopups, MenuBanner } from './Announcements'
import { useAnnouncements } from './useAnnouncements'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Activity, ArrowDownToLine, ArrowUpRight, Bell, BookOpen, Bot, CalendarDays, Check, CheckCheck, ChevronRight, ClipboardList, Command, ExternalLink, LayoutDashboard, Megaphone, Menu, MoreHorizontal, Plus, Search, Settings2, Sparkles, Users, X } from 'lucide-react'
import { Avatar, ModalShell } from './components'
import { type Course, type Workspace } from './data'
import Dashboard from './Dashboard'
import RenderMonitor from './RenderMonitor'
import Management from './Management'
import MentoringActivities, { MentoringAddButton, MentoringExportButton } from './MentoringActivities'
import Operations from './Operations'
import { demoMode, useWorkspace } from './useWorkspace'
import AuthScreen from './AuthScreen'
import DiscordSetup from './DiscordSetup'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import WorkspaceMembers from './WorkspaceMembers'
import WorkspaceStart from './WorkspaceStart'
import InvitationPage from './InvitationPage'

const CourseVideos = lazy(() => import('./CourseVideos'))
const StudentHome = lazy(() => import('./StudentHome'))
const InstructorHome = lazy(() => import('./InstructorHome'))
const roleLoading = <div className="connection-screen" role="status"><Command size={32} /><p>학습 화면 불러오는 중…</p></div>

const navigation = [
  { id: 'dashboard', name: '대시보드', icon: LayoutDashboard }, { id: 'courses', name: '학습 과정', icon: BookOpen },
  { id: 'videos', name: '강의 영상', icon: BookOpen },
  { id: 'mentoring', name: '멘토링 일정', icon: CalendarDays },
  { id: 'assignments', name: '과제 관리', icon: ClipboardList }, { id: 'bots', name: '봇 · 서버 관리', icon: Bot },
  { id: 'logs', name: '활동 로그', icon: Activity }, { id: 'settings', name: '워크스페이스 설정', icon: Settings2 },
]
navigation.splice(1, 0, { id: 'connection', name: '봇 연결 현황', icon: Bot })
navigation.push({ id: 'members', name: '구성원 · 초대', icon: Users })
navigation.push({ id: 'student-accounts', name: '학생 계정 발급', icon: Users })
navigation.push({ id: 'accounts', name: '전체 계정 관리', icon: Users }, { id: 'discord-identities', name: 'Discord 인증 관리', icon: CheckCheck }, { id: 'data-admin', name: '백업 · 데이터 관리', icon: Settings2 })
navigation.push({ id: 'discord', name: 'Discord 채널 설정', icon: Settings2 })
navigation.push({ id: 'onboarding', name: '온보딩 · 팀 연동', icon: Users })
navigation.splice(2, 0, { id: 'bot-data', name: '봇 데이터 · 운영', icon: Bot })
navigation.splice(4, 0, { id: 'teams', name: '팀 관리', icon: Users }, { id: 'attendance', name: '출결 관리', icon: CheckCheck }, { id: 'scores', name: '성적 관리', icon: ClipboardList })
navigation.splice(navigation.length - 3, 0, { id: 'submissions', name: '제출 내역', icon: ClipboardList }, { id: 'notices', name: '공지 관리', icon: Bell }, { id: 'files', name: '통합 파일함', icon: BookOpen })
navigation.splice(navigation.findIndex(n => n.id === 'notices') + 1, 0, { id: 'announcements', name: '메인 배너 · 팝업', icon: Megaphone })
navigation.push({ id: 'help', name: '도움말', icon: BookOpen })
type Modal = 'course' | 'session' | 'server' | 'assignment' | null
function readPage() { const hash = location.hash === '#mentors' ? 'members' : location.hash === '#asan' ? 'connection' : location.hash.slice(1); return navigation.some(n => n.id === hash) ? hash : 'dashboard' }
const pageInfo: Record<string, [string, string]> = {
  help: ['도움말', '내 권한의 기능별 사용법 · 실제 화면 가이드 · PDF'],
  announcements: ['메인 배너 · 팝업', '워크스페이스 첫 화면 배너와 접속 팝업 관리'],
  videos: ['강의 영상', '과정별 영상 업로드 · 게시 및 시청'],
  'discord-identities': ['Discord 인증 관리', '인증 목록 · 연결 해제 및 고아 기록 정리'],
  'data-admin': ['백업 · 데이터 관리', '전체 서비스 백업 다운로드 · 복구 · 초기화'],
  'student-accounts': ['학생 계정 발급', '초기 계정 발급 · 과정과 조 배정 · 첫 로그인 상태'],
  accounts: ['전체 계정 관리', '총관리자 · 초기 비밀번호 재설정 및 계정 삭제'],
  'bot-data': ['봇 데이터 · 운영', '기존 데이터 이관 · 예약·과제·평가 운영 · 채널 패널 설정'],
  onboarding: ['온보딩 · 팀 연동', '서버 참여 안내 · 역할 부여 · 팀 채널 자동 구성'],
  members: ['구성원 · 초대', '워크스페이스 권한 및 초대 관리'],
  discord: ['Discord 채널 설정', '봇 초대 시 적용할 서버 채널 구성'],
  connection: ['봇 연결 현황', 'Render 봇 연결 상태 · 멘토링 · 과제 · 제출 데이터'], submissions: ['제출 내역', '기존 봇의 과제 제출 데이터'], teams: ['팀 관리', '과정별 팀 구성 및 담당 멘토'], attendance: ['출결 관리', '차시별 출결 등록 및 변경 이력'], scores: ['성적 관리', '팀별 동료평가 결과 · 평가별 점수와 코멘트'], notices: ['공지 관리', '과정별 공지 초안'], files: ['통합 파일함', '과정·팀별 파일 및 S3 연동 상태'],
  dashboard: ['운영 대시보드', '과정, 수강생, 과제, 멘토링 현황'], courses: ['과정 관리', '과정 및 기수 등록 · 운영 상태 관리'], mentoring: ['멘토링 일정', '예약 등록 · 승인 · 진행 이력'], assignments: ['과제 관리', '과제 등록 · 제출 현황 · 마감 관리'], bots: ['봇 · 서버 관리', '배포 환경 및 연동 상태'], logs: ['활동 로그', '데이터 변경 및 운영 작업 이력'], settings: ['워크스페이스 설정', '기본 정보 및 연결 설정'],
}
export default function App() {
  const workspace = useWorkspace()
  const [invitationToken, setInvitationToken] = useState(() => location.hash.startsWith('#invite=') ? location.hash.slice(8) : '')
  const { loading, authRequired, account, learning, error, refresh, login, logout, enterDemo, workspaces, activeId, selectWorkspace } = workspace
  if (loading) return <div className="connection-screen"><Command size={32} /><h1>AX 학습관리시스템</h1><p>운영 데이터 불러오는 중…</p></div>
  if (account?.mustChangePassword || account?.mustCompleteProfile) return <div className="student-page"><header className="student-header"><strong>AX 학습관리시스템 · {account.username}</strong><LogoutButton logout={logout} /></header><main className="student-main"><>{account.mustCompleteProfile ? <FirstLoginSetup name={account.name} username={account.username} changed={refresh} /> : <AccountSettings requiredChange invitationPending={Boolean(invitationToken)} changed={refresh} />}</></main></div>
  const authScreen = <AuthScreen login={login} error={error} enterDemo={enterDemo} registered={refresh} staffInvitation={Boolean(invitationToken)} invitationToken={invitationToken} />
  if (invitationToken) return <InvitationPage token={invitationToken} account={account} auth={(accountExists, username) => <AuthScreen embedded invitedUsername={username} login={login} error={error} enterDemo={enterDemo} registered={refresh} staffInvitation invitationToken={invitationToken} allowSignup={!accountExists} />} leave={() => { setInvitationToken(''); location.hash = 'login' }} logout={logout} accepted={async id => { location.hash = 'dashboard'; await selectWorkspace(id); setInvitationToken('') }} />
  if (authRequired) return authScreen
  if (!activeId && (workspaces.length > 0 || account?.role === 'admin' || demoMode)) return <div className="student-page"><header className="student-header"><strong>AX 학습관리시스템</strong>{account && <LogoutButton logout={logout} />}</header><main className="student-main">
    <WorkspaceSwitcher workspaces={workspaces} activeId={activeId} selectWorkspace={selectWorkspace} createWorkspace={account?.role === 'admin' || demoMode ? workspace.createWorkspace : undefined} setWorkspaceArchived={workspace.setWorkspaceArchived} saving={workspace.saving} error={error} />
    {account?.role === 'admin' && account.id !== 'admin' && <><AccountAdministration key={activeId} workspaceId={activeId} workspaceName="" currentId={account.id} logout={logout} /><DiscordIdentities logout={logout} /><DataAdministration /></>}
    <section className="panel student-empty"><h1>운영 중인 워크스페이스가 없습니다.</h1><p>워크스페이스 선택 메뉴의 보관함에서 기존 워크스페이스를 열 수 있습니다.</p></section>
  </main></div>
  if (workspace.activeRole === 'instructor') return <Suspense fallback={roleLoading}><InstructorHome key={activeId} workspace={workspace} /></Suspense>
  if (account && workspace.activeRole !== 'admin') return <Suspense fallback={roleLoading}><StudentHome key={activeId || account.id} user={account} learning={learning} error={error} refresh={workspace.refreshQuietly} logout={logout} workspaces={workspaces} activeId={activeId} selectWorkspace={selectWorkspace} setWorkspaceArchived={workspace.setWorkspaceArchived} saving={workspace.saving} /></Suspense>
  return <AdminWorkspace key={activeId} workspace={workspace} />
}
function AdminWorkspace({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
  const { data, update, saving, error, refresh, logout, leaveDemo, workspaces, activeId, selectWorkspace, createWorkspace } = workspace
  const accountRoleName = workspace.account?.role === 'admin' ? '총관리자' : '워크스페이스 관리자'
  const visibleNavigation = navigation.filter(n => !['accounts', 'data-admin'].includes(n.id) || (workspace.account?.role === 'admin' && workspace.account.id !== 'admin'))
  const [page, navigate] = usePageNavigation(readPage)
  const announcements = useAnnouncements(activeId, data.mode === 'demo')
  const [sidebar, setSidebar] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('전체')
  const [modal, setModal] = useState<Modal>(null)
  const [activityOpen, setActivityOpen] = useState(false)
  const [sessionFocus, setSessionFocus] = useState<{ workspaceId: string; date: string; token: string } | null>(null)
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null)
  const [notice, setNotice] = useState('')
  const [notifications, setNotifications] = useState(false)
  const [read, setRead] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const pending = data.sessions.filter(s => s.status === '승인 대기').length
  function go(next: string) { if (!navigate(next)) return; setQuery(''); setFilter('전체'); setSidebar(false); setNotifications(false); window.scrollTo(0, 0) }
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(timer) }, [notice])
  useEffect(() => { const shortcut = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); searchInput.current?.focus() } if (e.key === 'Escape') { setSidebar(false); setNotifications(false) } }; window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut) }, [])
  async function change(updater: (current: Workspace) => Workspace, message: string) { const ok = await update(updater); if (ok) setNotice(message); return ok }
  function exportReport() {
    const rows = [['과정명', '수강생', '진도', '상태'], ...data.courses.map(c => [c.title, c.learners, `${c.progress}%`, c.status])]
    const csv = '\uFEFF' + rows.map(row => row.map(value => `"${String(value).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'asanax-learning-report.csv'; a.click(); URL.revokeObjectURL(url); setNotice('학습 리포트를 다운로드했습니다.')
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const fields = new FormData(e.currentTarget); const value = (key: string) => String(fields.get(key) || '').trim(); const id = crypto.randomUUID()
    if (!value('title')) return
    let ok = false
    if (modal === 'course') ok = await change(d => ({ ...d, courses: [...d.courses, { id, title: value('title'), description: value('description'), category: value('category'), mentor: value('mentor'), weeks: `${value('weeks')}주 과정`, progress: 0, learners: 0, theme: 'green', status: '모집 중', code: value('code'), cohort: value('cohort'), guildId: value('guildId'), startDate: value('startDate'), endDate: value('endDate') }] }), '새 학습 과정을 만들었습니다.')
    if (modal === 'session') ok = await change(d => ({ ...d, sessions: [...d.sessions, { id, title: value('title'), mentor: data.mentors.find(m => m.id === value('mentorId'))?.name || '', mentorId: value('mentorId'), studentId: value('studentId'), team: value('team'), date: value('date'), time: value('time'), endTime: value('endTime'), endDate: value('date'), status: '승인 대기' }] }), '멘토링 일정이 등록되었습니다.')
    if (modal === 'assignment') ok = await change(d => ({ ...d, assignments: [...d.assignments, { id, type: value('assignmentType') as 'team' | 'individual', title: value('title'), course: data.courses.find(c => c.id === value('course'))?.title || value('course'), courseId: value('course'), due: value('date'), submitted: 0, total: d.courses.find(c => c.id === value('course'))?.learners || 0, status: '진행 중' }] }), '과제가 등록되었습니다.')
    if (modal === 'server') ok = await change(d => ({ ...d, servers: [...d.servers, { id, name: value('title'), provider: value('provider'), region: value('region'), status: data.mode === 'api' ? '미연결' : '중지됨', version: '미확인' }], logs: [...d.logs, { id: crypto.randomUUID(), time: new Date().toLocaleTimeString('ko-KR', { hour12: false }), text: `${value('title')} 배포 환경이 등록되었습니다.` }] }), '배포 환경을 등록했습니다.')
    if (ok) {
      setModal(null)
      if (modal === 'session') { setSessionFocus({ workspaceId: activeId, date: value('date'), token: id }); go('mentoring') }
    }
  }
  return <div className="app-shell">
    {sidebar && <button className="sidebar-overlay" aria-label="메뉴 닫기" onClick={() => setSidebar(false)} />}
    <aside className={`sidebar ${sidebar ? 'open' : ''}`}>
      <a href="#dashboard" className="brand" onClick={event => { event.preventDefault(); go('dashboard') }}><span className="brand-mark"><Command size={23} /></span><span><span className="brand-ax">AX</span><small>학습관리시스템</small></span></a>
      <WorkspaceSwitcher workspaces={workspaces} activeId={activeId} selectWorkspace={selectWorkspace} setWorkspaceArchived={workspace.setWorkspaceArchived} createWorkspace={workspace.account?.role === 'admin' || data.mode === 'demo' ? createWorkspace : undefined} saving={saving} error={error} />
      <p className="nav-label">WORKSPACE</p>
      <nav aria-label="주 메뉴">{visibleNavigation.slice(0, -3).map(n => <button key={n.id} onClick={() => go(n.id)} className={`nav-item ${page === n.id ? 'active' : ''}`} aria-current={page === n.id ? 'page' : undefined}><n.icon size={19} /><span>{n.name}</span>{n.id === 'mentoring' && pending > 0 && <span className="nav-count">{pending}</span>}{page === n.id && <span className="active-dot" />}</button>)}<p className="nav-label system-label">MANAGEMENT</p>{visibleNavigation.slice(-3).map(n => <button key={n.id} onClick={() => go(n.id)} className={`nav-item ${page === n.id ? 'active' : ''}`} aria-current={page === n.id ? 'page' : undefined}><n.icon size={19} /><span>{n.name}</span>{n.id === 'bots' && <span className="online-dot" />}</button>)}</nav>
      <div className="sidebar-bottom"><MenuBanner announcements={announcements} /><div className="help-card"><span className="help-spark"><Sparkles size={19} /></span><h3>운영 도움말</h3><p>기능별 사용 방법과<br />연동 범위를 확인하세요.</p><button onClick={() => go('help')}>운영 가이드 <ArrowUpRight size={14} /></button></div><button className="profile" onClick={() => go('settings')}><Avatar name="관" color="peach" /><span><strong>{workspace.account?.name || '관리자'}</strong><small>{workspace.account?.role === 'admin' ? '총관리자' : '워크스페이스 관리자'}</small></span><MoreHorizontal size={19} /></button></div>
    </aside>
    <div className="main-shell"><header className="topbar"><div className="flex items-center gap-3"><button className="icon-button mobile-menu" aria-label="메뉴 열기" onClick={() => setSidebar(true)}><Menu size={22} /></button><span className="breadcrumb">{data.name}</span><ChevronRight size={13} className="breadcrumb" /><strong>{navigation.find(n => n.id === page)?.name}</strong></div><div className="header-tools"><label className="search-box"><Search size={16} /><input ref={searchInput} aria-label="현재 화면 검색" placeholder="현재 화면 검색" value={query} onChange={e => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><span className="header-divider" /><div className="notification-wrap"><button className="icon-button notification-button" aria-label="알림" aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Bell size={19} />{!read && <i />}</button>{notifications && <div className="notification-panel"><div className="flex items-center justify-between"><h3>운영 알림</h3><button className="text-button" onClick={() => setRead(true)}><CheckCheck size={15} /> 모두 읽음</button></div><button onClick={() => go('mentoring')}><span className="notification-icon"><CalendarDays size={17} /></span><span><strong>멘토링 승인 요청 {pending}건</strong><small>미처리 예약을 확인하세요.</small></span></button><button onClick={() => go('assignments')}><span className="notification-icon orange"><ClipboardList size={17} /></span><span><strong>진행 중인 과제를 확인하세요</strong><small>수강생의 제출 현황을 살펴보세요.</small></span></button><span className="notification-foot">{read ? '모든 알림을 읽었습니다.' : '현재 데이터 기준'}</span></div>}</div>{data.authEnabled && <LogoutButton logout={logout} />}<AccountMenu name={workspace.account?.name || data.name} role={accountRoleName} refresh={refresh} disabled={saving} password={!!workspace.account && workspace.account.id !== 'admin'} settings={() => go('settings')} leaveDemo={!data.authEnabled ? leaveDemo : undefined} /></div></header>
      <main><div className={`page-heading ${page === 'mentoring' ? 'mentoring-page-heading' : ''}`}><div><div className="eyebrow">LEARNING OPERATIONS</div><h1>{pageInfo[page][0]}</h1><p>{pageInfo[page][1]}</p></div><div className="page-actions">{page === 'dashboard' && <button className="button secondary" onClick={exportReport}><ArrowDownToLine size={16} /> 리포트 내보내기</button>}{['dashboard', 'courses', 'bots', 'mentoring', 'assignments'].includes(page) && <button className="button primary" onClick={() => setModal(page === 'bots' ? 'server' : page === 'mentoring' ? 'session' : page === 'assignments' ? 'assignment' : 'course')}><Plus size={17} />{page === 'bots' ? '서버 추가' : page === 'mentoring' ? '일정 등록' : page === 'assignments' ? '과제 만들기' : '새 과정 만들기'}</button>}{page === 'mentoring' && data.mode !== 'demo' && <MentoringExportButton workspaceId={activeId} />}{page === 'mentoring' && <MentoringAddButton onClick={() => setActivityOpen(true)} disabled={data.mode === 'demo' || workspaces.find(w => w.id === activeId)?.archivedAt != null} />}</div></div>
      {error && <div role="alert" className="inline-note error-note">{error}<button onClick={() => void refresh()} className="text-button">다시 불러오기</button></div>}
      <AnnouncementBanners announcements={announcements} tab={page === 'dashboard' ? 'home' : page} />
      <AnnouncementPopups announcements={announcements} />
      {page === 'dashboard' && <WorkspaceStart platformAdmin={workspace.account?.role === 'admin' || data.mode === 'demo'} go={go} />}
      {page === 'help' ? <HelpCenter key={activeId} workspaceId={activeId} go={go} demo={demoMode} /> : page === 'announcements' ? <AnnouncementManager key={activeId} workspaceId={activeId} demo={data.mode === 'demo'} /> : page === 'videos' ? <Suspense fallback={roleLoading}><CourseVideos key={activeId} workspaceId={activeId} /></Suspense> : page === 'discord-identities' ? <DiscordIdentities key={activeId} logout={logout} workspaceId={workspace.account?.role === 'admin' && workspace.account.id !== 'admin' ? undefined : activeId} workspaceName={data.name} /> : page === 'data-admin' ? (workspace.account?.role === 'admin' && workspace.account.id !== 'admin' ? <DataAdministration /> : <p role="alert">총관리자 계정으로 로그인하세요.</p>) : page === 'student-accounts' ? <StudentAccounts key={activeId} workspaceId={activeId} refreshWorkspace={workspace.refreshQuietly} /> : page === 'accounts' ? (workspace.account?.role === 'admin' && workspace.account.id !== 'admin' ? <AccountAdministration key={activeId} workspaceId={activeId} workspaceName={data.name} currentId={workspace.account.id} logout={logout} /> : <p role="alert">총관리자 계정으로 로그인하세요.</p>) : page === 'bot-data' ? <BotData workspaceId={activeId} /> : page === 'onboarding' ? <OnboardingSetup workspaceId={activeId} /> : page === 'members' ? <WorkspaceMembers key={activeId} workspaceId={activeId} workspaceName={data.name} openSetup={() => go('discord')} platformAdmin={workspace.account?.role === 'admin' || data.mode === 'demo'} /> : page === 'discord' ? <DiscordSetup workspaceId={activeId} /> : page === 'connection' ? <RenderMonitor query={query} workspaceId={activeId} workspaceName={data.name} /> : page === 'dashboard' ? <Dashboard data={data} query={query} go={go} selectCourse={setSelectedCourse} addSession={() => setModal('session')} /> : ['teams', 'attendance', 'scores', 'notices', 'files', 'submissions'].includes(page) ? <Operations refresh={workspace.refreshQuietly} key={page} page={page} data={data} query={query} change={change} saving={saving} error={error} /> : <Management sessionFocus={sessionFocus?.workspaceId === activeId ? sessionFocus : null} setQuery={setQuery} saving={saving} error={error} refresh={workspace.refreshQuietly} page={page} data={data} query={query} filter={filter} setFilter={setFilter} change={change} go={go} selectCourse={setSelectedCourse} help={() => go('help')} />}
      {page === 'mentoring' && <MentoringActivities key={activeId} workspaceId={activeId} open={activityOpen} close={() => setActivityOpen(false)} demo={data.mode === 'demo'} />}
      <footer><span>© 2026 {data.name}</span><span>AX 학습관리시스템 <Sparkles size={12} /></span><button onClick={() => go('help')}>도움말 <ExternalLink size={12} /></button></footer>
      </main>
    </div>
    {notice && <div className="toast" role="status"><span><Check size={16} /></span>{notice}<button aria-label="알림 닫기" onClick={() => setNotice('')}><X size={14} /></button></div>}
    {modal && <ModalShell title={{ course: '새 학습 과정 만들기', session: '멘토링 일정 등록', server: '배포 서버 추가', assignment: '새 과제 만들기' }[modal]} close={() => setModal(null)}><form className={`modal-form ${modal === 'session' ? 'mentoring-session-form' : ''}`} onSubmit={submit}><fieldset disabled={saving}>{error && <div role="alert" className="inline-note error-note">{error}</div>}<p>{modal === 'server' ? '배포 환경을 등록하고 봇 운영 흐름을 체험해 보세요.' : '필수 항목을 입력하세요.'}</p><label>{modal === 'server' ? '서버 이름' : modal === 'session' ? '멘토링 주제' : modal === 'assignment' ? '과제명' : '과정명'}<input name="title" placeholder={modal === 'server' ? '예: asanAX-production' : '이름을 입력하세요'} required maxLength={80} pattern=".*\S.*" /></label>{modal === 'course' && <><div className="form-row"><label>과정 코드<input name="code" required maxLength={40} /></label><label>기수<input name="cohort" defaultValue="1기" required maxLength={20} /></label></div><div className="form-row"><label>시작일<input name="startDate" type="date" required /></label><label>종료일<input name="endDate" type="date" required /></label></div><label>Discord 서버 ID<input name="guildId" pattern="[0-9]{17,20}" placeholder="선택 입력" /></label><label>과정 소개<textarea name="description" placeholder="과정 설명" required maxLength={200} /></label><div className="form-row"><label>분야<select name="category"><option>AI & PRODUCTIVITY</option><option>DATA & BUSINESS</option><option>BUILD & COLLABORATE</option></select></label><label>운영 기간 (주)<input name="weeks" type="number" defaultValue={8} min={1} max={52} required /></label></div></>}{(modal === 'course' || modal === 'session') && <label>담당 멘토<select name={modal === 'session' ? 'mentorId' : 'mentor'} required={modal === 'session'}><option value="">선택하세요</option>{data.mentors.filter(m => modal !== 'session' || demoMode || m.onlineBookable).map(m => <option key={m.id} value={modal === 'session' ? m.id : m.name}>{m.name}</option>)}</select></label>}{modal === 'session' && <><label>수강생<select name="studentId" required><option value="">선택하세요</option>{data.learners.map(l => <option key={l.id} value={l.id}>{l.name}{!l.discordId ? ' (Discord 미연결)' : ''}</option>)}</select></label><label>참여 팀<select name="team"><option value="">개인</option>{data.teams.map(t => <option key={t.id}>{t.name}</option>)}</select></label><div className="form-row"><label>날짜<input name="date" type="date" defaultValue={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })} required /></label><label>시작 시간<input name="time" type="time" defaultValue="14:00" required /></label></div><label>종료 시간<input name="endTime" type="time" defaultValue="14:50" required /></label><p className="inline-note">한국시간 기준 · 종료 시간에 멘토와 멘티에게 멘토링 내용 작성 DM을 보냅니다. 종료는 같은 날 시작 이후로 입력하세요.</p></>}{modal === 'assignment' && <><label>과제 유형<select name="assignmentType"><option value="team">팀 과제 · 팀 채팅 알림</option><option value="individual">개인 과제 · 개인 DM 알림</option></select></label><p className="inline-note">생성하면 선택한 과정의 제출 대상에 자동 연결됩니다. Discord 새 과제 알림은 목록에서 ‘과제 배포’를 눌러 보낼 수 있습니다.</p><label>학습 과정<select name="course" required defaultValue={data.courses.length === 1 ? data.courses[0].id : ''}><option value="" disabled>과정을 선택하세요</option>{data.courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label><label>마감일<input name="date" type="date" defaultValue="2026-09-22" required /></label></>}{modal === 'server' && <><label>배포 환경<select name="provider"><option>Docker</option><option>Render</option><option>AWS</option><option>Railway</option><option>자체 서버</option></select></label><label>리전<input name="region" defaultValue="Seoul" required maxLength={40} /></label><div className="inline-note">배포 환경 정보만 저장합니다. 원격 실행·배포는 아직 연결되지 않았습니다.</div></>}<div className="modal-actions"><button type="button" className="button secondary" onClick={() => setModal(null)}>취소</button><button className="button primary" type="submit"><Plus size={16} />{modal === 'server' ? '서버 등록' : modal === 'session' ? '일정 등록' : '만들기'}</button></div></fieldset></form></ModalShell>}
    {selectedCourse && <CourseManagement key={selectedCourse.id} course={selectedCourse} data={data} change={change} refresh={workspace.refreshQuietly} close={() => setSelectedCourse(null)} assignments={() => { setSelectedCourse(null); go('assignments') }} />}
  </div>
}
