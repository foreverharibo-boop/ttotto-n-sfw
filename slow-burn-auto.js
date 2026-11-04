// Pacing stages are controlled by completed logical replies, independently of
// the model's factual stage report. Keep the report untouched for scene memory.
function anchorSlowBurnStage(stage, credit = 0) {
    const meta = getChatMeta(false), settings = getSettings();
    if (!meta || !Number.isInteger(stage) || stage < 1 || stage > 6) return null;
    meta.slowBurnAutoStage = {
        version: 1, stage, credit: Math.max(0, credit),
        required: SLOW_BURN_MIN_TURNS[settings.slowBurnIntensity] ?? SLOW_BURN_MIN_TURNS.slow,
        locked: Boolean(meta.slowBurnLocked), override: meta.slowBurnStageOverride ?? null,
        baseline: beginTurnSession(getContext().chat, isPendingAssistant),
    };
    saveChatMeta();
    return meta.slowBurnAutoStage;
}

function scheduledSlowBurnState(settings = getSettings()) {
    const meta = getChatMeta(false);
    if (!settings.slowBurnEnabled || !meta?.slowBurnSessionActive || !isFullyArmed()) return null;
    if (settings.developerMode && meta.slowBurnTargetActive) {
        if (meta.slowBurnAutoStage) { meta.slowBurnAutoStage = null; saveChatMeta(); }
        return null;
    }
    const latest = assistantMessages().at(-1);
    const pending = isPendingAssistant(latest) || Boolean(latest?.gen_started && !latest.gen_finished);
    if (reportedSlowBurnStageInfo().stage === null && !(meta.slowBurnAutoStage && pending)) return null;
    const required = SLOW_BURN_MIN_TURNS[settings.slowBurnIntensity] ?? SLOW_BURN_MIN_TURNS.slow;
    const locked = Boolean(meta.slowBurnLocked), override = meta.slowBurnStageOverride ?? null;
    let schedule = meta.slowBurnAutoStage;
    const valueOf = plan => {
        const count = sessionTurns({ slowBurnSessionActive: true, slowBurnTurnSession: plan.baseline }, getContext().chat, isPendingAssistant).messages.length + plan.credit;
        const steps = plan.locked ? 0 : Math.min(6 - plan.stage, Math.floor(count / plan.required));
        return { stage: plan.stage + steps, turns: count - steps * plan.required, source: plan.locked ? 'manual' : 'scheduled' };
    };
    if (schedule?.version !== 1 || !Number.isInteger(schedule.stage) || schedule.stage < 1 || schedule.stage > 6
        || !schedule.baseline || !Number.isFinite(schedule.credit) || !(schedule.required >= 1)) {
        const initial = reportedSlowBurnStageInfo();
        if (initial.stage === null) return null;
        // Adopt at most one completed stage from older saved sessions.
        const credit = Math.min(required, consecutiveSlowBurnTurns(initial.stage));
        schedule = anchorSlowBurnStage(initial.stage, credit);
    }
    const previous = valueOf(schedule);
    const explicitStage = Number(override);
    const changedManualStage = override !== schedule.override && override !== null
        && Number.isInteger(explicitStage) && explicitStage >= 1 && explicitStage <= 6
        && explicitStage !== previous.stage;
    if (changedManualStage) {
        schedule = anchorSlowBurnStage(explicitStage);
    } else if (locked !== schedule.locked || required !== schedule.required || override !== schedule.override) {
        // Unlocking earns at most the next stage, never all the turns spent locked.
        schedule = anchorSlowBurnStage(previous.stage, Math.min(previous.turns, required));
    }
    return valueOf(schedule);
}

function slowBurnStageInfo() {
    const scheduled = scheduledSlowBurnState();
    return scheduled ? { stage: scheduled.stage, source: scheduled.source } : reportedSlowBurnStageInfo();
}
