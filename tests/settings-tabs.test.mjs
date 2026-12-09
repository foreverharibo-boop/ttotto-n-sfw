import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/layout-dom.mjs';
import { arrangeSettings } from '../settings-layout.js';
import { mountSettingsTabs } from '../settings-tabs.js';

function prepared(kind) {
    const root = fixture(kind), prefix = kind === 'nsfw' ? 'tns' : 'tsf';
    const section = root.querySelector(`#${prefix}-panel-settings`);
    const problems = root.ownerDocument.createElement('details'); problems.className = 'ttu-problems';
    const label = root.ownerDocument.createElement('summary'); label.textContent = '문제 해결';
    problems.append(label, root.querySelector(`#${prefix}-panel-diagnostics`)); section.append(problems);
    arrangeSettings(root, prefix);
    return { root, prefix, section, problems };
}
for (const kind of ['nsfw', 'sfw']) {
    test(`${kind}: all real controls retain identity, values, listeners and limits across every tab`, () => {
        const { root, prefix, section, problems } = prepared(kind);
        const controls = section.querySelectorAll('input,select,textarea,button');
        const meta = new Map(controls.map((node, i) => {
            node.value = 'saved-' + i; node.checked = i % 2 === 0; node.disabled = i % 3 === 0;
            return [node, { attrs: { ...node.attrs }, value: node.value, checked: node.checked, disabled: node.disabled }];
        }));
        const groups = section.children.filter(node => node.tagName === 'DETAILS');
        const control = root.querySelector(`#${prefix}-slow-burn-enabled`);
        let events = 0; control.addEventListener('click', () => events++);
        let reports = 0; problems.addEventListener('toggle', () => { if (problems.open) reports++; });
        const controller = mountSettingsTabs(root, prefix);
        const tabs = section.querySelectorAll('.ttu-settings-tab'), pages = section.querySelectorAll('.ttu-settings-page');
        assert.equal(tabs.length, groups.length);
        assert.equal(tabs.length, kind === 'nsfw' ? 11 : 9);
        for (const [i, tab] of tabs.entries()) {
            tab.click();
            assert.equal(pages.filter(node => !node.hidden).length, 1);
            assert.equal(pages[i].hidden, false);
            assert.equal(tab.getAttribute('aria-controls'), pages[i].id);
            assert.equal(pages[i].getAttribute('aria-labelledby'), tab.id);
            assert.equal(tabs.filter(node => node.getAttribute('aria-selected') === 'true').length, 1);
            assert.equal(groups.filter(node => node.open).length, 1);
            assert.equal(groups[i].open, true);
            assert.equal(mountSettingsTabs(root, prefix), controller);
            assert.equal(tab.getAttribute('aria-selected'), 'true');
        }
        assert.equal(reports, 1);
        tabs[0].click(); assert.equal(problems.open, false);
        for (const [node, saved] of meta) {
            assert.ok(section.querySelectorAll('input,select,textarea,button').includes(node), node.id);
            assert.deepEqual({ attrs: node.attrs, value: node.value, checked: node.checked, disabled: node.disabled }, saved);
        }
        controller.select('pace'); control.click(); assert.equal(events, 1);
        const current = tabs.find(node => node.getAttribute('aria-selected') === 'true');
        current.fire('keydown', { key: 'End' });
        assert.equal(tabs.at(-1).getAttribute('aria-selected'), 'true');
        assert.equal(root.ownerDocument.activeElement, tabs.at(-1));
        tabs.at(-1).fire('keydown', { key: 'ArrowRight' });
        assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
        assert.equal(controller.select('does-not-exist'), false);
        assert.equal(section.querySelectorAll('.ttu-settings-tablist').length, 1);
        controller.disconnect();
    });
}
