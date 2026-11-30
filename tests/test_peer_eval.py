import asyncio
import importlib
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

with patch.dict(os.environ, {'DISCORD_TOKEN': 'test-only', 'GUILD_ID': '123456789012345678', 'ADMIN_ROLE_ID': '123456789012345679'}):
    module = importlib.import_module('cogs.peer_eval')


class FakeResponse:
    def __init__(self, log):
        self.log, self.done = log, False

    def is_done(self):
        return self.done

    async def edit_message(self, **kwargs):
        self.log.append(('respond', kwargs)); self.done = True

    async def defer(self, **kwargs):
        self.log.append(('defer', kwargs)); self.done = True

    async def send_message(self, *args, **kwargs):
        self.log.append(('send', kwargs)); self.done = True


def interaction(log):
    async def edit_original(**kwargs):
        log.append(('edit', kwargs))
    return SimpleNamespace(user=SimpleNamespace(id=900000000000000011), response=FakeResponse(log),
                           edit_original_response=edit_original, followup=SimpleNamespace(send=AsyncMock()))


def member(n):
    return SimpleNamespace(id=900000000000000010 + n, display_name=f'학생{n}(1팀)')


class PeerEvalConcurrencyTests(unittest.IsolatedAsyncioTestCase):
    def step(self):
        view = module.EvalStepView(SimpleNamespace(), 7, '팀1', member(1), member(2), [member(2), member(3)])
        view.scores, view.index = [4, 3, 5, 4], 4
        return view

    async def test_save_answers_discord_before_touching_storage(self):
        log, view = [], self.step()
        async def round_row(_):
            self.assertEqual(log[0][0], 'respond', 'the 3-second interaction is answered first')
            return {'id': 7, 'is_active': 1}
        with patch.object(module.database, 'get_peer_round', side_effect=round_row), \
             patch.object(module.database, 'save_peer_evaluation', AsyncMock()) as save, \
             patch.object(module.database, 'get_evaluated_target_ids', AsyncMock(return_value={str(member(2).id)})), \
             patch.object(module, 'schedule_panel_refresh') as schedule, \
             patch.object(module, 'refresh_panel', AsyncMock()) as refresh:
            await view._on_save(interaction(log))
        save.assert_awaited_once()
        self.assertEqual(save.await_args.kwargs['evaluator_id'], '900000000000000011')
        schedule.assert_called_once()
        refresh.assert_not_awaited()  # the dashboard is never edited inside the save interaction
        self.assertEqual(log[-1][0], 'edit')
        self.assertIn('평가 저장됨', log[-1][1]['embed'].description)

    async def test_failed_save_keeps_the_scores_for_a_retry(self):
        log, view = [], self.step()
        with patch.object(module.database, 'get_peer_round', AsyncMock(return_value={'id': 7, 'is_active': 1})), \
             patch.object(module.database, 'save_peer_evaluation', AsyncMock(side_effect=RuntimeError('busy'))), \
             patch.object(module, 'schedule_panel_refresh') as schedule:
            await view._on_save(interaction(log))
        schedule.assert_not_called()
        self.assertIs(log[-1][1]['view'], view)
        self.assertEqual(view.scores, [4, 3, 5, 4])
        self.assertIn('저장하지 못했습니다', log[-1][1]['embed'].fields[-1].name)

    async def test_simultaneous_saves_share_one_dashboard_refresh(self):
        module._panel_refresh.clear()
        with patch.object(module, 'PANEL_REFRESH_DELAY', 0.01), patch.object(module, 'refresh_panel', AsyncMock()) as refresh:
            for _ in range(60):
                module.schedule_panel_refresh(SimpleNamespace())
            await asyncio.sleep(0.05)
            self.assertEqual(refresh.await_count, 1)
            module.schedule_panel_refresh(SimpleNamespace())  # a later save gets its own pass
            await asyncio.sleep(0.05)
            self.assertEqual(refresh.await_count, 2)

    async def test_opening_a_teammate_reads_only_my_evaluation(self):
        log = []
        hub = module.EvalHubView(SimpleNamespace(), 7, '팀1', member(1), [member(2), member(3)], set())
        mine = {'score1': 2, 'score2': 3, 'score3': 4, 'score4': 5, 'comment': '이전 코멘트'}
        with patch.object(module.database, 'get_peer_round', AsyncMock(return_value={'id': 7, 'is_active': 1})), \
             patch.object(module.database, 'get_peer_evaluation', AsyncMock(return_value=mine)) as one, \
             patch.object(module.database, 'get_peer_evaluations', AsyncMock()) as everything:
            await hub._open_target(interaction(log), str(member(2).id))
        one.assert_awaited_once_with(7, '900000000000000011', str(member(2).id))
        everything.assert_not_awaited()
        self.assertEqual(log[0][0], 'defer')
        self.assertEqual(log[-1][1]['view'].scores, [2, 3, 4, 5])


if __name__ == '__main__':
    unittest.main()
