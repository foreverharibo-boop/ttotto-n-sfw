import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

function functionSource(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
}

for (const kind of ['sfw', 'nsfw']) {
    const source = readFileSync(new URL(`../modes/${kind}/index.js`, import.meta.url), 'utf8');
    const prefix = kind === 'sfw' ? 'tsf' : 'tns';
    function setup() {
        const nodes = new Map();
        const details = { open: false };
        const makeNode = () => ({ hidden: false, children: [], closest: () => details,
            append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
            addEventListener(type, handler) { this[type] = handler; } });
        const node = id => {
            if (!nodes.has(id)) nodes.set(id, makeNode());
            return nodes.get(id);
        };
        const calls = { scene: 0, stage: 0, preview: 0, report: 0, settings: 0, queued: [] };
        const settings = { enabled: true, adultConfirmed: true, diagnosticsEnabled: false,
            cardLinkEnabled: false, cardLinkSelected: {}, nextBeatHints: true };
        const context = { characterId: 0, characters: [{ avatar: 'a.png', name: 'A' }],
            extensionSettings: { cardinject: { perChar: { 'a.png': { categories: [
                { key: 'traits', name: 'Traits', content: 'A patient character.', enabled: false },
            ] } } } } };
        const env = {
            uiReady: true, document: { getElementById: node, createElement: makeNode }, element: node,
            console: { error: (...args) => assert.fail(args.join(' ')) }, LOG_PREFIX: 'test',
            unifiedHost: { isMode: () => true, uiChanged: value => calls.queued.push(value), preview: () => { calls.preview++; return 'preview'; } },
            syncDiagnosticFetch() {}, getSettings: () => settings, getChatMeta: () => ({ enabled: true }),
            syncNsfwSuspension() {}, getContext: () => context, saveSettings() {}, clearInjectedPrompt() {},
            CARD_LINK_STORE_KEY: 'cardinject', CARD_LINK_HINT_RE: /traits/i,
            renderCustomInjectionUi() { calls.settings++; }, renderSceneCollectionUi() {}, sourceRulesUi: null,
            renderSlowBurnPanel() { calls.stage++; }, renderStatePanel() { calls.scene++; }, refreshPromptSize() {},
            isSupervising: () => true, isFullyArmed: () => true, effectiveState: () => ({ state: {} }), refineRunning: false,
            diagnosticScope: () => 'test', diagnosticsEnabled: () => settings.diagnosticsEnabled,
            diagnosticReport() { calls.report++; return 'report'; }, diagnosticRows: [], diagnosticSequence: 0, DIAGNOSTIC_LIMIT: 100,
        };
        vm.createContext(env);
        vm.runInContext(['modeUiVisible', 'updateUi', 'updateSlowBurnUi', 'updatePromptPreview', 'renderUi', 'renderDiagnostics', 'diagnosticRecord',
            'renderGlobalBans', 'renderCardLinkPanel', 'cardLinkOptions', 'activeCharacterEntries', 'bindSetting']
            .map(name => functionSource(source, name)).join('\n'), env);
        env.bindSetting(`${prefix}-card-link`, 'cardLinkEnabled', Boolean);
        node(`${prefix}-card-link`).type = 'checkbox';
        node(`${prefix}-card-link-box`).hidden = true;
        return { env, node, calls, settings, details, context };
    }
    test(`${kind}: hidden dialog or unselected mode performs no rendering or prompt preview`, () => {
        const r = setup(); r.node('ttu-overlay').hidden = true;
        r.env.updateUi(); r.env.renderUi(); r.env.renderDiagnostics();
        assert.equal(r.calls.queued.length, 1);
        assert.equal(r.calls.scene + r.calls.stage + r.calls.settings + r.calls.preview + r.calls.report, 0);
        r.node('ttu-overlay').hidden = false; r.node(`ttotto-${kind}-settings`).hidden = true;
        r.env.renderUi({ stageOnly: true });
        assert.equal(r.calls.stage + r.calls.preview, 0);
        r.node(`ttotto-${kind}-settings`).hidden = false;
        r.env.renderUi({ stageOnly: true });
        assert.equal(r.calls.stage, 1);
        assert.equal(r.calls.preview, 1);
        assert.equal(r.calls.scene + r.calls.settings, 0);
    });
    test(`${kind}: stage refresh preserves scene lists and respects collapsed previews`, () => {
        const r = setup(); r.node(`${prefix}-prompt-preview`).hidden = true;
        r.env.updateSlowBurnUi(); r.env.renderUi({ stageOnly: true });
        assert.equal(r.calls.queued[0].scope, 'stage');
        assert.equal(r.calls.stage, 1);
        assert.equal(r.calls.scene + r.calls.settings + r.calls.preview, 0);
        r.node(`${prefix}-panel-state`).hidden = true;
        r.env.renderUi({ stageOnly: true });
        assert.equal(r.calls.stage, 1);
    });
    test(`${kind}: disabled diagnostics never evaluates payload; folded report does no snapshot work`, () => {
        const r = setup(); let evaluations = 0;
        const payload = () => { evaluations++; return { message: 1 }; };
        r.env.diagnosticRecord('test', payload);
        r.details.open = true; r.env.renderDiagnostics();
        assert.equal(evaluations, 0); assert.equal(r.calls.report, 0);
        r.settings.diagnosticsEnabled = true; r.details.open = false;
        r.env.diagnosticRecord('test', payload);
        assert.equal(evaluations, 1); assert.equal(r.calls.report, 0);
        r.details.open = true; r.env.renderDiagnostics();
        assert.equal(r.calls.report, 1);
        r.node(`${prefix}-panel-settings`).hidden = true; r.env.renderDiagnostics();
        assert.equal(r.calls.report, 1);
    });
    test(`${kind}: toggling CardInject in settings immediately reveals categories and hides them again`, () => {
        const r = setup(); r.node(`${prefix}-panel-state`).hidden = true;
        r.env.renderUi();
        assert.equal(r.node(`${prefix}-card-link-box`).hidden, true);
        const toggle = r.node(`${prefix}-card-link`);
        toggle.checked = true; toggle.change();
        assert.equal(r.settings.cardLinkEnabled, true);
        assert.equal(r.calls.queued.at(-1).scope, 'full');
        r.env.renderUi();
        assert.equal(r.node(`${prefix}-card-link-box`).hidden, false);
        assert.equal(r.node(`${prefix}-card-link-list`).children.length, 1);
        assert.equal(r.node(`${prefix}-card-link-reply`).checked, true);
        assert.equal(r.node(`${prefix}-card-link-next`).checked, true);
        const category = r.node(`${prefix}-card-link-list`).children[0].children[1];
        category.checked = true; category.change(); r.env.renderUi();
        assert.equal(r.settings.cardLinkSelected['a.png'][0], 'traits');
        assert.match(r.node(`${prefix}-card-link-note`).textContent, /고른 1개/);
        toggle.checked = false; toggle.change(); r.env.renderUi();
        assert.equal(r.node(`${prefix}-card-link-box`).hidden, true);
        assert.equal(r.calls.scene + r.calls.stage + r.calls.preview, 0);
    });
    test(`${kind}: global hard limits render and remove in settings with the state tab hidden`, () => {
        const r = setup(); r.node(`${prefix}-panel-state`).hidden = true;
        r.settings.globalBans = ['first limit', 'second limit'];
        r.env.renderUi();
        const list = r.node(`${prefix}-global-ban-list`);
        assert.equal(list.children.length, 2);
        assert.equal(list.children[0].children[0].textContent, 'first limit');
        list.children[0].children[1].click(); r.env.renderUi();
        assert.deepEqual(r.settings.globalBans, ['second limit']);
        assert.equal(list.children.length, 1);
        r.node('ttu-overlay').hidden = true; list.replaceChildren(); r.env.renderUi();
        assert.equal(list.children.length, 0);
        r.node('ttu-overlay').hidden = false; r.env.renderUi();
        assert.equal(list.children.length, 1);
        list.children[0].children[1].click(); r.env.renderUi();
        assert.equal(list.children.length, 0);
        assert.equal(r.calls.scene + r.calls.stage + r.calls.preview, 0);
    });
    test(`${kind}: saved CardInject selection and empty-data guidance render on opening settings`, () => {
        const r = setup(); r.node(`${prefix}-panel-state`).hidden = true;
        r.settings.cardLinkEnabled = true;
        r.settings.cardLinkSelected = { 'a.png': ['traits'] };
        r.env.renderUi();
        assert.equal(r.node(`${prefix}-card-link`).checked, true);
        assert.equal(r.node(`${prefix}-card-link-box`).hidden, false);
        assert.equal(r.node(`${prefix}-card-link-list`).children[0].children[1].checked, true);
        r.context.extensionSettings.cardinject.perChar = {};
        r.env.renderUi();
        assert.equal(r.node(`${prefix}-card-link-list`).children.length, 0);
        assert.match(r.node(`${prefix}-card-link-note`).textContent, /카테고리가 없어요/);
        delete r.context.extensionSettings.cardinject;
        r.env.renderUi();
        assert.match(r.node(`${prefix}-card-link-note`).textContent, /데이터를 찾지 못했어요/);
        assert.equal(r.calls.scene + r.calls.stage + r.calls.preview, 0);
    });
}

