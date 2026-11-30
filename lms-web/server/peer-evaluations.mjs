import { z } from 'zod';
import { ApiError } from './store.mjs';
import { workbook } from './xlsx.mjs';

export const peerIndicators = ['과업 완수', '협업·소통', '책임·약속', '팀 기여'];
const marks = '①②③④';
const roundId = z.coerce.number().int().positive().safe();
const two = value => Math.round(value * 100) / 100;
const mean = values => two(values.reduce((a, b) => a + b, 0) / values.length);
const byTeam = (a, b) => a.localeCompare(b, 'ko', { numeric: true });

// Secret peer evaluation: staff see each evaluation's scores, never who wrote it. Comments reach only admins and the team's own mentor.
export function createPeerEvaluations(workspaces, { now = Date.now } = {}) {
    async function scope(id, user) {
        const { role } = await workspaces.requireAccess(id, user);
        if (!['admin', 'instructor'].includes(role))
            throw new ApiError(403, '동료평가 결과는 관리자와 멘토만 확인할 수 있습니다.');
        const data = await workspaces.snapshot(id);
        if (role === 'admin') return { data, teams: null, commented: () => true };
        const teaching = await workspaces.teaching(id, user);
        if (teaching.mentorType !== 'group') return { data, teams: null, commented: () => false };
        const own = new Set(teaching.teams.map(t => t.name));
        return { data, teams: own, commented: team => own.has(team) };
    }
    async function summary(id, query, user) {
        const { data, teams: allowed, commented } = await scope(id, user);
        const db = (await workspaces.open(id)).db;
        const rounds = (await db.prepare('SELECT id,title,created_at,is_active FROM peer_eval_rounds ORDER BY id DESC').all())
            .map(r => ({ id: Number(r.id), title: r.title, createdAt: r.created_at, active: Boolean(Number(r.is_active)) }));
        const requested = query?.round === undefined || query.round === '' ? rounds[0]?.id : roundId.parse(query.round);
        const round = rounds.find(r => r.id === requested);
        if (requested !== undefined && !round) throw new ApiError(404, '동료평가 회차를 찾을 수 없습니다.');
        if (!round) return { rounds, round: null, teams: [] };
        const visible = team => !allowed || allowed.has(team);
        const learners = data.learners.filter(l => l.discordId && l.team);
        const all = (await db.prepare('SELECT team,evaluator_id,target_id,target_name,score1,score2,score3,score4,comment FROM peer_evaluations WHERE round_id=?').all(round.id))
            .filter(e => visible(e.team));
        const names = new Set([...learners.filter(l => visible(l.team)).map(l => l.team), ...all.map(e => e.team)]);
        const teams = [...names].sort(byTeam).map(name => {
            const evals = all.filter(e => e.team === name), roster = learners.filter(l => l.team === name), withComments = commented(name);
            const expected = roster.length > 1 ? roster.length - 1 : null;
            const targets = new Map(roster.map(l => [l.discordId, { name: l.name, courseId: l.courseId, evaluations: [] }]));
            for (const e of evals) {
                if (!targets.has(e.target_id)) targets.set(e.target_id, { name: e.target_name, courseId: '', evaluations: [] });
                const scores = [e.score1, e.score2, e.score3, e.score4].map(Number);
                targets.get(e.target_id).evaluations.push({ scores, average: mean(scores), comment: withComments ? e.comment.trim() : '' });
            }
            const members = [...targets.values()].map(t => {
                // Highest score first hides submission order, which could otherwise hint at the evaluator.
                const evaluations = t.evaluations.sort((a, b) => b.average - a.average || b.scores.join().localeCompare(a.scores.join()) || a.comment.localeCompare(b.comment, 'ko'))
                    .map((e, i) => ({ label: `익명 평가 ${i + 1}`, ...e }));
                const scores = evaluations.length ? [0, 1, 2, 3].map(i => mean(evaluations.map(e => e.scores[i]))) : [];
                return { name: t.name, courseId: t.courseId, received: evaluations.length, expected, scores, overall: scores.length ? mean(scores) : null,
                    comments: evaluations.filter(e => e.comment).length, evaluations };
            }).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
            const scored = members.filter(m => m.overall !== null);
            return { name, members, roster: roster.length, commentsVisible: withComments, evaluators: new Set(evals.map(e => e.evaluator_id)).size,
                average: scored.length ? mean(scored.map(m => m.overall)) : null };
        });
        return { rounds, round: round.id, teams };
    }
    async function download(id, query, user) {
        const result = await summary(id, query, user);
        const round = result.rounds.find(r => r.id === result.round);
        if (!round) throw new ApiError(404, '내려받을 동료평가 회차가 없습니다.');
        const meta = await workspaces.metadata(id);
        const indicators = peerIndicators.map((name, i) => `${marks[i]} ${name}`);
        const members = result.teams.flatMap(t => t.members.map(m => ({ team: t.name, visible: t.commentsVisible, ...m })));
        const results = [['팀', '대상자', '받은 평가(건)', '받을 수 있는 평가(건)', ...indicators, '종합 평균', '코멘트(건)'],
            ...members.map(m => [m.team, m.name, m.received, m.expected ?? '', ...(m.scores.length ? m.scores : ['', '', '', '']), m.overall ?? '', m.visible ? m.comments : '비공개'])];
        const details = [['팀', '대상자', '평가', ...indicators, '평균', '코멘트'],
            ...members.flatMap(m => m.evaluations.map(e => [m.team, m.name, e.label, ...e.scores, e.average, m.visible ? e.comment : '비공개 (관리자·담당 멘토만 열람)']))];
        const info = [['워크스페이스', meta.name], ['회차', round.title], ['상태', round.active ? '진행 중' : '마감'], ['회차 생성', round.createdAt],
            ['생성 시각', `${new Date(now()).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국시간)`],
            ['기준', '결과 시트는 대상자별 평균, 평가 상세 시트는 평가 한 건마다의 점수와 코멘트입니다. 평가자 정보는 포함하지 않으며, 코멘트는 관리자와 해당 팀 담당 멘토에게만 표시됩니다.']];
        const safe = round.title.replace(/[^\w가-힣-]+/g, '_');
        return { filename: `동료평가_${safe}.xlsx`, body: workbook([
            { name: '결과', rows: results, widths: [10, 16, 13, 18, 12, 12, 12, 12, 11, 11] },
            { name: '평가 상세', rows: details, widths: [10, 16, 12, 12, 12, 12, 12, 8, 70] },
            { name: '정보', rows: info, widths: [14, 70] }]) };
    }
    return { summary, download };
}
