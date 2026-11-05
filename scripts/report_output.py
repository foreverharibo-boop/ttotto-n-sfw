"""Report placement and optional collection guidance, independent of tag names."""


def adapt_report_output(source, kind):
    # Recognize both old saved instructions and the new production header.
    old = "content.includes('STATE REPORT: End your response with exactly one state block')"
    source = source.replace(old, "(" + old + " || content.includes('STATE REPORT: Output exactly one report of this tag type'))")
    # Also cover legacy-peer report formats; their payload schemas stay unchanged.
    old_header = 'STATE REPORT: End your response with exactly one state block in this format (single line, valid JSON). It is machine-read and hidden from the reader — include it every time:'
    source = source.replace("'" + old_header + "',", "'STATE REPORT: Output exactly one report of this tag type using the following single-line JSON schema:',\n    ...reportPlacementLines(),")
    for text in [
        'No scene state has been recorded yet. Establish it in your response and report it in the state block below.',
        'No current state has been recorded yet. Use the latest roleplay prose and report only the selected fields in the schema below. Do not reconstruct disabled fields.',
    ]:
        source = source.replace("sections.push('" + text + "');", "sections.push(...initialSceneCollectionLines(settings, '" + kind + "'));")
    # Selected legacy schemas are derived via repair=true; restore only the
    # main-response placement instructions, not the old absolute-last rule.
    for text in [
        'STATE REPORT: End your response with exactly one hidden single-line JSON state block:',
        'STATE REPORT: End the reply with exactly one hidden single-line JSON block:',
    ]:
        old = "lines[0] = '" + text + "';"
        new = "lines[0] = 'STATE REPORT: Output exactly one report of this tag type using the following single-line JSON schema:';"
        source = source.replace('if (!repair) ' + old,
            "if (!repair) { " + new + " lines.splice(2, 0, ...reportPlacementLines()); }")
        source = source.replace(old, new + "\n        lines.splice(2, 0, ...reportPlacementLines());")
    source = source.replace('with <sfw_scene> last.', 'with <sfw_scene> after <scene_state>; other extension reports may follow.')
    return source
