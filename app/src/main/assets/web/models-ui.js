/* Model backend accounts and catalog UI. API keys are sent once to the native encrypted vault. */
(() => {
  'use strict';
  window.MobileCodexModels = {
    init({ call, toast, refreshAgents }) {
      const $ = id => document.getElementById(id);
      const t = window.MobileCodexLocale?.t || (value => value);
      let backends = [], profiles = [], loading = false;
      const names = new Map();
      const node = (tag, value, cls) => {
        const element = document.createElement(tag);
        if (value != null) element.textContent = value;
        if (cls) element.className = cls;
        return element;
      };
      const button = (value, action, cls = 'secondary-button') => {
        const element = node('button', value, cls);
        element.type = 'button';
        element.addEventListener('click', () => {
          element.disabled = true;
          Promise.resolve().then(action).catch(error => toast(error.message)).finally(() => { element.disabled = false; });
        });
        return element;
      };
      function selectedBackend() { return backends.find(item => item.id === $('model-backend').value) || null; }
      function updateFields() {
        const backend = selectedBackend();
        const managed = backend?.protocol === 'agent-managed';
        $('model-profile-key').disabled = managed || backend?.auth === 'none';
        $('model-profile-key').required = backend?.auth === 'api-key';
        $('model-profile-key').placeholder = backend?.auth === 'optional' ? t('API 키(선택 사항)') : t('API 키');
        $('model-profile-endpoint').disabled = managed;
        $('model-profile-endpoint').placeholder = backend?.defaultEndpoint || t('HTTPS API 주소 입력');
        $('model-profile-add').disabled = managed || !backend || loading;
        $('model-backend-help').textContent = managed
          ? t('OpenCode Zen은 OpenCode 공식 계정 및 설정에서 관리합니다.')
          : backend?.id === 'ollama'
            ? t('로컬 또는 사설 네트워크 Ollama를 사용할 수 있습니다. 원격 연결은 HTTPS를 사용하세요.')
            : t('API 키는 Android Keystore로 암호화해 저장합니다. 모델의 무료 여부와 사용량은 확인된 정보만 표시합니다.');
      }
      function renderModels(target, models) {
        const list = node('div', null, 'model-catalog-list');
        if (!models.length) list.append(node('p', t('사용 가능한 모델을 찾지 못했습니다.'), 'muted'));
        for (const model of models) {
          const row = node('article', null, 'model-catalog-row');
          const copy = node('div');
          copy.append(node('strong', model.name || model.id), node('small', model.id, 'muted'));
          const details = [];
          if (model.contextWindow) details.push(t('컨텍스트') + ': ' + Number(model.contextWindow).toLocaleString());
          if (Array.isArray(model.modalities) && model.modalities.length) details.push(model.modalities.join(', '));
          if (model.pricing) details.push(t('가격 메타데이터') + ': ' + t('입력') + ' ' + (model.pricing.prompt ?? '—') + ' · ' + t('출력') + ' ' + (model.pricing.completion ?? '—'));
          details.push(t('무료 여부: 확인되지 않음'));
          copy.append(node('small', details.join(' · '), 'muted'));
          row.append(copy); list.append(row);
        }
        target.replaceChildren(list);
      }
      async function loadCatalog(profile, target) {
        target.replaceChildren(node('p', t('모델 목록을 조회하는 중…'), 'muted'));
        try {
          const result = await call('models.catalog', { profileId: profile.id, force: true });
          renderModels(target, result.models || []);
        } catch (error) { target.replaceChildren(node('p', error.message, 'muted')); }
      }
      function renderProfiles() {
        const target = $('model-profiles');
        target.replaceChildren();
        if (!profiles.length) {
          target.append(node('p', t('등록된 모델 백엔드가 없습니다.'), 'muted'));
          return;
        }
        for (const profile of profiles) {
          const card = node('section', null, 'devtools-card model-profile');
          const heading = node('div', null, 'card-heading');
          const copy = node('span');
          copy.append(node('strong', profile.label), node('small', names.get(profile.backendId) || profile.backendId));
          heading.append(copy);
          const actions = node('div', null, 'model-profile-actions');
          const catalog = node('div', null, 'model-profile-catalog');
          actions.append(button(t('모델 목록 조회'), () => loadCatalog(profile, catalog)));
          actions.append(button(t(profile.enabled === false ? '사용' : '비활성화'), async () => {
            await call('models.profile.enable', { id: profile.id, enabled: profile.enabled === false });
            await load();
            await refreshAgents?.();
          }));
          actions.append(button(t('삭제'), async () => {
            if (!confirm(t('이 모델 프로필과 저장된 API 키를 삭제할까요?'))) return;
            await call('models.profile.delete', { id: profile.id });
            profiles = profiles.filter(item => item.id !== profile.id);
            renderProfiles();
            await refreshAgents?.();
          }, 'secondary-button subtle-danger'));
          card.append(heading, node('small', profile.endpoint || t('공식 계정에서 관리'), 'muted'));
          if (profile.secretConfigured) card.append(node('small', t('API 키 저장됨(암호화)'), 'muted'));
          card.append(actions, catalog);
          target.append(card);
        }
      }
      async function load() {
        if (loading) return;
        loading = true;
        $('model-backends-status').textContent = t('모델 제공자 정보를 불러오는 중…');
        $('model-profile-add').disabled = true;
        try {
          const [backendResult, profileResult] = await Promise.all([
            call('models.backends'), call('models.profiles.list'),
          ]);
          backends = backendResult.backends || [];
          profiles = profileResult.profiles || [];
          names.clear();
          for (const backend of backends) names.set(backend.id, backend.name);
          const select = $('model-backend'), current = select.value;
          select.replaceChildren();
          for (const backend of backends) {
            const option = node('option', backend.name + (backend.status === 'planned' ? ' · ' + t('예정') : ''));
            option.value = backend.id;
            option.disabled = backend.status === 'planned';
            select.append(option);
          }
          if (backends.some(item => item.id === current && item.status !== 'planned')) select.value = current;
          else if (backends.some(item => item.id === 'gemini')) select.value = 'gemini';
          renderProfiles();
          $('model-backends-status').textContent = t('모델 백엔드 준비 완료');
          updateFields();
        } catch (error) { $('model-backends-status').textContent = error.message; }
        finally { loading = false; updateFields(); }
      }
      async function createProfile() {
        const backend = selectedBackend();
        if (!backend || backend.protocol === 'agent-managed' || backend.status === 'planned') return;
        const label = $('model-profile-label').value.trim();
        const apiKey = $('model-profile-key').value;
        const endpoint = $('model-profile-endpoint').value.trim();
        if (backend.auth === 'api-key' && !apiKey.trim()) throw new Error(t('이 제공자는 API 키가 필요합니다.'));
        const id = backend.id + '-' + Date.now().toString(36);
        $('model-profile-add').disabled = true;
        $('model-backends-status').textContent = t('모델 프로필을 안전하게 저장하는 중…');
        try {
          await call('models.profile.create', {
            id, backendId: backend.id, label: label || backend.name,
            endpoint: endpoint || undefined, apiKey: apiKey || undefined,
          });
          $('model-profile-key').value = '';
          $('model-profile-label').value = '';
          await refreshAgents?.();
          $('model-backends-status').textContent = t('모델 프로필을 저장했습니다.');
          await load();
        } catch (error) { $('model-backends-status').textContent = error.message; }
        finally { $('model-profile-add').disabled = false; updateFields(); }
      }
      $('model-backend').addEventListener('change', updateFields);
      $('model-profile-add').addEventListener('click', () => createProfile().catch(error => toast(error.message)));
      return { load };
    },
  };
})();
