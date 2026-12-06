import { Shot } from "./types";

/**
 * Photos taken while the panel is open. Nothing is inserted into the note until
 * the user asks, so a series of shots can be reviewed before it lands in the text.
 */
export class CaptureSession {
	shots: Shot[] = [];

	add(shot: Shot): void {
		this.shots.push(shot);
	}

	remove(id: string): void {
		const index = this.shots.findIndex((shot) => shot.id === id);
		if (index < 0) return;
		URL.revokeObjectURL(this.shots[index].url);
		this.shots.splice(index, 1);
	}

	/** tags already used in this session */
	coveredTags(): Set<string> {
		return new Set(
			this.shots
				.map((shot) => shot.tag.trim().toLowerCase())
				.filter((tag) => !!tag),
		);
	}

	/** first tag from the list that has not been used yet */
	nextTag(available: string[]): string {
		const covered = this.coveredTags();
		for (const tag of available) {
			if (!covered.has(tag.trim().toLowerCase())) return tag;
		}
		return "";
	}

	clear(): void {
		for (const shot of this.shots) URL.revokeObjectURL(shot.url);
		this.shots = [];
	}
}
