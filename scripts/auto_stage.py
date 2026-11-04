"""NSFW-only deterministic pacing over the existing logical-turn counter."""

def adapt_auto_stage(source, helper):
    def replace(old,new):
        nonlocal source
        assert old in source, old[:120]
        source=source.replace(old,new)
    replace('function slowBurnStageInfo() {', 'function reportedSlowBurnStageInfo() {')
    replace('    meta.slowBurnTurnSession = null;', '    meta.slowBurnTurnSession = null;\n    meta.slowBurnAutoStage = null;')
    replace('    meta.slowBurnTurnSession = beginTurnSession(getContext().chat, isPendingAssistant);', '    meta.slowBurnTurnSession = beginTurnSession(getContext().chat, isPendingAssistant);\n    meta.slowBurnAutoStage = null;\n    scheduledSlowBurnState(settings);')
    replace('    const turns = consecutiveSlowBurnTurns(stage, counter.messages);', '    const scheduled = scheduledSlowBurnState(settings);\n    const turns = scheduled?.turns ?? consecutiveSlowBurnTurns(stage, counter.messages);')
    replace('        maxStage: canAdvance ? Math.min(6, stage + 1) : stage,', '        maxStage: scheduled ? stage : (canAdvance ? Math.min(6, stage + 1) : stage),')
    replace("        reported: 'AI 단계 감지',", "        reported: 'AI 단계 감지',\n        scheduled: '턴 수에 따른 자동 진행',")
    replace("element('tns-slow-burn-auto').disabled = progress.source !== 'manual' && !progress.locked;", "element('tns-slow-burn-auto').disabled = !getChatMeta(false)?.slowBurnAutoStage && progress.source !== 'manual' && !progress.locked;")
    replace('        meta.slowBurnStageOverride = Math.max(1, Math.min(6, current + offset));', '        meta.slowBurnStageOverride = Math.max(1, Math.min(6, current + offset));\n        anchorSlowBurnStage(meta.slowBurnStageOverride);')
    replace("    element('tns-slow-burn-lock').addEventListener('click', () => {\n        const meta = getChatMeta();", "    element('tns-slow-burn-lock').addEventListener('click', () => {\n        const meta = getChatMeta();\n        const before = slowBurnProgress();")
    replace('            meta.slowBurnLocked = true;\n        }\n        saveChatMeta();', '            meta.slowBurnLocked = true;\n        }\n        anchorSlowBurnStage(before.stage, Math.min(before.turns, before.requiredTurns));\n        saveChatMeta();')
    replace("        meta.manualState = null;\n        meta.ignoredActs = [];", "        meta.manualState = null;\n        meta.slowBurnAutoStage = null;\n        meta.ignoredActs = [];")
    replace("{ en: 'Final phase actually reached', ko: '마지막 국면' }", "{ en: 'Final phase', ko: '마지막 국면' }")
    replace("        'HARD RULE: Advance by at most one stage per response. Never begin and complete a new stage in the same response. Add one meaningful new beat while giving the current beat room to breathe.',", "        'TURN-BASED PROGRESSION: The extension advances the current pacing stage after the configured number of completed CHARACTER replies, unless the user locks it. Follow the assigned current stage in this response; do not wait for a model-reported stage to grant permission or remain in the previous stage merely because an older report has a lower number. This assigned stage is a pacing instruction, not a claim that an event has already happened. Keep factual reports truthful.',\n        'HARD RULE: Stay within the assigned stage for this response. Add one meaningful new beat while giving the current beat room to breathe. Do not independently skip to a later stage.',")
    replace('before entering the next stage.', 'before the extension assigns the next stage.')
    return source + '\n// BEGIN slow-burn-auto.js\n' + helper + '\n// END slow-burn-auto.js\n'

def adapt_auto_html(data):
    data=data.replace('단계당 최소 ', '단계당 ')
    data=data.replace('켜는 순간부터 새 AI 답변만 세며, 같은 행동을 복사하는 기능은 아니에요. 최소 답변 수 전에는 장면 종료·마무리·애프터로 넘어가지 못해요.', '켜는 순간부터 새 AI 답변을 세며, 설정한 횟수를 채우면 다음 단계로 자동 변경돼요. 잠근 단계는 유지하고, 스와이프·재생성·이어쓰기는 추가 턴으로 세지 않아요.')
    return data
