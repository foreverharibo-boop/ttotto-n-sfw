// Presentation only: move the original nodes so engine bindings and saved values survive.
const arranged = new WeakSet();
const groups = [
    ['개입과 감지', ['arm-mode', 'stealth-sensitivity', 'stealth-keywords']],
    ['전개 힌트 · CardInject', ['transition-guard', 'next-hints', 'card-link', 'card-link-box', 'dialogue-flow']],
    ['반복 방지', ['repeat-guard', 'dialogue-guard', 'dialogue-window', 'repeat-window', 'max-banned']],
    ['진행 속도 · 슬로우번', ['pace-mode', 'slow-burn-enabled', 'slow-burn-intensity', 'slow-burn-user-override']],
    ['응답 길이 · 묘사', ['style-length', 'style-balance']],
    ['전역 하드 리밋', ['global-ban-input']],
    ['마무리 · 상태 보정', ['exit-bridge', 'auto-refine', 'refine-profile', 'refine-vertex-auth']],
];

export function arrangeSettings(panel, prefix) {
    const section = panel?.querySelector(`#${prefix}-panel-settings`);
    if (!section || arranged.has(section)) return;
    const make = (tag, text, className) => {
        const node = section.ownerDocument.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    for (const [title, suffixes] of groups) {
        const selected = new Set();
        for (const suffix of suffixes) {
            let node = section.querySelector(`#${prefix}-${suffix}`);
            while (node && node.parentElement !== section) node = node.parentElement;
            if (node) selected.add(node);
        }
        const ordered = [...section.children].filter(node => selected.has(node));
        if (!ordered.length) continue;
        const group = make('details', undefined, 'ttu-settings-group');
        const body = make('div', undefined, 'ttu-group-body');
        group.append(make('summary', title), body);
        ordered[0].before(group);
        body.append(...ordered);
    }
    const chatRow = section.querySelector(`#${prefix}-chat-enabled`)?.closest('label');
    if (chatRow) {
        section.prepend(chatRow);
        const preset = section.querySelector(`#${prefix}-feature-preset`)?.closest('label');
        if (preset) chatRow.after(preset);
    }

    let serial = 0;
    for (const field of section.querySelectorAll(`.${prefix}-field,.${prefix}-setting-row`)) {
        // Include initially empty named notes: the engine may fill them on a later render.
        const notes = [...field.querySelectorAll('small')].filter(node => node.id || node.textContent.trim());
        const options = [...field.querySelectorAll('option')].filter(node => node.hasAttribute('value') && node.textContent.includes(' — '));
        if (!notes.length && !options.length) continue;
        const wrap = make('div', undefined, 'ttu-help-wrap');
        const button = make('button', 'ⓘ', 'ttu-help-button');
        button.type = 'button';
        const caption = (field.querySelector('strong') || field.querySelector('span'))?.textContent.trim() || '설정';
        button.setAttribute('aria-label', `${caption} 설명`);
        button.setAttribute('aria-expanded', 'false');
        const copy = make('div', undefined, 'ttu-help-copy');
        copy.id = `ttu-${prefix}-help-${++serial}`;
        copy.hidden = true;
        button.setAttribute('aria-controls', copy.id);
        copy.append(...notes);
        for (const option of options) {
            const original = option.textContent;
            copy.append(make('p', original));
            option.title = original;
            option.textContent = original.split(' — ')[0];
        }
        // A sibling button must not toggle the setting's checkbox when opening help.
        field.before(wrap);
        wrap.append(field, button, copy);
        button.addEventListener('click', () => {
            copy.hidden = !copy.hidden;
            button.setAttribute('aria-expanded', String(!copy.hidden));
        });
    }
    for (const container of section.querySelectorAll(`.${prefix}-custom-injection,.${prefix}-card-link-box`)) {
        const notes = [...container.children].filter(node => ['SMALL', 'P'].includes(node.tagName)
            && !node.hasAttribute('data-source-status') && !node.id && node.textContent.trim());
        if (!notes.length) continue;
        const details = make('details', undefined, 'ttu-explanation');
        details.append(make('summary', '설명'), ...notes);
        container.append(details);
    }
    section.classList.add('ttu-compact-settings');
    arranged.add(section);
}
