// Reparent existing controls: their IDs, values and engine listeners stay intact.
export const SETTINGS_CATEGORIES = [
    ['basic', '기본'], ['collection', '수집'], ['progress', '전개'],
    ['style', '스타일'], ['integration', '연동'],
];

const fields = {
    collection: ['scene-collection-enabled', 'source-rules', 'transition-guard', 'dialogue-flow'],
    progress: ['repeat-guard', 'next-hints', 'dialogue-guard', 'dialogue-window', 'repeat-window',
        'max-banned', 'pace-mode', 'slow-burn-enabled', 'slow-burn-intensity', 'slow-burn-user-override', 'exit-bridge'],
    style: ['style-length', 'style-balance', 'global-ban-input', 'custom-character'],
    integration: ['card-link-setting', 'card-link-box', 'auto-refine', 'refine-profile', 'refine-vertex-auth'],
};

const optionLabels = {
    'pace-mode': { auto: '자동', hold: '지금 단계 유지', slow: '자연스럽게', push: '적극적으로' },
    'slow-burn-intensity': { gentle: '은은하게', slow: '느리게 (추천)', verySlow: '아주 느리게' },
    'style-length': { tight: '짧고 밀도 있게', normal: '모델에게 맡기기', long: '길고 자세하게' },
    'style-balance': { dialogue: '대사 위주', balanced: '모델에게 맡기기', sensory: '감각 묘사 위주', internal: '심리 위주' },
    'arm-mode': { stealth: '스텔스 자동 (추천)', auto: '온도 자동', manual: '수동' },
};

export function createSettingsTabs(panel, prefix, onChange = () => {}) {
    const doc = panel.ownerDocument;
    const make = (tag, cls, text) => {
        const node = doc.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    };
    const originals = [...panel.children];
    const nav = make('div', 'ttu-settings-tabs');
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', '설정 분류');
    const pages = new Map(), buttons = new Map();
    let selected = 'basic';
    function select(key, focus = false) {
        if (!pages.has(key)) return;
        selected = key;
        for (const [name, page] of pages) {
            page.hidden = name !== key;
            const button = buttons.get(name);
            button.setAttribute('aria-selected', String(name === key));
            button.tabIndex = name === key ? 0 : -1;
        }
        if (focus) buttons.get(key).focus();
        onChange();
    }
    for (const [key, label] of SETTINGS_CATEGORIES) {
        const button = make('button', 'ttu-settings-tab', label);
        button.type = 'button'; button.id = `${prefix}-category-${key}`;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', `${prefix}-settings-${key}`);
        button.dataset.settingsCategory = key;
        const page = make('section', 'ttu-settings-page');
        page.id = `${prefix}-settings-${key}`;
        page.setAttribute('role', 'tabpanel');
        page.setAttribute('aria-labelledby', button.id);
        page.tabIndex = 0;
        pages.set(key, page); buttons.set(key, button);
        button.addEventListener('click', () => select(key));
        button.addEventListener('keydown', event => {
            const keys = [...pages.keys()], index = keys.indexOf(selected);
            const next = { ArrowRight: keys[(index + 1) % keys.length],
                ArrowLeft: keys[(index + keys.length - 1) % keys.length], Home: keys[0], End: keys.at(-1) }[event.key];
            if (next) { event.preventDefault(); event.stopPropagation(); select(next, true); }
        });
        nav.append(button);
    }
    panel.prepend(nav);
    for (const node of originals) {
        const key = Object.entries(fields).find(([, names]) => names.some(name =>
            node.id === `${prefix}-${name}` || node.querySelector(`#${prefix}-${name}`)))?.[0] ?? 'basic';
        pages.get(key).append(node);
    }
    for (const page of pages.values()) {
        // Keep full explanations available, without a paragraph below every row.
        const help = make('details', 'ttu-settings-help');
        help.append(make('summary', '', '설정 도움말'));
        for (const row of [...page.children]) {
            if (!row.matches(`.${prefix}-setting-row, .${prefix}-field`)) continue;
            const notes = [...row.querySelectorAll('small')];
            for (const select of row.querySelectorAll('select')) {
                const labels = optionLabels[select.id.slice(prefix.length + 1)];
                if (!labels) continue;
                const description = make('small');
                for (const option of select.options) {
                    const original = option.textContent;
                    if (!labels[option.value]) continue;
                    description.append(make('span', 'ttu-option-help', original));
                    option.title = original;
                    option.textContent = labels[option.value];
                }
                if (description.childElementCount) notes.push(description);
            }
            if (!notes.length) continue;
            const entry = make('div', 'ttu-help-entry');
            entry.append(make('strong', '', row.querySelector('strong')?.textContent
                || row.querySelector(':scope > span')?.textContent || '설명'));
            entry.append(...notes); help.append(entry);
        }
        if (help.children.length > 1) page.append(help);
        panel.append(page);
    }

    // Frequently adjusted numbers remain accessible without dominating the page.
    const progress = pages.get('progress');
    const ranges = ['dialogue-window', 'repeat-window', 'max-banned'].map(name =>
        doc.getElementById(`${prefix}-${name}`)?.closest(`.${prefix}-field`)).filter(Boolean);
    if (ranges.length) {
        const details = make('details', 'ttu-settings-ranges');
        details.append(make('summary', '', '반복 방지 범위 조절'));
        const help = progress.querySelector('.ttu-settings-help');
        if (help) help.before(details); else progress.append(details);
        details.append(...ranges);
    }
    const collection = pages.get('collection').querySelector(`.${prefix}-scene-collection`);
    if (collection) collection.open = true;
    const saved = make('small', 'ttu-settings-saved', '변경 사항은 자동 저장돼요');
    panel.append(saved);
    // Initial setup must not recursively request a host refresh.
    for (const [key, page] of pages) {
        page.hidden = key !== selected;
        buttons.get(key).setAttribute('aria-selected', String(key === selected));
        buttons.get(key).tabIndex = key === selected ? 0 : -1;
    }
    return { pages, select, get selected() { return selected; } };
}
