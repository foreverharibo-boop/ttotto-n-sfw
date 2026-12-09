import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { arrangeSettings } from '../settings-layout.js';

// Small tree fixture for node identity/binding tests; geometry is tested in browser-layout.mjs.
// Parse the complete shipped HTML, rather than recreating a hand-picked list of controls.
function fixture(kind) {
    const tree = JSON.parse(execFileSync('python3', ['-c', `
import json, sys
from html.parser import HTMLParser
class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = dict(tag='document', attrs={}, children=[])
        self.stack = [self.root]
    def handle_starttag(self, tag, attrs):
        node = dict(tag=tag, attrs=dict((k, v or '') for k, v in attrs), children=[])
        self.stack[-1]['children'].append(node)
        if tag not in ('input','br','hr','img','meta','link'): self.stack.append(node)
    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1, 0, -1):
            if self.stack[i]['tag'] == tag:
                self.stack = self.stack[:i]
                break
    def handle_data(self, value): self.stack[-1]['children'].append(value)
p = Parser()
with open(sys.argv[1]) as f: p.feed(f.read())
print(json.dumps(p.root))
`, new URL(`../modes/${kind}/settings.html`, import.meta.url).pathname], { encoding: 'utf8' }));
    class Element {
        constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = {}; this.childNodes = []; this.listeners = {}; }
        get ownerDocument() { return doc; }
        get children() { return this.childNodes.filter(n => typeof n !== 'string'); }
        get id() { return this.attrs.id || ''; }
        set id(value) { this.attrs.id = value; }
        get className() { return this.attrs.class || ''; }
        set className(value) { this.attrs.class = value; }
        get classList() { return { add: value => { this.className += ' ' + value; } }; }
        get textContent() { return this.childNodes.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
        set textContent(value) { this.children.forEach(n => n.parentElement = null); this.childNodes = [value]; }
        get hidden() { return this.hasAttribute('hidden'); }
        set hidden(value) { if (value) this.attrs.hidden = ''; else delete this.attrs.hidden; }
        hasAttribute(key) { return key in this.attrs; }
        setAttribute(key, value) { this.attrs[key] = value; }
        getAttribute(key) { return this.attrs[key] ?? null; }
        remove() { if (this.parentElement) this.parentElement.childNodes.splice(this.parentElement.childNodes.indexOf(this), 1); this.parentElement = null; }
        insert(at, nodes) {
            for (const node of nodes) {
                if (typeof node !== 'string') { node.remove(); node.parentElement = this; }
                this.childNodes.splice(at++, 0, node);
            }
        }
        append(...nodes) { for (const node of nodes) { if (typeof node !== 'string') node.remove(); this.insert(this.childNodes.length, [node]); } }
        prepend(...nodes) { nodes.forEach(n => n.remove()); this.insert(0, nodes); }
        before(...nodes) { this.parentElement.insert(this.parentElement.childNodes.indexOf(this), nodes); }
        after(...nodes) { nodes.forEach(n => n.remove()); this.parentElement.insert(this.parentElement.childNodes.indexOf(this) + 1, nodes); }
        matches(selector) {
            return selector.split(',').some(raw => {
                const s = raw.trim();
                assert.match(s, /^[.#]?[\w-]+$/);
                return s.startsWith('#') ? this.id === s.slice(1) : s.startsWith('.')
                    ? this.className.split(/\s+/).includes(s.slice(1)) : this.tagName === s.toUpperCase();
            });
        }
        querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
        querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
        closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
        addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
        click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
    }
    const doc = { createElement: tag => new Element(tag) };
    const restore = source => {
        if (typeof source === 'string') return source;
        const node = new Element(source.tag); node.attrs = source.attrs;
        node.append(...source.children.map(restore)); return node;
    };
    return restore(tree).querySelector(`#ttotto-${kind}-settings`);
}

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
