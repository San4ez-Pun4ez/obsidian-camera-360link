import { Shot } from "./types";

/**
 * Shots taken while the panel is open. Nothing is inserted into the note until
 * the user says so, which is the whole point: an item needs 3-6 photos and the
 * upstream plugin closed its modal after every single one.
 */
export class CaptureSession {
	shots: Shot[] = [];

	add(shot: Shot): void {
		this.shots.push(shot);
	}

	remove(id: string): void {
		const idx = this.shots.findIndex((s) => s.id === id);
		if (idx < 0) return;
		URL.revokeObjectURL(this.shots[idx].url);
		this.shots.splice(idx, 1);
	}

	coveredSides(): Set<string> {
		return new Set(
			this.shots
				.map((s) => s.side.trim().toLowerCase())
				.filter((s) => !!s),
		);
	}

	/** next side that has no shot yet, used to preselect the chip after a capture */
	nextSide(available: string[]): string {
		const covered = this.coveredSides();
		for (const side of available) {
			if (!covered.has(side.trim().toLowerCase())) return side;
		}
		return "";
	}

	clear(): void {
		for (const shot of this.shots) URL.revokeObjectURL(shot.url);
		this.shots = [];
	}
}
