/**
 * The queue of bug reports that the endpoint refused.
 *
 * A report is written because something already went wrong on the user's machine,
 * and the receiver is a small worker on a shared host: for some people it is
 * unreachable at the TLS level and every automatic report was lost without a
 * trace. A camera failure frequently does not repeat on demand, so losing the
 * report loses the evidence. What failed has to be kept and retried instead.
 *
 * The queue lives in `data.json` under `settings.reportQueue`, so it also survives
 * a restart, and it is bounded: five reports is enough to cover an outage of an
 * afternoon and small enough that the settings file stays a settings file.
 *
 * The module is pure — no Obsidian import, no timers, no storage. It decides what
 * a queue holds, how it is repaired when it is read back from disk and what a
 * flush does, which is the part worth testing; `main.ts` only wires the timer and
 * the settings write to it.
 */

import { asRecord, numberIn, stringIn } from "../capture/media";
import { deliverBugReport, type BugReport, type BugReportPoster, type SendResult } from "./log-buffer";

/** how many undelivered reports are kept; the oldest one leaves first */
export const MAX_QUEUED_REPORTS = 5;

/**
 * How often the queue is retried.
 *
 * Fifteen minutes, the same window as the flood guard: an endpoint that is down
 * is retried often enough to drain the queue within the session, and rarely
 * enough that a laptop on a bad network is not woken up for it.
 */
export const REPORT_QUEUE_FLUSH_MS = 15 * 60 * 1000;

/** who built the report: the failure hook, or the button in the settings */
export type ReportOrigin = "automatic" | "manual";

/** one report waiting for the endpoint to answer */
export interface QueuedReport {
	title: string;
	body: string;
	/** epoch milliseconds, the moment the delivery failed */
	queuedAt: number;
	origin: ReportOrigin;
}

/** the outcome of one flush */
export interface FlushResult {
	/** reports still waiting, in their original order */
	remaining: QueuedReport[];
	sent: number;
	failed: number;
	/** the issues created by this flush, in send order */
	issues: string[];
}

/** an origin read from anywhere is either known or treated as manual */
function originOf(value: string | undefined): ReportOrigin {
	return value === "automatic" ? "automatic" : "manual";
}

/** turns a prepared report into the entry the queue stores */
export function toQueuedReport(report: BugReport, origin: ReportOrigin, at: number = Date.now()): QueuedReport {
	return {
		title: String(report.title ?? ""),
		body: String(report.body ?? ""),
		queuedAt: Number.isFinite(at) ? Math.trunc(at) : Date.now(),
		origin: originOf(origin),
	};
}

/**
 * Appends one report, dropping the oldest once the queue is full.
 *
 * A new array is returned rather than the stored one being changed: the queue is
 * a settings value, and a settings value that is mutated in place is a change
 * `saveData` may never notice.
 */
export function enqueueReport(queue: QueuedReport[], entry: QueuedReport): QueuedReport[] {
	const next = [...(Array.isArray(queue) ? queue : []), entry];
	while (next.length > MAX_QUEUED_REPORTS) next.shift();
	return next;
}

/**
 * Repairs whatever was read out of `data.json`.
 *
 * The queue is written by this plugin, but the file can be edited by hand, left
 * behind by an older build or truncated by a failed write. A half-filled entry is
 * dropped instead of being posted with an empty title, and the list is cut to the
 * last five so an oversized file cannot turn into a retry loop.
 */
export function sanitizeReportQueue(value: unknown): QueuedReport[] {
	if (!Array.isArray(value)) return [];

	const out: QueuedReport[] = [];
	for (const item of value) {
		const record = asRecord(item);
		if (!record) continue;

		const title = (stringIn(record, "title") ?? "").trim();
		const body = stringIn(record, "body") ?? "";
		if (!title || !body) continue;

		out.push({
			title,
			body,
			queuedAt: numberIn(record, "queuedAt") ?? 0,
			origin: originOf(stringIn(record, "origin")),
		});
	}

	return out.slice(Math.max(0, out.length - MAX_QUEUED_REPORTS));
}

/**
 * Sends every queued report, one after another.
 *
 * Sequential on purpose: the endpoint that just failed is usually a small worker,
 * and five parallel retries against it are a way to make the outage longer. A
 * report that goes through leaves the queue; one that does not keeps its place, so
 * the order the user would have seen is preserved.
 */
export async function flushReportQueue(queue: QueuedReport[], post: BugReportPoster): Promise<FlushResult> {
	const result: FlushResult = { remaining: [], sent: 0, failed: 0, issues: [] };

	for (const entry of Array.isArray(queue) ? queue : []) {
		const delivered: SendResult = await deliverBugReport({ title: entry.title, body: entry.body }, post);
		if (delivered.status === "sent") {
			result.sent += 1;
			if (delivered.issueUrl) result.issues.push(delivered.issueUrl);
			continue;
		}
		result.failed += 1;
		result.remaining.push(entry);
	}

	return result;
}

/**
 * The address a report is posted to.
 *
 * The settings field exists so the receiver can move to a domain of the user's
 * own without a new release. Anything that is not a plain http(s) address is
 * ignored rather than posted to: an empty value, a missing scheme or a leftover
 * of another protocol would fail silently at `requestUrl`, which is exactly the
 * bug this queue was built around.
 */
export function resolveBugReportEndpoint(configured: string, fallback: string): string {
	const value = String(configured ?? "").trim();
	if (!/^https?:\/\/[^\s]+$/i.test(value)) return fallback;
	return value;
}
