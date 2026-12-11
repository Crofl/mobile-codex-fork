/* Agent task state and interruption recovery history. No prompt or delta text is displayed. */
(() => {
  'use strict';
  window.MobileCodexTasks = {
    init({ call }) {
      const $ = id => document.getElementById(id);
      const t = window.MobileCodexLocale?.t || (value => value);
      const labels = {
        queued: '대기 중', analyzing: '분석 중', planning: '계획 중',
        awaiting_approval: '승인 대기', running: '실행 중', testing: '테스트 중',
        cancelling: '취소 중', recovering: '복구 필요', completed: '완료',
        failed: '실패', cancelled: '취소됨',
      };
      const date = value => {
        try { return new Date(value).toLocaleString(); } catch { return ''; }
      };
      function render(tasks) {
        const target = $('agent-task-history');
        target.replaceChildren();
        if (!tasks.length) {
          target.append(Object.assign(document.createElement('p'), { textContent: t('저장된 작업 기록이 없습니다.'), className: 'muted' }));
          return;
        }
        for (const task of tasks) {
          const card = document.createElement('article');
          card.className = 'devtools-card agent-task-card';
          const title = document.createElement('div');
          title.className = 'card-heading';
          const heading = document.createElement('strong');
          heading.textContent = (task.provider || 'Agent') + ' · ' + t(labels[task.state] || task.state);
          const time = document.createElement('small');
          time.textContent = date(task.updatedAt);
          title.append(heading, time);
          card.append(title);
          const meta = document.createElement('p');
          meta.className = 'muted';
          meta.textContent = (task.mode || 'chat') + ' · ' + (task.projectKey || t('프로젝트 정보 없음')) + ' · ' + t('이벤트') + ': ' + (task.events || []).length;
          card.append(meta);
          if (task.state === 'recovering' && task.recovery) {
            const recovery = document.createElement('p');
            recovery.className = 'agent-warning';
            recovery.textContent = task.recovery.message + ' ' + (task.recovery.mode === 'remote-session-may-be-resumable'
              ? t('공급자 세션을 수동으로 이어갈 수 있는지 확인하세요.')
              : t('원격 세션은 복구할 수 없으며, 새 요청에 필요한 문맥만 확인할 수 있습니다.'));
            card.append(recovery);
          }
          if (task.error) {
            const error = document.createElement('p');
            error.className = 'muted';
            error.textContent = t('마지막 오류') + ': ' + task.error;
            card.append(error);
          }
          const session = document.createElement('small');
          session.className = 'muted';
          session.textContent = task.nativeSession ? t('공급자 세션 ID') + ': ' + task.nativeSession : t('공급자 세션 ID 없음');
          card.append(session);
          const recoveryArea = document.createElement('div');
          recoveryArea.className = 'agent-task-recovery';
          const recoveryButton = document.createElement('button');
          recoveryButton.type = 'button';
          recoveryButton.className = 'secondary-button';
          recoveryButton.textContent = t('이 작업의 복구 사본 확인');
          recoveryButton.addEventListener('click', async () => {
            recoveryButton.disabled = true;
            recoveryArea.replaceChildren();
            try {
              const result = await call('recovery.list', { taskId: task.runId });
              const entries = result.entries || [];
              if (!entries.length) {
                const note = document.createElement('small');
                note.className = 'muted';
                note.textContent = t('같은 프로젝트를 선택했는지 확인하세요. 이 작업에 연결된 파일 복구 사본이 없습니다.');
                recoveryArea.append(note);
              }
              for (const entry of entries) {
                const row = document.createElement('section');
                row.className = 'agent-task-recovery-entry';
                const summary = document.createElement('small');
                summary.className = 'muted';
                summary.textContent = (entry.operation || 'file change') + ' · ' + entry.path + ' · ' + date(entry.timestamp);
                const preview = document.createElement('button');
                preview.type = 'button';
                preview.className = 'secondary-button';
                preview.textContent = t('미리 보기');
                const detail = document.createElement('div');
                detail.className = 'agent-task-recovery-preview';
                preview.addEventListener('click', async () => {
                  preview.disabled = true;
                  detail.replaceChildren();
                  try {
                    const item = await call('recovery.preview', { id: entry.id });
                    const note = document.createElement('small');
                    note.className = 'muted';
                    note.textContent = item.note || '';
                    const before = document.createElement('pre');
                    before.textContent = t('변경 전 사본') + '\\n' + (item.before || '');
                    const after = document.createElement('pre');
                    after.textContent = t('현재 파일') + '\\n' + (item.afterExists ? item.after || '' : t('파일이 존재하지 않습니다.'));
                    detail.append(note, before, after);
                    if (item.canRestore) {
                      const restore = document.createElement('button');
                      restore.type = 'button';
                      restore.className = 'secondary-button danger-button';
                      restore.textContent = t('이 사본으로 복원');
                      restore.addEventListener('click', async () => {
                        if (!confirm(t('현재 파일을 변경 전 사본으로 복원할까요? 이 작업은 현재 내용을 덮어씁니다.'))) return;
                        restore.disabled = true;
                        try {
                          await call('recovery.restore', { id: entry.id });
                          toast(t('복구 사본을 적용했습니다.'));
                          detail.replaceChildren();
                          await load();
                        } catch (error) { toast(error.message); restore.disabled = false; }
                      });
                      detail.append(restore);
                    }
                  } catch (error) {
                    const note = document.createElement('small');
                    note.className = 'muted'; note.textContent = error.message; detail.append(note);
                  } finally { preview.disabled = false; }
                });
                row.append(summary, preview, detail);
                recoveryArea.append(row);
              }
            } catch (error) {
              const note = document.createElement('small');
              note.className = 'muted';
              note.textContent = error.message;
              recoveryArea.append(note);
            } finally { recoveryButton.disabled = false; }
          });
          card.append(recoveryButton, recoveryArea);
          target.append(card);
        }
      }
      async function load() {
        $('agent-task-status').textContent = t('작업 기록을 불러오는 중…');
        $('agent-task-refresh').disabled = true;
        try {
          const result = await call('agents.tasks.list', { limit: 100 });
          render(result.tasks || []);
          $('agent-task-status').textContent = result.warning ? t('손상된 이전 작업 기록을 별도 보관했습니다.') + ' ' + result.warning : t('작업 기록 업데이트 완료');
        } catch (error) {
          $('agent-task-status').textContent = error.message;
        } finally { $('agent-task-refresh').disabled = false; }
      }
      $('agent-task-refresh').addEventListener('click', load);
      return { load };
    },
  };
})();
