import type { Section } from "./insert-plan";
import { applyPlan, findSection, headingLevel, InsertPlan, normalizeHeading } from "./insert-plan";

/**
 * Pure planning for the gallery section. No Obsidian imports, covered by
 * test/gallery-plan.test.ts and test/gallery-existing-callout.test.ts.
 *
 * The gallery is a callout, not a bare list of embeds:
 *
 * ```markdown
 * ## Gallery
 *
 * > [!cc-gallery]
 * > ![[Camera Captures/Note №1.jpg|400]]
 * >
 * > ![[Camera Captures/Note №2.jpg|400]]
 * ```
 *
 * Two details matter here.
 *
 * A callout is used because its body is still parsed as markdown, so `![[...]]`
 * embeds keep working, while `styles.css` gets a single `.callout[data-callout]`
 * element to turn into a two column grid. Plain embeds in a section cannot be
 * targeted reliably, and an HTML wrapper would stop the embeds from rendering.
 *
 * The empty `>` line between photos is not cosmetic. Obsidian joins consecutive
 * quoted lines into ONE paragraph, so `> ![[a]]` followed by `> ![[b]]` renders
 * as a single `<p>` with a `<br>`, and a grid can only place one item there.
 * Separating them with `>` produces distinct paragraphs, which is what makes the
 * two column layout actually work.
 *
 * ## The callout is found before the heading
 *
 * A template usually ships the callout already, under a heading of its own:
 *
 * ```markdown
 * ## 📸 Фотография моей копии
 *
 * > [!cc-gallery]
 * ```
 *
 * 0.8.0 looked for the configured heading first, did not find `## Галерея`, and
 * appended a whole new section at the end of the file — so the note ended up with
 * two galleries and the photo in the wrong one, below everything else. The search
 * therefore starts with a document-wide scan for `> [!cc-gallery]`: **an existing
 * callout wins, wherever it is and whatever heading it sits under**, empty or not.
 * A new section is created only when the document has no such callout at all.
 *
 * 0.8.5 applies the same rule to the manual *Insert into note*, which used to drop
 * a second gallery at the cursor even though the note had one. See
 * `sessionInsertTarget`.
 */

export const CALLOUT_TYPE = "cc-gallery";

