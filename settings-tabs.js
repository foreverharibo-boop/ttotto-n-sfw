// The same DOM adapter is used in the preview and can run after arrangeSettings in ui.js.
// It never reads/writes extension settings or creates replacement form controls.
const mounted = new WeakMap();
const names = {
    '추가 프롬프트 · 킨크': ['prompt', '추가 프롬프트', '추가 프롬프트 · 킨크'],
    '장면 정보 수집': ['collection', '기록할 정보', '기록할 정보 선택'],
    '개입과 감지': ['detection', '개입·감지', '개입과 감지'],
    '전개 힌트 · CardInject': ['hints', '전개 힌트', '전개 힌트 · CardInject'],
    '반복 방지': ['repeat', '반복 방지', '반복 방지'],
    '진행 속도 · 슬로우번': ['pace', '슬로우번', '진행 속도 · 슬로우번'],
    '응답 길이 · 묘사': ['style', '응답 스타일', '응답 길이 · 묘사'],
    '전역 하드 리밋': ['limits', '전역 금지', '전역 하드 리밋'],
    '마무리 · 상태 보정': ['repair', '상태 보정', '마무리 · 상태 보정'],
    '문제 해결': ['diagnostics', '문제 해결', '문제 해결'],
};

export function mountSettingsTabs(root, prefix) {
    const section = root?.querySelector(`#${prefix}-panel-settings`);
    if (!section) return null;
    if (mounted.has(section)) return mounted.get(section);
    const groups = [...section.children].filter(node => node.tagName === 'DETAILS');
    if (!groups.length) return null;
    const make = (tag, text, className) => {
        const node = section.ownerDocument.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const shell = make('div', undefined, 'ttu-settings-browser');
    const rail = make('div', undefined, 'ttu-settings-rail');
    const nav = make('div', undefined, 'ttu-settings-tablist');
    nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', '설정 메뉴');
    nav.setAttribute('aria-orientation', 'horizontal');
    const hint = make('small', '메뉴를 옆으로 밀어볼 수 있어요', 'ttu-tabs-scroll-hint');
    hint.hidden = true;
    rail.append(nav, hint); shell.append(rail);
    groups[0].before(shell);
    let selected = null;
    const entries = [];
    for (const [index, group] of groups.entries()) {
        const summary = group.querySelector('summary');
        const title = summary?.textContent.trim() || '설정';
        const [key, label, fullTitle] = group.id === `${prefix}-source-rules`
            ? ['sources', '수집 제외', '수집 제외·제한']
            : names[title] || [`group-${index}`, title, title];
        const tab = make('button', label, 'ttu-settings-tab');
        tab.type = 'button'; tab.id = `ttu-${prefix}-settings-tab-${key}`;
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', 'false');
        tab.tabIndex = -1;
        const panel = make('section', undefined, 'ttu-settings-page');
        panel.id = `ttu-${prefix}-settings-page-${key}`;
        panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
        panel.tabIndex = 0; panel.hidden = true;
        tab.setAttribute('aria-controls', panel.id);
        const header = make('div', undefined, 'ttu-settings-page-heading');
        header.append(make('h2', fullTitle));
        if (key === 'collection') header.append(make('small', '장소·시간·인물 중 기록할 정보를 골라요.'));
        if (key === 'sources') header.append(make('small', '태그로 감싼 내용의 수집을 제외하거나 제한해요.'));
        panel.append(header, group); shell.append(panel); nav.append(tab);
        if (summary) summary.hidden = true;
        group.classList.add('ttu-tabbed-group');
        const entry = { key, tab, panel, group }; entries.push(entry);
        tab.addEventListener('click', () => select(key, true));
        tab.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const offset = event.key === 'ArrowRight' ? 1 : -1;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1
                : (entries.indexOf(entry) + offset + entries.length) % entries.length;
            select(entries[next].key, true); entries[next].tab.focus();
        });
    }
    function select(key, reveal = false) {
        const current = entries.find(entry => entry.key === key);
        if (!current) return false;
        selected = key;
        for (const entry of entries) {
            const active = entry === current;
            entry.panel.hidden = !active;
            entry.tab.tabIndex = active ? 0 : -1;
            entry.tab.setAttribute('aria-selected', String(active));
            // Preserve existing details-toggle handlers, including lazy diagnostics.
            // Inactive diagnostics must stay closed so engine refreshes do no hidden work.
            if (entry.group.open !== active) entry.group.open = active;
        }
        if (reveal && current.tab.getClientRects?.().length) {
            current.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        refreshOverflow(); return true;
    }
    function refreshOverflow() { hint.hidden = nav.scrollWidth <= nav.clientWidth + 1; }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refreshOverflow) : null;
    observer?.observe(nav);
    section.classList.add('ttu-settings-with-tabs');
    select(entries[0].key);
    const controller = { select, refreshOverflow, get selected() { return selected; },
        disconnect() { observer?.disconnect(); } };
    mounted.set(section, controller);
    return controller;
}
