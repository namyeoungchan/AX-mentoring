import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import readXlsxFile from 'read-excel-file/node';
import { createRuntime } from './runtime.mjs';

test('staff read peer evaluation aggregates within their scope and never see evaluators', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'peer-evaluations-'));
    const r = await createRuntime(join(dir, 'test.db'), { NODE_ENV: 'test' });
    t.after(() => { r.close(); rmSync(dir, { recursive: true, force: true }); });
    const w = await r.workspaces.create({ name: '동료평가 검증' });
    const root = { id: 'admin', role: 'admin', username: 'peer.root' };
    const { teams } = await r.staff.setupGroups(w.id, { count: 2, revision: (await r.workspaces.snapshot(w.id)).revision }, root);
    const db = (await r.workspaces.open(w.id)).db;
    const makeUser = async (name, role) => {
        const user = (await r.auth.signup({ username: `peer.${role}.${name.length}`, name, password: 'test-password-12345' }, () => {})).user;
        await r.store.db.prepare('INSERT INTO lms_workspace_members VALUES(?,?,?,1)').run(w.id, user.id, role);
        return user;
    };
    const main = await makeUser('메인', 'instructor'), group = await makeUser('조담당멘토', 'instructor'), student = await makeUser('학생', 'student');
    await r.store.db.prepare("INSERT INTO lms_mentor_scopes VALUES(?,?,'group',?)").run(w.id, group.id, JSON.stringify([teams[0].id]));
    const learners = [['a', 0], ['b', 0], ['c', 0], ['d', 1], ['e', 1]].map(([key, team], i) => ({ id: `learner-${key}`, name: `학생${key.toUpperCase()}`, courseId: teams[team].courseId, team: teams[team].name, discordId: `37345678901234567${i}`, email: '', status: '정상', progress: 0, color: 'sage' }));
    for (const learner of learners) await db.prepare("INSERT INTO lms_records VALUES('learners',?,?)").run(learner.id, JSON.stringify(learner));
    await db.prepare("INSERT INTO peer_eval_rounds(id,title,is_active) VALUES(1,'1차',0),(2,'2차',1)").run();
    const [a, b, c, d, e] = learners;
    for (const [round, from, to, scores, comment] of [[1, a, b, [5, 5, 5, 5], 'B 좋음'], [2, a, b, [4, 4, 4, 4], ''], [2, c, b, [2, 2, 2, 2], '공유가 늦음'], [2, d, e, [3, 3, 3, 3], '']])
        await db.prepare('INSERT INTO peer_evaluations(round_id,team,evaluator_id,target_id,target_name,score1,score2,score3,score4,comment) VALUES(?,?,?,?,?,?,?,?,?,?)')
            .run(round, from.team, from.discordId, to.discordId, to.name, ...scores, comment);

    await assert.rejects(r.peerEvaluations.summary(w.id, {}, student), { status: 403 }, 'students never see any evaluation');
    await assert.rejects(r.peerEvaluations.download(w.id, {}, student), { status: 403 });
    const ownLearner = await r.auth.signup({ username: 'peer.target', name: '학생B', password: 'test-password-12345', discordId: learners[1].discordId }, () => {});
    await r.store.db.prepare("INSERT INTO lms_workspace_members VALUES(?,?,'student',1)").run(w.id, ownLearner.user.id);
    await assert.rejects(r.peerEvaluations.summary(w.id, {}, ownLearner.user), { status: 403 }, 'not even the evaluations they received');
    const all = await r.peerEvaluations.summary(w.id, {}, root);
    assert.equal(all.round, 2, 'latest round is the default');
    assert.deepEqual(all.rounds.map(x => [x.id, x.active]), [[2, true], [1, false]]);
    assert.deepEqual(all.teams.map(t => [t.name, t.roster, t.evaluators]), [[teams[0].name, 3, 2], [teams[1].name, 2, 1]], 'results are grouped by team');
    const member = (result, name) => result.teams.flatMap(t => t.members).find(x => x.name === name);
    const bRow = member(all, '학생B');
    assert.deepEqual([bRow.received, bRow.expected, bRow.overall, bRow.comments], [2, 2, 3, 1]);
    assert.deepEqual(bRow.evaluations, [{ label: '익명 평가 1', scores: [4, 4, 4, 4], average: 4, comment: '' }, { label: '익명 평가 2', scores: [2, 2, 2, 2], average: 2, comment: '공유가 늦음' }], 'each comment stays with the evaluation it came from');
    assert.equal(member(all, '학생A').received, 0, 'unevaluated roster members are listed');
    assert.doesNotMatch(JSON.stringify(all), /37345678901234567|evaluator_id/, 'no Discord or evaluator IDs leave the server');
    const mainView = await r.peerEvaluations.summary(w.id, {}, main);
    assert.equal(mainView.teams.length, 2, 'main mentors see every team');
    assert.deepEqual(mainView.teams.map(t => t.commentsVisible), [false, false], 'but not comments of teams they do not mentor');
    assert.doesNotMatch(JSON.stringify(mainView), /공유가 늦음/);
    assert.match((await readXlsxFile((await r.peerEvaluations.download(w.id, { round: '2' }, main)).body))[1].data.map(x => x[8]).join(), /비공개/);
    const scoped = await r.peerEvaluations.summary(w.id, {}, group);
    assert.deepEqual(scoped.teams.map(t => t.name), [teams[0].name], 'group mentors see only their team');
    assert.equal(member(scoped, '학생B').evaluations[1].comment, '공유가 늦음', 'the team mentor reads its comments');
    assert.equal(member(await r.peerEvaluations.summary(w.id, { round: '1' }, root), '학생B').overall, 5, 'closed rounds stay readable');
    await assert.rejects(r.peerEvaluations.summary(w.id, { round: '9' }, root), { status: 404 });

    const file = await r.peerEvaluations.download(w.id, { round: '2' }, group);
    assert.equal(file.filename, '동료평가_2차.xlsx');
    const sheets = await readXlsxFile(file.body);
    assert.deepEqual(sheets.map(x => x.sheet), ['결과', '평가 상세', '정보']);
    assert.deepEqual(sheets[0].data.slice(1).map(x => x[1]), ['학생A', '학생B', '학생C']);
    assert.deepEqual(sheets[1].data.slice(1).map(x => [x[1], x[2], x[8]]), [['학생B', '익명 평가 1', null], ['학생B', '익명 평가 2', '공유가 늦음']]);
    assert.doesNotMatch(JSON.stringify(sheets), /37345678901234567/);
});
