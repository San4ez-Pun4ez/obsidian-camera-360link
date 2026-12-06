/**
 * Minimal text diff used to apply an editor insertion without rewriting the whole
 * document. No Obsidian imports, so it is covered by test/text-diff.test.ts.
 */

export interface Position {
	line: number;
	ch: number;
}

export interface DiffRange {
	from: Position;
	to: Position;
	text: string;
}

function isHighSurrogate(code: number): boolean {
	return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
	return code >= 0xdc00 && code <= 0xdfff;
}

/** converts a character offset into a CodeMirror position */
export function offsetToPos(text: string, offset: number): Position {
	let line = 0;
	let ch = 0;
	const limit = Math.max(0, Math.min(offset, text.length));
	for (let i = 0; i < limit; i++) {
		if (text.charCodeAt(i) === 10) {
			line += 1;
			ch = 0;
		} else {
			ch += 1;
		}
	}
	return { line, ch };
}

/**
 * Minimal replacement that turns `before` into `after`: the common prefix and
 * suffix are trimmed away, and only the differing middle is returned.
 *
 * Applying the minimal range instead of rewriting the whole document keeps the
 * cursor and the undo history intact. The surrogate checks matter because note
 * headings carry emoji: cutting a pair in half would corrupt the character.
 */
export function diffRange(before: string, after: string): DiffRange {
	if (before === after) {
		const pos = offsetToPos(before, before.length);
		return { from: pos, to: { ...pos }, text: "" };
	}

	const maxPrefix = Math.min(before.length, after.length);
	let prefix = 0;
	while (prefix < maxPrefix && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++;
	// never split a surrogate pair: step back to its start
	while (prefix > 0 && isHighSurrogate(before.charCodeAt(prefix - 1))) prefix--;

	const maxSuffix = Math.min(before.length, after.length) - prefix;
	let suffix = 0;
	while (
		suffix < maxSuffix &&
		before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
	) {
		suffix++;
	}
	// the boundary must not land between the halves of a pair either
	while (suffix > 0 && isLowSurrogate(before.charCodeAt(before.length - suffix))) suffix--;

	return {
		from: offsetToPos(before, prefix),
		to: offsetToPos(before, before.length - suffix),
		text: after.slice(prefix, after.length - suffix),
	};
}

/**
 * Applies a diff range to a line array, mirroring CodeMirror replaceRange.
 * Used by the tests to prove that `diffRange` really reproduces the target text.
 */
export function applyDiffRange(lines: string[], range: DiffRange): string[] {
	const source = lines.slice();
	const fromLine = Math.max(0, Math.min(range.from.line, source.length - 1));
	const toLine = Math.max(fromLine, Math.min(range.to.line, source.length - 1));

	const head = source[fromLine].slice(0, range.from.ch);
	const tail = source[toLine].slice(range.to.ch);
	const parts = range.text.split("\n");

	const replaced =
		parts.length === 1
			? [head + parts[0] + tail]
			: [head + parts[0], ...parts.slice(1, -1), parts[parts.length - 1] + tail];

	return [...source.slice(0, fromLine), ...replaced, ...source.slice(toLine + 1)];
}
