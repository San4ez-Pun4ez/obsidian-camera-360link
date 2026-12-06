/**
 * Pure helpers for the diagnostics report body. No Obsidian imports, so the
 * marker format is covered by unit tests instead of being checked by eye.
 *
 * The run writes the report incrementally. While it is still working, the file
 * carries a trailing marker with the start time and the last step reached, so a
 * run that dies halfway leaves a readable trail instead of a stale report from a
 * previous attempt.
 */

export const IN_PROGRESS_PATTERN = /_\[run in progress, started ([^,]+), last step: ([\s\S]*?)\]_/;

export function buildReportBody(
	lines: string[],
	startedAt: string,
	step: string,
	finished: boolean,
): string {
	const body = lines.join("\n");
	if (finished) return body;
	return body + "\n\n---\n\n_[run in progress, started " + startedAt + ", last step: " + step + "]_";
}

/** true when the file on disk belongs to a run that never finished */
export function isReportInProgress(body: string): boolean {
	return IN_PROGRESS_PATTERN.test(body ?? "");
}

/** start stamp written by a run that never finished, null when the report is complete */
export function extractStarted(body: string): string | null {
	const match = IN_PROGRESS_PATTERN.exec(body ?? "");
	return match ? match[1].trim() : null;
}

/** last step reached by a run that never finished, null when the report is complete */
export function extractLastStep(body: string): string | null {
	const match = IN_PROGRESS_PATTERN.exec(body ?? "");
	return match ? match[2].trim() : null;
}