const CALLOUT_HEADER = /^\s*>\s*\[!cc-gallery\]/i;
const QUOTE_LINE = /^\s*>/;
/** an embed line inside a callout, used to avoid inserting a second separator */
const QUOTE_EMBED = /^\s*>\s*!\[\[/;

/** start and end of the callout block, both inclusive line indexes */
export interface CalloutBlock {
	start: number;
	end: number;
}

/**
 * First gallery callout between two line indexes.
 *
 * A callout is a run of consecutive `>` lines, so the block ends at the first line
 * that is not a quote. An **empty** callout is therefore a block of exactly one
 * line — the header — which is the shape a template ships and the shape the old
 * code failed to find.
 */
function scanForCallout(lines: string[], from: number, to: number): CalloutBlock | null {
	const limit = Math.min(to, lines.length);
	for (let i = from; i < limit; i++) {
		if (!CALLOUT_HEADER.test(lines[i])) continue;
		let end = i;
		for (let j = i + 1; j < limit; j++) {
			if (!QUOTE_LINE.test(lines[j])) break;
			end = j;
		}
		return { start: i, end };
	}
	return null;
}

/** the gallery callout inside one section, if that section has one */
export function findGalleryCallout(lines: string[], section: Section): CalloutBlock | null {
	return scanForCallout(lines, section.start + 1, section.end);
}

/**
 * The first gallery callout anywhere in the note.
 *
 * This is what decides where a photo goes. The heading is only consulted when the
 * note has no callout yet, so a template that puts `> [!cc-gallery]` under its own
 * heading keeps receiving photos into that callout instead of growing a second one
 * at the bottom of the file.
 */
export function findGalleryCalloutInDocument(lines: string[]): CalloutBlock | null {
	return scanForCallout(lines, 0, lines.length);
}

/**
 * Where a manual *Insert into note* of the session has to go.
 *
 * `callout` means the note already has `> [!cc-gallery]`, so the photos belong in
 * it — the same precedence the automatic insertion has had since 0.8.1. `cursor`
 * means the note has no gallery at all, and the caret is the only instruction the
 * plugin has, so it is honoured.
 *
 * Reading view needs no special case: with no editor there is no caret to honour,
 * and the callout branch writes the file directly.
 */
export function sessionInsertTarget(lines: string[]): "callout" | "cursor" {
	return findGalleryCalloutInDocument(lines) ? "callout" : "cursor";
}

/** the `> ` prefix every callout body line needs */
export function quoteLine(text: string): string {
	return "> " + text;
}

/** a bare `>` separates two embeds into distinct paragraphs */
export const QUOTE_GAP = ">";

/**
 * Body lines for a fresh callout: header, first embed, then each following embed
 * preceded by a paragraph separator.
 */
export function calloutLines(embeds: string[]): string[] {
	const block: string[] = [quoteLine("[!" + CALLOUT_TYPE + "]")];
	embeds.forEach((embed, index) => {
		if (index > 0) block.push(QUOTE_GAP);
		block.push(quoteLine(embed));
	});
	return block;
}

/**
 * Whether a separator is needed before appending to an existing callout.
 *
 * Walking backwards from the end of the block:
 *  - a bare `>` means the separator is already there, so none is added. This is
 *    the case that used to double up: the old version skipped the gap line and
 *    then found the embed above it, concluding a gap was needed again
 *  - a photo means a separator is required
 *  - the header (or nothing) means the new photo goes straight underneath it,
 *    which is what an empty template callout needs
 */
function needsGapBeforeAppend(lines: string[], callout: CalloutBlock): boolean {
	for (let i = callout.end; i > callout.start; i--) {
		const trimmed = (lines[i] ?? "").trim();
		if (trimmed === QUOTE_GAP) return false;
		if (trimmed === "") continue;
		return QUOTE_EMBED.test(lines[i] ?? "");
	}
	return false;
}

/**
 * Appends embeds inside an existing callout, right after its last quoted line.
 * Nothing is inserted at the header itself, so `[!cc-gallery]` stays first.
 */
export function planAppendToCallout(lines: string[], callout: CalloutBlock, embeds: string[]): InsertPlan {
	const ch = (lines[callout.end] ?? "").length;
	if (!embeds.length) return { line: callout.end, ch, text: "" };

	const parts: string[] = [];
	if (needsGapBeforeAppend(lines, callout)) parts.push(QUOTE_GAP);
	embeds.forEach((embed, index) => {
		if (index > 0) parts.push(QUOTE_GAP);
		parts.push(quoteLine(embed));
	});

	return { line: callout.end, ch, text: parts.map((line) => "\n" + line).join("") };
}

/**
 * Creates a whole gallery section at the end of the note: heading, blank line,
 * callout header, then the quoted embeds.
 *
 * Used only when the note has no gallery callout anywhere, so a template with its
 * own callout never gains a second one.
 */
export function planCreateGallery(lines: string[], heading: string, embeds: string[]): InsertPlan {
	const body: string[] = [heading, "", ...calloutLines(embeds)];

	const lastLine = Math.max(0, lines.length - 1);
	const tail = lines[lastLine] ?? "";
	const prefix = lines.length === 1 && tail.trim() === "" ? "" : "\n\n";
	return { line: lastLine, ch: tail.length, text: prefix + body.join("\n") + "\n" };
}

/**
 * Text to insert after the line at `afterIndex`, given that the content must end
 * up separated from whatever follows by exactly one blank line.
 *
 * The trailing newline is only added when the next line is not already blank:
 * otherwise the existing blank line provides the separator and adding another
 * would produce a double gap, which is exactly how repeating the insertion used
 * to grow the file.
 */
function trailingFor(lines: string[], afterIndex: number): string {
	const next = lines[afterIndex + 1];
	if (next === undefined) return "\n";
	return next.trim() === "" ? "" : "\n";
}

/**
 * Full decision for one insertion, in this order:
 *
 * 1. **A gallery callout anywhere in the note** — append into it. This covers the
 *    template case: the callout may be empty and sit under any heading.
 * 2. **The configured heading, without a callout** — put the callout into that
 *    section instead of creating a second heading below it.
 * 3. **Nothing at all** — create the heading and the callout at the end.
 */
export function planGalleryInsertion(
	lines: string[],
	heading: string,
	embeds: string[],
): { plan: InsertPlan; mode: "callout" | "section" | "created" } {
	const anywhere = findGalleryCalloutInDocument(lines);
	if (anywhere) return { plan: planAppendToCallout(lines, anywhere, embeds), mode: "callout" };

	const section = findSection(lines, heading);
	if (section) {
		// heading exists but no callout yet: place it after the last content line of
		// that section, keeping one blank line above and one below
		let insertIdx = section.end;
		while (insertIdx > section.start + 1 && (lines[insertIdx - 1] ?? "").trim() === "") insertIdx -= 1;

		const lastLine = Math.max(0, insertIdx - 1);
		const block = calloutLines(embeds).join("\n");
		const trailing = trailingFor(lines, lastLine);

		return {
			plan: { line: lastLine, ch: (lines[lastLine] ?? "").length, text: "\n\n" + block + trailing },
			mode: "section",
		};
	}

	return { plan: planCreateGallery(lines, heading, embeds), mode: "created" };
}

/** applies a plan and returns the new document text */
export function applyGalleryPlan(lines: string[], plan: InsertPlan): string[] {
	return applyPlan(lines, plan);
}

export { findSection, headingLevel, normalizeHeading };
export type { InsertPlan, Section };
