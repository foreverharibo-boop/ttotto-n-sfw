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
        const node = id => {
            if (!nodes.has(id)) nodes.set(id, { hidden: false, closest: () => details });
            return nodes.get(id);
        };
        const calls = { scene: 0, stage: 0, preview: 0, report: 0, settings: 0, queued: [] };
        const settings = { enabled: true, adultConfirmed: true, diagnosticsEnabled: false };
        const env = {
            uiReady: true, document: { getElementById: node }, element: node, console, LOG_PREFIX: 'test',
            unifiedHost: { uiChanged: value => calls.queued.push(value), preview: () => { calls.preview++; return 'preview'; } },
            syncDiagnosticFetch() {}, getSettings: () => settings, getChatMeta: () => ({ enabled: true }),
            renderCustomInjectionUi() { calls.settings++; }, renderSceneCollectionUi() {}, sourceRulesUi: null,
            renderSlowBurnPanel() { calls.stage++; }, renderStatePanel() { calls.scene++; }, refreshPromptSize() {},
            isSupervising: () => true, isFullyArmed: () => true, effectiveState: () => ({ state: {} }), refineRunning: false,
            diagnosticScope: () => 'test', diagnosticsEnabled: () => settings.diagnosticsEnabled,
            diagnosticReport() { calls.report++; return 'report'; }, diagnosticRows: [], diagnosticSequence: 0, DIAGNOSTIC_LIMIT: 100,
        };
        vm.createContext(env);
        vm.runInContext(['modeUiVisible', 'updateUi', 'updateSlowBurnUi', 'updatePromptPreview', 'renderUi', 'renderDiagnostics', 'diagnosticRecord']
            .map(name => functionSource(source, name)).join('\n'), env);
        return { env, node, calls, settings, details };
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
}

test('unified dialog paints only the selected mode and sizes only its visible state fields', () => {
    const source = readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
    const start = source.indexOf('    function refresh(');
    const refresh = source.slice(start, source.indexOf('\n    function open(', start));
    const calls = [];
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
});
