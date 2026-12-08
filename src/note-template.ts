import { findGalleryCalloutInDocument } from "./gallery-plan";

/**
 * The note layout the panel button and the palette command write into a note.
 *
 * Kept free of Obsidian imports on purpose: the markup is the same one the
 * downloadable template ships, and the padding rules around a cursor are pure text
 * work, so both can be checked with plain assertions instead of a running app.
 *
 * The markup is three things a note needs to become a shooting target:
 *
 * 1. a `camera-actions` block, which the block processor turns into the two inline
 *    buttons;
 * 2. a gallery heading, so the note reads like a note;
 * 3. an **empty** `> [!cc-gallery]` callout, which every new photo goes into — the
 *    first callout found in the document wins, whatever heading it sits under, and
 *    only when there is none at all does the plugin create a section at the bottom.
 *
 * No note title is part of it: the button inserts into a note that already exists,
 * where a `# Heading` in the middle of the body is noise. The file in `templates/`
 * starts an empty note, so that one carries a title.
 */

/** markdown block that renders the inline buttons; the block processor owns the id */
export const ACTIONS_BLOCK = "camera-actions";

/** the empty callout the plugin looks for before it creates a gallery section */
export const GALLERY_CALLOUT = "> [!cc-gallery]";

/** used only when the caller passes nothing usable as a heading */
export const FALLBACK_GALLERY_HEADING = "## Gallery";

/**
 * Which halves of the layout a note already has.
 *
 * 0.8.4 wrote the whole template on every press, so pressing the button twice left
 * two `camera-actions` blocks and, worse, a second `> [!cc-gallery]` — and only the
 * first callout ever receives photos, so the second one would sit there empty
 * forever. The parts are therefore detected before anything is written, and only
 * the missing half is added.
 */
export interface TemplateParts {
	actions: boolean;
	gallery: boolean;
}

/** a fenced block whose info string is the action block id, however many fences */
const ACTIONS_FENCE = /^\s*`{3,}\s*camera-actions\b/;

/** trailing newlines are added by the callers, never carried by the markup */
function trimEnd(text: string): string {
	return text.replace(/\n+$/, "");
}

/**
 * The action block, on two lines.
 *
 * The closing fence is on a line of its own. 0.8.4 emitted ```` ```camera-actions``` ````
 * as a single line, which is not a closed fence: CommonMark reads everything up to
 * the end of the info string as the language, so the whole rest of the note — the
 * heading, the callout, the photos — became code. The two-line form is the one the
 * README and `templates/camera-note-template.md` already showed, and the one the
 * block processor expects to find.
 */
function actionsFence(): string {
	return "```" + ACTIONS_BLOCK + "\n```";
}

/** the gallery heading together with its empty callout */
function gallerySection(heading: string): string {
	const resolved = trimEnd(heading).trim() || FALLBACK_GALLERY_HEADING;
	return resolved + "\n\n" + GALLERY_CALLOUT;
}

/**
 * The markup: the action block, the gallery heading and the empty gallery callout.
 *
 * The heading comes from `resolveGalleryHeading`, so a custom heading in the
 * settings is honoured and the default follows the interface language.
 *
 * `parts` narrows it to the missing half: a note that already has `> [!cc-gallery]`
 * gets only the button block, and a note that already has the button block gets only
 * the heading and the callout.
 */
export function buildTemplateMarkup(
	heading: string,
	parts: TemplateParts = { actions: true, gallery: true },
): string {
	const chunks: string[] = [];
	if (parts.actions) chunks.push(actionsFence());
	if (parts.gallery) chunks.push(gallerySection(heading));
	return chunks.join("\n\n");
}

/**
 * What a note already contains, read from its text.
 *
 * The action block is matched on its opening fence, so both ```` ```camera-actions ````
 * and a four-backtick fence count. The callout goes through the same scanner the
 * photo insertion uses — one definition of "this note has a gallery", shared by the
 * template button and the gallery planner, so the two cannot disagree about whether
 * a note would gain a second gallery.
 */
export function templateParts(text: string): TemplateParts {
	const lines = String(text ?? "").split("\n");
	return {
		actions: lines.some((line) => ACTIONS_FENCE.test(line)),
		gallery: findGalleryCalloutInDocument(lines) !== null,
	};
}

/** the parts a note is still missing, which is what an insertion has to write */
export function missingTemplateParts(text: string): TemplateParts {
	const present = templateParts(text);
	return { actions: !present.actions, gallery: !present.gallery };
}

/**
 * What separates the markup from the text before the cursor.
 *
 * Markdown needs a blank line before a fenced block and before a heading, so a
 * cursor sitting at the end of a paragraph gains one. A blank line that is already
 * there is never doubled.
 */
function leadFor(before: string): string {
	if (!before) return "";
	if (before.endsWith("\n\n")) return "";
	if (before.endsWith("\n")) return "\n";
	return "\n\n";
}

/**
 * What separates the markup from the text after the cursor.
 *
 * The note has to end with a newline as well, otherwise the callout would be glued
 * to whatever the cursor was in front of.
 */
function tailFor(after: string): string {
	if (!after) return "\n";
	if (after.startsWith("\n\n")) return "";
	if (after.startsWith("\n")) return "\n";
	return "\n\n";
}

/**
 * The exact string `replaceSelection` has to receive for a cursor at `offset`.
 *
 * A real cursor sits on a line, usually right after the last character that was
 * typed, and pasting a block there would glue the block to that line and to the
 * text below it. The padding is therefore derived from the characters around the
 * cursor: nothing is added where a blank line already exists, and a note without a
 * trailing newline still ends with one.
 *
 * A negative, fractional or non-finite offset is clamped instead of thrown away, so
 * a stale cursor position can never corrupt the note.
 */
export function templateAtCursor(text: string, offset: number, markup: string): string {
	const body = trimEnd(markup);
	const wanted = Number.isFinite(offset) ? Math.trunc(offset) : 0;
	const safe = Math.min(Math.max(0, wanted), text.length);
	return leadFor(text.slice(0, safe)) + body + tailFor(text.slice(safe));
}

/**
 * Appends the markup to the end of a note.
 *
 * Used for a note opened in reading view, where there is no editor buffer to insert
 * into and the note file is written directly. The trailing blank lines of the note
 * are normalised first, so running the command twice does not grow the gap.
 */
export function appendTemplate(text: string, markup: string): string {
	const body = trimEnd(markup);
	const kept = trimEnd(text);
	if (!kept) return body + "\n";
	return kept + "\n\n" + body + "\n";
}
