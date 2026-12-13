"""Render only the visible unified mode, without re-entering the host queue."""
import re


def adapt_ui_performance(source, kind):
    prefix = 'tsf' if kind == 'sfw' else 'tns'
    def replace(old, new):
        nonlocal source
        assert old in source, (kind, old)
        source = source.replace(old, new, 1)

    replace('function diagnosticRecord(stage, data = {}, chat = diagnosticScope()) {\n    if (!diagnosticsEnabled()) return;',
            "function diagnosticRecord(stage, data = {}, chat = diagnosticScope()) {\n    if (!diagnosticsEnabled()) return;\n    if (typeof data === 'function') data = data();")
    # All of these diagnostic payloads occupy one line in the pinned adapters.
    # Stop at the call's semicolon, not at a nested Object.keys({}) expression.
    source = re.sub(r"diagnosticRecord\('([^']+)', (\{[^\n]*diagnostic(?:State|SlowBurn|Cache)[^\n]*\})\);",
                    r"diagnosticRecord('\1', () => (\2));", source)
    source = source.replace("diagnosticRecord('recording_started', diagnosticState());",
                            "diagnosticRecord('recording_started', () => diagnosticState());")
    replace('function renderDiagnostics() {\n    try {',
            f"""function renderDiagnostics() {{
    if (!modeUiVisible() || element('{prefix}-panel-settings')?.hidden
        || !element('{prefix}-panel-diagnostics')?.closest('details')?.open) return;
    try {{""")
    replace('if (box) box.value = diagnosticReport();',
            "if (box) box.value = diagnosticsEnabled() ? diagnosticReport()\n            : diagnosticRows.length ? JSON.stringify({ recording: false, events: diagnosticRows }, null, 2) : '';")
    if kind == 'nsfw':
        # Target-mode schedule resets are real pacing work, never a side effect
        # of diagnosticState() evaluating its progress snapshot.
        replace('if (slowBurnTargetProgress().active) return buildTargetSlowBurnLines();',
                'if (slowBurnTargetProgress().active) { scheduledSlowBurnState(settings); return buildTargetSlowBurnLines(); }')

    # CardInject controls live in Settings, so hiding the scene-state tab must
    # not prevent their toggle, saved selections or empty-data note from rendering.
    replace('    renderCardLinkPanel(settings);\n', '')
    # Global bans belong to Settings, not to the scene-state render pass.
    start = source.index('    // 전역 하드 리밋 목록\n')
    end = source.index('    // 스텔스 감지 점수 뷰어', start) if kind == 'nsfw' else source.index('\n}', start)
    bans = source[start:end].rstrip()
    source = source[:start].rstrip() + "\n" + source[end:]
    source += '\nfunction renderGlobalBans(settings) {\n' + bans + '\n}\n'
    start = source.index('function updateUi() {')
    end = source.index('\n}', start) + 2
    render = source[start:end]
    render = render.replace('function updateUi() {\n    unifiedHost?.uiChanged();',
                            'function renderUi({ stageOnly = false } = {}) {')
    render = render.replace('    if (!uiReady) return;', '    if (!modeUiVisible()) return;', 1)
    render = render.replace('    try {', f"""    try {{
        if (stageOnly) {{
            if (!element('{prefix}-panel-state')?.hidden) renderSlowBurnPanel(getSettings());
            updatePromptPreview();
            return;
        }}""", 1)
    render = render.replace('        renderStatePanel();\n        autoSizeSceneFields();',
                            f"        if (!element('{prefix}-panel-settings')?.hidden) {{\n"
                            "            renderCardLinkPanel(settings);\n"
                            "            renderGlobalBans(settings);\n"
                            "        }\n"
                            f"        if (!element('{prefix}-panel-state')?.hidden) renderStatePanel();")
    preview = render.index(f"        const preview = element('{prefix}-prompt-preview');")
    tail = render.index('    } catch', preview)
    render = render[:preview] + '        updatePromptPreview();\n' + render[tail:]
    helpers = f"""function modeUiVisible() {{
    if (!uiReady || typeof document === 'undefined') return false;
    const overlay = document.getElementById('ttu-overlay');
    const panel = document.getElementById('ttotto-{kind}-settings');
    return Boolean(uiReady && overlay && !overlay.hidden && panel && !panel.hidden);
}}

function updateUi() {{
    unifiedHost.uiChanged({{ kind: '{kind}', scope: 'full' }});
}}

function updateSlowBurnUi() {{
    unifiedHost.uiChanged({{ kind: '{kind}', scope: 'stage' }});
}}

function updatePromptPreview() {{
    if (!modeUiVisible() || element('{prefix}-panel-state')?.hidden) return;
    const preview = element('{prefix}-prompt-preview');
    if (!preview || preview.hidden) return;
    const prompt = unifiedHost.preview('{kind}');
    element('{prefix}-prompt-text').textContent = prompt || '(지금은 주입할 내용이 없어요)';
    refreshPromptSize(prompt);
}}

"""
    source = source[:start] + helpers + render + source[end:]
    start = source.index('    const setSlowBurnStage = (offset) => {')
    end = source.index(f"    element('{prefix}-slow-burn-auto')", start)
    source = source[:start] + source[start:end].replace('updateUi();', 'updateSlowBurnUi();') + source[end:]
    return source
