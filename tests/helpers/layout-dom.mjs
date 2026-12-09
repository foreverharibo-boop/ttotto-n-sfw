import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
export function fixture(kind) {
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
`, new URL(`../../modes/${kind}/settings.html`, import.meta.url).pathname], { encoding: 'utf8' }));
    class Element {
        constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = {}; this.childNodes = []; this.listeners = {}; this.dataset = {}; this.scrollWidth = 600; this.clientWidth = 300; }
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
        get open() { return this.hasAttribute('open'); }
        set open(value) { const old=this.open; if(value)this.attrs.open=''; else delete this.attrs.open; if(old!==value)this.fire('toggle'); }
        focus() { doc.activeElement = this; }
        replaceChildren(...nodes) { this.children.forEach(n=>n.remove()); this.childNodes=[]; this.append(...nodes); }
        fire(type, event={}) { for(const fn of this.listeners[type] || []) fn({target:this,preventDefault(){},...event}); }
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
                if (/^\[[\w-]+\]$/.test(s)) return this.hasAttribute(s.slice(1,-1));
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