test('unified dialog paints only the selected mode and sizes only its visible state fields', () => {
    const source = readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const start = source.indexOf('    function refresh(');
    const refresh = source.slice(start, source.indexOf('\n    function open(', start));
    const calls = [], mounts = [];
    const nodes = new Map();
    const node = id => {
        if (!nodes.has(id)) nodes.set(id, { id, hidden: false, classList: { add() {} }, style: { removeProperty() {} }, append(child) { child.parentElement = this; } });
        return nodes.get(id);
    };
    const runtime = { owner: () => 'sfw', settings: () => ({}), diagnosticsEnabled: () => false, chatReady: () => true,
        features: Object.fromEntries(['sfw', 'nsfw'].map(kind => [kind, { renderUi: flags => calls.push([kind, flags.stageOnly]) }])) };
    const env = { overlay: { hidden: true, querySelectorAll: () => [] }, selected: 'sfw', ensureButton() {},
        getRuntime: () => runtime, status: {}, ownerLabels: {}, notificationCheckbox: {}, diagnosticCheckbox: {},
        document: { getElementById: node }, arrangedPanels: new Set(['sfw', 'nsfw'].map(kind => node(`ttotto-${kind}-settings`))),
        arrangeSettings() {}, mountSettingsTabs: (panel, prefix) => mounts.push([panel.id, prefix]),
        refreshSceneVisibility() {}, refreshSharedState() {}, autoSizeSceneFields: panel => calls.push(['size', panel.id]) };
    vm.createContext(env); vm.runInContext(refresh, env);
    env.refresh(); assert.equal(calls.length, 0);
    env.overlay.hidden = false; env.refresh();
    assert.deepEqual(calls.splice(0), [['sfw', false], ['size', 'ttotto-sfw-settings']]);
    env.selected = 'nsfw'; env.refresh();
    assert.deepEqual(calls.splice(0), [['nsfw', false], ['size', 'ttotto-nsfw-settings']]);
    env.refresh({ stageOnly: true, kind: 'sfw' }); assert.equal(calls.length, 0);
    env.refresh({ stageOnly: true, kind: 'nsfw' }); assert.deepEqual(calls.splice(0), [['nsfw', true]]);
    node('tns-panel-state').hidden = true; env.refresh();
    assert.deepEqual(calls.splice(0), [['nsfw', false]]);
    assert.deepEqual(mounts, [['ttotto-sfw-settings', 'tsf'], ['ttotto-nsfw-settings', 'tns'], ['ttotto-nsfw-settings', 'tns']]);
});
