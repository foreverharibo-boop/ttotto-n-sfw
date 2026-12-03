"""Auditable adapters over complete, pinned upstream engines; no feature pruning."""
from pathlib import Path
import re
import argparse
from single_core import adapt, feature_api
from diagnostic_adapter import instrument
from turn_counter import adapt_turn_counter
from compact_reports import adapt_compact
from report_output import adapt_report_output
from scene_collection import adapt_scene_collection
from sfw_collection import adapt_sfw_collection
from state_height import adapt_state_height, adapt_state_html
from card_usage import adapt_card_usage, adapt_card_html
from auto_stage import adapt_auto_stage, adapt_auto_html
from source_rules import adapt_source_rules, adapt_source_api
from ui_performance import adapt_ui_performance

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--legacy-dir', type=Path)
args = parser.parse_args()

def replace_function(source, name, body):
    # Functions in the pinned sources have a closing brace in column zero.
    pattern = rf'(?:async )?function {name}\([^\n]*\) \{{\n[\s\S]*?\n\}}'
    source, count = re.subn(pattern, lambda _: body, source, count=1)
    assert count == 1, name
    return source

for kind in ('nsfw', 'sfw'):
    original = (ROOT / 'vendor' / kind / 'index.js').read_text()
    source = original[:original.index('const bootContext = getContext();')]
    source = source.replace('export function ', 'function ')
    source = source.replace('return SillyTavern.getContext();',
                            f"return unifiedHost ? unifiedHost.context('{kind}') : SillyTavern.getContext();")
    for symbol in ('ttottoNsfwSceneBridge', 'ttottoNsfwGenerationInterceptor', 'ttottoSfwGenerationInterceptor'):
        source = source.replace('globalThis.' + symbol, 'sharedRuntime.' + symbol)
    legacy_key = 'ttottoSfw' if kind == 'sfw' else 'ttottoNsfw'
    source = source.replace(f"const MESSAGE_EXTRA_KEY = '{legacy_key}';",
                            f"const MESSAGE_EXTRA_KEY = unifiedHost ? 'ttottoUnified{kind.title()}' : '{legacy_key}';")
    source = source.replace('function getMessageStore(message, create = true) {',
        f"function getMessageStore(message, create = true) {{\n    unifiedHost?.migrateMessage(message, '{kind}');")
    # Compatibility adapter used by upstream regression tests. Production
    # collection is replaced by the core in single_core.py.
    source = source.replace('    diagnosticResponse(message,', '    unifiedHost?.capture(message);\n    diagnosticResponse(message,')
    # Engine observers are driven in deterministic NSFW -> SFW order by one host timer.
    source = source.replace('function startMessageObserver() {',
                            'function startMessageObserver() {\n    if (unifiedHost) return;')
    source = source.replace('function schedulePostGenerationHarvest(index) {',
                            'function schedulePostGenerationHarvest(index) {\n    if (unifiedHost) { handleIncomingMessage(index); return; }')
    source = source.replace('function addWandButton() {',
                            'function addWandButton() {\n    if (unifiedHost) { unifiedHost.uiChanged(); return; }')
    source = source.replace('function openPopup() {',
                            f"function openPopup() {{\n    if (unifiedHost) {{ unifiedHost.open('{kind}'); return; }}")
    source = source.replace('function closePopup() {',
                            'function closePopup() {\n    if (unifiedHost) return;')
    # Only one display scrubber/regex rule for both tag types, even if one mode is off.
    if kind == 'sfw':
        source = source.replace('function clearLegacyDiagnostics() {', 'function clearLegacyDiagnostics() {\n    if (unifiedHost) return;')
        for name in ('syncStateTagDisplayGuard', 'stopStateTagDisplayGuard'):
            source = source.replace(f'function {name}() {{', f'function {name}() {{\n    if (unifiedHost) return;')
        source = source.replace('const delegationDraining = meta.nsfwSuspended', 'const delegationDraining = (!unifiedHost || unifiedHost.nsfwCanDrain()) && meta.nsfwSuspended')
        source = source.replace('function buildHandoffReport() {', '''function buildHandoffReport() {
    if (unifiedHost) return [
        ...buildUnifiedContinuityLines(),
        '[Unified scene bookkeeping]',
        'Bookkeeping only: do not end, slow, redirect or change the story for this report.',
        'Keep the separately requested scene_state report. Output each tag type exactly once.',
        ...stateReportLines(getSettings()).map(line => line.replace('exactly one state block', 'one sfw_scene block in addition to the scene_state block')),
        'The stage in sfw_scene describes narrative progression; it is independent of the sexual stage in scene_state.',
    ].join('\\n');''')
        # Share collected facts and filtered history/hints without importing
        # the SFW pacing controller, targets, or stage caps.
        transition_rule = re.search(r"'SCENE TRANSITION GUARD: [^\n]+'", original).group(0)
        dialogue_rule = re.search(r"'DIALOGUE CONTINUITY: [^\n]+'", original).group(0)
        source += '''
function buildUnifiedContinuityLines() {
    const settings = getSettings();
    const message = assistantMessages().at(-1);
    const snapshot = snapshotForMessage(message);
    const state = snapshotMatchesMessage(message, snapshot) ? snapshot.state : null;
    const lines = ['[Shared scene continuity]'];
    if (state) {
        lines.push('CURRENT SHARED SCENE STATE (recorded facts):', ...buildStateLines(state));
        if (state.intensity !== null && state.intensity !== undefined) lines.push(`- Narrative intensity: ${state.intensity}/10 (not sexual heat)`);
        if (state.stage !== null && state.stage !== undefined) lines.push(`- Narrative stage: ${state.stage}/6 (descriptive only, not a sexual stage or pacing limit)`);
        lines.push('Preserve important objects, appearance, physical condition, held items, posture, location, time and environment until explicit on-page actions or USER instructions change them.');
        const acts = recentActs(Number(settings.repeatWindow) || DEFAULT_SETTINGS.repeatWindow);
        if (acts.length) lines.push('SHARED RECENT EVENTS — avoid repeating these exact beats; do not avoid the active target scene:', ...acts.map(row => `- ${row.acts.map(act => biText(act, 'en')).join('; ')}`));
        if (settings.dialogueBeatGuard) {
            const dialogue = recentDialogueBeats();
            if (dialogue.length) lines.push('SHARED RECENT DIALOGUE INTENTS — advance the conversation; direct answers and necessary clarifications are allowed:', ...dialogue.map(row => `- ${row.beats.map(beat => biText(beat, 'en')).join('; ')}`));
        }
        if (settings.nextBeatHints && unifiedHost.allowSharedHints()) {
            const beats = unifiedHost.filterSharedHints(nextBeatCandidates({ sharedState: state }));
            if (beats.length) lines.push(`SHARED NEXT POSSIBILITIES (optional, not facts; follow the active intimate pacing and USER intent): ${beats.map(beat => biText(beat, 'en')).join(' / ')}`);
        }
    }
    if (settings.transitionGuard) lines.push(TRANSITION_RULE);
    if (settings.dialogueFlow) lines.push(DIALOGUE_RULE);
    if (!state && !settings.transitionGuard && !settings.dialogueFlow) return [];
    lines.push('Apply continuity to the current intimate scene. These rules impose no SFW pace, stage cap, or requirement to end or cool the scene. Explicit USER changes supersede the recorded context; never force an already answered question or resolved topic back into the scene.');
    return lines;
}
'''.replace('TRANSITION_RULE', transition_rule).replace('DIALOGUE_RULE', dialogue_rule)
        source = source.replace('const { state } = nextBeatReport(options);', 'const { state } = options.sharedState ? { state: options.sharedState } : nextBeatReport(options);')
    else:
        source = source.replace("const prompt = armed ? buildInjection() : '';", "const prompt = armed ? [buildInjection(), unifiedHost?.companionPrompt?.()].filter(Boolean).join('\\n\\n') : '';")
        source = source.replace('displayGuardActive = Boolean(runtimeActive && getSettings().enabled);',
                                'displayGuardActive = Boolean(runtimeActive && (unifiedHost ? unifiedHost.anyEnabled() : getSettings().enabled));')
        source = source.replace("'c3d51f0b-6ad4-4aaa-8801-6ba5efec9a13'", "(unifiedHost ? 'ttotto-unified-hidden-reports' : 'c3d51f0b-6ad4-4aaa-8801-6ba5efec9a13')")
    # The UI may initialize on the home screen; scene work requires an open chat.
    for name in ('getChatMeta', 'isSupervising', 'observeLatestMessage', 'handleIncomingMessage',
                 'reconcileReportedRelease', 'maybeStealthRelease', 'syncNsfwSuspension', 'runRefine'):
        pattern = rf'((?:async )?function {name}\([^\n]*\) \{{)'
        source = re.sub(pattern, lambda m: m.group(0) + '\n    if (unifiedHost && !unifiedHost.chatReady()) return ' + ('false' if name == 'isSupervising' else 'null') + ';', source, count=1)
    source = source.replace('function updateUi() {', 'function updateUi() {\n    unifiedHost?.uiChanged();')
    api = '''
function summary() {
    const message = assistantMessages().at(-1);
    const snapshot = snapshotForMessage(message);
    return { valid: snapshotMatchesMessage(message, snapshot), state: snapshot?.state ?? null,
        armed: isFullyArmed(), supervising: isSupervising(), diagnostics: diagnosticState() };
}
return { activateRuntime: () => { runtimeActive = true; }, onActivate, onEnable, onDisable, onClean, initialize, initializeUi, registerEvents,
    observeLatestMessage, handleIncomingMessage, prepareSceneInjection, getSettings, getChatMeta,
    summary, diagnosticReport, clearDiagnostics, updateUi, setTab,
    syncStateTagDisplayGuard, stopStateTagDisplayGuard, runRefine, persistChat,
    parseStateFromText, snapshotMatchesMessage, snapshotForMessage, messageStateSignature,
    finishReceivedGeneration, beginSceneGeneration, finishSceneGeneration, syncDiagnosticFetch };
'''
    if kind == 'sfw':
        api = api.replace('return { activateRuntime:', 'return { handoffReport: buildHandoffReport, activateRuntime:')
    else:
        api = api.replace('return { activateRuntime:', """return {
    allowSharedHints: () => getSettings().nextBeatHints && !slowBurnTargetProgress().active,
    filterSharedHints: beats => {
        const ignored = ignoredActSet();
        const bans = [...(getChatMeta(false)?.customBans ?? []), ...(getSettings().globalBans ?? [])].map(String).filter(Boolean);
        const recent = recentActs(Number(getSettings().repeatWindow) || DEFAULT_SETTINGS.repeatWindow).flatMap(row => row.acts);
        return beats.filter(beat => !isActIgnored(beat, ignored) && !bans.some(ban => actMatchesPlainBan(beat, ban)) && !recent.some(act => actsAreSimilar(beat, act)));
    }, activateRuntime:""")
    if args.legacy_dir:
        # Compatibility build exists only for upstream feature regression tests.
        dest = args.legacy_dir / kind
        dest.mkdir(parents=True, exist_ok=True)
        (dest / 'index.js').write_text('const unifiedHost = null; const sharedRuntime = globalThis;\n' + source + '\nconst bootContext = getContext();')
        continue
    source = adapt(source, kind)
    source = adapt_turn_counter(source)
    if kind == 'nsfw':
        # Once all completion gates pass, omit the entire progression-lock
        # block, including its otherwise unconditional transition prohibition.
        marker = "    const current = SLOW_BURN_STAGES[progress.stage];"
        assert source.count(marker) == 1
        source = source.replace(marker, """    if (progress.canConclude) return [
        '[SLOW-BURN — COMPLETION PERMITTED]',
        'The final-stage and minimum-response requirements are satisfied, and no stage lock is active. Allow the scene to conclude naturally or transition to what follows when it fits the conversation. Do not prolong it merely to satisfy slow burn or restart earlier beats. This is permission, not a requirement to end immediately.',
    ];
""" + marker, 1)
        # Optional next-beat hints must not reintroduce a released lock.
        marker = "if (settings.slowBurnEnabled) sections.push('These suggestions are subordinate"
        assert source.count(marker) == 1
        source = source.replace(marker, "if (settings.slowBurnEnabled && !slowBurnProgress(settings).canConclude) sections.push('These suggestions are subordinate", 1)
        # Stage-five variety guidance belongs only to an explicit stage lock.
        marker = """        lines.push('STAGE LOCKED BY USER: remain within the current stage until the lock is released. Deepen it without escalating or regressing.');"""
        assert source.count(marker) == 1
        source = source.replace(marker, marker + """
        if (settings.slowBurnEnabled && progress.stage === 5) {
            lines.push(
                'STAGE-5 LOCK — NARRATIVE VARIETY: This lock is an internal pacing constraint, not a requirement for the character to consciously hold back or struggle for control. Do not mention the lock or turn it into a character motive.',
                'Remaining at stage 5 does not imply an imminent climax. Do not invent that imminence or repeatedly use restraint, suppression, or barely holding on as the mechanism for keeping the scene open.',
                'Stay within the current stage while introducing fresh, character-consistent dialogue, interactions, reactions, and changes in atmosphere. Preserve established facts; do not replay the same beat in different words or force an unrelated event. The existing stage cap and completion rules still apply.',
            );
        }""", 1)
    if kind == 'nsfw':
        source = adapt_auto_stage(source, (ROOT / 'slow-burn-auto.js').read_text())
    helpers, exports = feature_api(kind)
    api = api.replace('return {\n    allowSharedHints:', 'return {' + exports + '\n    allowSharedHints:', 1) if kind == 'nsfw' else api.replace('return { handoffReport:', 'return {' + exports + ' handoffReport:', 1)
    source += helpers
    source += '''
function diagnosticRuntimeState() {
    return { runtimeActive, uiReady, refineRunning, refineTimer: Boolean(refineTimer),
        queuedRefineTarget: Boolean(queuedRefineTarget), lastAutoRefineTarget: Boolean(lastAutoRefineTarget),
        refineFailure: Boolean(refineFailure), refineAbortController: Boolean(refineAbortController),
        aborted: Boolean(refineAbortController?.signal.aborted), pendingGenerations: generationEvents.length };
}
'''
    api = api.replace('\nreturn {', '\nreturn { diagnosticRuntimeState,', 1)
    source = adapt_compact(source, kind)
    if kind == 'nsfw':
        source = (ROOT / 'custom-injection.js').read_text() + '\n' + source
        source = source.replace("    const sections = ['[Scene Continuity Directive]'];", "    const sections = ['[Scene Continuity Directive]'];\n    sections.push(...buildCustomInjectionLines());", 1)
        source = source.replace('    if (!uiReady) return;\n    try {\n        const settings = getSettings();', '    if (!uiReady) return;\n    try {\n        renderCustomInjectionUi();\n        const settings = getSettings();', 1)
        source = source.replace('function bindUi() {', 'function bindUi() {\n    bindCustomInjectionUi();', 1)
    if kind == 'nsfw':
        source = (ROOT / 'scene-collection-ui.js').read_text() + '\n' + adapt_scene_collection(source)
    if kind == 'sfw':
        source = (ROOT / 'scene-collection-sfw-ui.js').read_text() + '\n' + adapt_sfw_collection(source, unified=True)
    source = adapt_card_usage(source, kind)
    source = source.replace('"characters":{"이름":', '"characters":{"name":')
    source = adapt_state_height(source)
    source = adapt_source_rules(source, kind)
    api = adapt_source_api(api, kind)
    api = api.replace('supervising: isSupervising(), diagnostics: diagnosticState()', 'supervising: isSupervising()')
    source = adapt_ui_performance(source, kind)
    api = api.replace("summary, diagnosticReport,", "summary, renderUi, renderDiagnostics, diagnosticReport,")
    source = instrument(source, kind)
    source = adapt_report_output(source, kind)
    header = "// Generated by scripts/build.py; edit adapters or pinned vendor sources.\nimport { autoSizeSceneFields } from '../../scene-field-size.js';\nimport { compactReportLines, expandCompactReport, readCompactReport, filterSceneCollection, sceneCollectionFields, reportPlacementLines, initialSceneCollectionLines } from '../../compact-report.js';\nimport { diagnosticStage, sanitizeWriteTrace, DIAGNOSTIC_NOTE } from '../../diagnostics.js';\nimport { stripAuxiliarySceneReports, stripLegacyAuxiliarySceneReports } from '../../scene-body.js';\nimport { beginTurnSession, sessionTurns } from '../../slow-burn-turns.js';\nexport function createModeFeatures(unifiedHost) {\nconst toastr = unifiedHost?.toasts ?? globalThis.toastr;\n// BEGIN FEATURES\n"
    header = "import { filterSceneSources, sourcePanelField, normalizeSourceRules, sourceRulesKey, sourceRuleInstructions } from '../../scene-source-rules.js';\nimport { createSceneSourceUi } from '../../scene-source-ui.js';\n" + header
    footer = '\n// END FEATURES\n' + api + '\n}\n'
    dest = ROOT / 'modes' / kind
    dest.mkdir(parents=True, exist_ok=True)
    (dest / 'index.js').write_text(header + source + footer)
    for filename in ('settings.html', 'style.css', 'scene-detector.js'):
        data = (ROOT / 'vendor' / kind / filename).read_text()
        if kind == 'nsfw' and filename == 'settings.html':
            data = adapt_auto_html(data)
        if kind == 'nsfw' and filename == 'settings.html':
            marker = '        <label class="tns-field" for="tns-arm-mode">'
            assert data.count(marker) == 1
            data = data.replace(marker, (ROOT / 'custom-injection.html').read_text() + (ROOT / 'scene-collection.html').read_text() + marker, 1)
        if kind == 'sfw' and filename == 'settings.html':
            marker = '      <section id="tsf-panel-settings" class="tsf-panel" role="tabpanel" aria-labelledby="tsf-tab-settings" hidden>'
            assert data.count(marker) == 1
            data = data.replace(marker, marker + '\n' + (ROOT / 'scene-collection-sfw.html').read_text(), 1)
        if kind == 'sfw' and filename == 'style.css':
            data += (ROOT / 'scene-collection-sfw.css').read_text()
        if filename == 'style.css':
            # Keep original layout/semantics, tint all engine chips and cards
            # using the user's live Silly theme instead of fixed accent colors.
            for color in ('crimson', 'royalblue', '#f4a261', 'red'):
                data = data.replace(f'in srgb, {color} ', 'in srgb, var(--SmartThemeQuoteColor, currentColor) ')
        if kind == 'nsfw' and filename == 'style.css':
            data += (ROOT / 'custom-injection.css').read_text() + (ROOT / 'scene-collection.css').read_text()
        if filename == 'settings.html':
            prefix = 'tsf' if kind == 'sfw' else 'tns'
            marker = (ROOT / ('scene-collection-sfw.html' if kind == 'sfw' else 'scene-collection.html')).read_text()
            assert data.count(marker) == 1
            source_ui = (ROOT / 'scene-source-settings.html').read_text().replace('PREFIX', prefix).replace('MODE', kind.upper())
            data = data.replace(marker, marker + source_ui, 1)
            data = adapt_card_html(data, kind, (ROOT / 'card-link-usage.html').read_text())
            data = adapt_state_html(data)
        if filename == 'style.css':
            data += (ROOT / 'scene-field-size.css').read_text()
            data += (ROOT / 'scene-source.css').read_text()
        (dest / filename).write_text(data)
