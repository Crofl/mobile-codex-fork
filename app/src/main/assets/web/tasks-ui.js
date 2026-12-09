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
                const row = document.createElement('small');
                row.className = 'muted';
                row.textContent = (entry.operation || 'file change') + ' · ' + entry.path + ' · ' + date(entry.timestamp);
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
