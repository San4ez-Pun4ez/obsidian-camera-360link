/**
 * Pure folder list matching. No Obsidian imports, covered by
 * test/folder-match.test.ts.
 *
 * The setting is a multiline text field: one folder per line. Values are
 * normalized so that leading slashes, trailing slashes, doubled slashes and
 * Windows backslashes cannot break the comparison, and nested subfolders match
 * their parent.
 */

/** splits the setting into clean folder paths */
export function normalizeFolderList(raw: string): string[] {
	return (raw ?? "")
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
		.map((line) =>
			line
				.replace(/\\/g, "/")
				// a stray "Collection\\Sub" must not become "Collection//Sub"
				.replace(/\/{2,}/g, "/")
				.replace(/^\/+/, "")
				.replace(/\/+$/, ""),
		)
		.filter((line) => line.length > 0);
}

/**
 * True when the note lives in one of the folders, or in any nested subfolder.
 * A note at `Projects/Alpha/Note.md` matches the folder `Projects/Alpha`, and
 * also the folder `Projects`.
 */
export function isInFolders(filePath: string, folders: string[]): boolean {
	if (!filePath || !folders.length) return false;
	const path = filePath
		.replace(/\\/g, "/")
		.replace(/\/{2,}/g, "/")
		.replace(/^\/+/, "");
	for (const folder of folders) {
		if (path === folder) return true;
		if (path.startsWith(folder + "/")) return true;
	}
	return false;
}

/** convenience wrapper for the raw multiline setting */
export function matchesFolderList(filePath: string, rawList: string): boolean {
	return isInFolders(filePath, normalizeFolderList(rawList));
}
