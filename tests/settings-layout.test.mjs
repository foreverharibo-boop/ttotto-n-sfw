import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/layout-dom.mjs';
import { arrangeSettings } from '../settings-layout.js';

for (const [kind, prefix] of [['nsfw', 'tns'], ['sfw', 'tsf']]) {
    test(`${kind}: rearranging the real settings preserves every control, value and binding`, () => {
        const panel = fixture(kind);
        const section = panel.querySelector(`#${prefix}-panel-settings`);
        const controls = panel.querySelectorAll('input,select,textarea,button');
        const metadata = new Map(controls.map((node, i) => {
            node.value = `saved-${i}`; node.checked = i % 2 === 0; node.disabled = i % 3 === 0;
            return [node, { attrs: { ...node.attrs }, value: node.value, checked: node.checked, disabled: node.disabled }];
        }));
        const options = section.querySelectorAll('option');
        const optionValues = options.map(n => n.getAttribute('value'));
        const notes = section.querySelectorAll('small');
        const noteTexts = notes.map(n => n.textContent);
        const originalDetails = section.querySelectorAll('details');
        const originalState = panel.querySelector(`#${prefix}-panel-state`).childNodes.slice();
        const toggle = section.querySelector(`#${prefix}-chat-enabled`);
        let events = 0; toggle.addEventListener('click', () => events++);
        arrangeSettings(panel, prefix);
        const after = panel.querySelectorAll('input,select,textarea,button');
        for (const [node, values] of metadata) {
            assert.ok(after.includes(node), node.id);
            assert.deepEqual({ attrs: node.attrs, value: node.value, checked: node.checked, disabled: node.disabled }, values, node.id);
        }
        assert.deepEqual(options.map(n => n.getAttribute('value')), optionValues);
        assert.deepEqual(notes.map(n => n.textContent), noteTexts);
        for (const note of notes) assert.ok(section.querySelectorAll('small').includes(note));
        for (const details of originalDetails) assert.equal(details.parentElement, section);
        assert.deepEqual(panel.querySelector(`#${prefix}-panel-state`).childNodes, originalState);
        assert.equal(section.children[0].querySelector(`#${prefix}-chat-enabled`), toggle);
        const help = toggle.closest('.ttu-help-wrap');
        const button = help.querySelector('button');
        const copy = help.querySelector('.ttu-help-copy');
        assert.equal(button.closest('label'), null);
        assert.equal(button.getAttribute('aria-controls'), copy.id);
        assert.equal(copy.hidden, true);
        button.click(); assert.equal(copy.hidden, false); assert.equal(events, 0);
        assert.equal(button.getAttribute('aria-expanded'), 'true');
        button.click(); assert.equal(copy.hidden, true);
        toggle.click(); assert.equal(events, 1);
        const group = section.querySelector('.ttu-settings-group'); group.open = true;
        const allNodes = panel.querySelectorAll('div,details,input,select,textarea,button,small');
        arrangeSettings(panel, prefix);
        assert.deepEqual(panel.querySelectorAll('div,details,input,select,textarea,button,small'), allNodes);
        assert.equal(group.open, true);
        const card = section.querySelector(`#${prefix}-card-link-box`);
        assert.equal(card.hidden, true);
        assert.equal(card.closest('.ttu-settings-group').querySelector('summary').textContent, '전개 힌트 · CardInject');
        assert.equal(section.querySelector(`#${prefix}-source-rules`).querySelector('.ttu-explanation'), null);
    });
}

test('empty dynamic notes remain updateable and prompt scopes remain in their own group', () => {
    const panel = fixture('nsfw');
    const note = panel.querySelector('#tns-custom-note');
    assert.equal(note.textContent, '');
    arrangeSettings(panel, 'tns');
    note.textContent = '캐릭터 전용 설정 안내';
    assert.equal(panel.querySelector('#tns-custom-note'), note);
    const wrap = note.closest('.ttu-help-wrap');
    wrap.querySelector('button').click();
    assert.equal(wrap.querySelector('.ttu-help-copy').hidden, false);
    for (const suffix of ['custom-character', 'custom-prompt-scope', 'custom-prompt', 'custom-kinks-scope', 'custom-kinks']) {
        const field = panel.querySelector('#tns-' + suffix);
        assert.equal(field.closest('details').querySelector('summary').textContent, '추가 프롬프트 · 킨크');
    }
    const arm = panel.querySelector('#tns-arm-mode');
    const stealth = arm.querySelectorAll('option')[0];
    assert.equal(stealth.getAttribute('value'), 'stealth');
    assert.equal(stealth.textContent, '스텔스 자동 (추천)');
    assert.ok(arm.closest('.ttu-help-wrap').querySelector('.ttu-help-copy').textContent.includes(stealth.title));
    // Live error/status feedback stays outside collapsed explanatory text.
    const cardNote = panel.querySelector('#tns-card-link-note');
    assert.equal(cardNote.closest('.ttu-explanation'), null);
});
