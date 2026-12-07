/**
 * What the gallery's delete controls look like, as data. Pure, no Obsidian
 * imports, covered by test/gallery-controls.test.ts.
 *
 * The buttons themselves need a DOM, but *which* buttons exist, which icon they
 * carry, what their accessible name is and whether they are clickable at all is
 * the part that keeps breaking. Keeping that decision here means it can be tested
 * in Node, and the renderer in `./gallery-photos` is left with wiring only.
 *
 * Two controls, two modes:
 *
 * - **single mode** — one trash button per photo in the grid, revealed on hover or
 *   keyboard focus, always enabled because the photo under it exists by definition
 * - **select mode** — one bulk trash button on the action bar, disabled while
 *   nothing is selected and labelled with the count
 */

/** the Lucide icon Obsidian ships for a delete action */
export const DELETE_ICON = "trash-2";

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export interface GalleryButtonSpec {
	/** icon id for `setIcon()`, from the Lucide set bundled with Obsidian */
	icon: string;
	/** the visible label; empty for an icon-only button */
	label: string;
	/** the accessible name, also used as the tooltip */
	title: string;
	/** false when pressing the button can do nothing */
	disabled: boolean;
}

export interface SelectionPanelSpec {
	/** `Selected: 3` */
	countLabel: string;
	/** the bulk trash button */
	remove: GalleryButtonSpec;
	/** true while select mode is on, which is what makes the bar visible */
	visible: boolean;
}

/**
 * The per-photo trash button.
 *
 * Icon only: the button sits on top of the photograph and a word next to it would
 * cover the picture. The accessible name is therefore the only thing a screen
 * reader gets, which is why it is not optional here.
 */
export function photoDeleteControl(t: Translate): GalleryButtonSpec {
	const label = t("panel.deletePhoto");
	return { icon: DELETE_ICON, label: "", title: label, disabled: false };
}

/**
 * The bulk trash button on the selection bar.
 *
 * Disabled rather than hidden at zero: a bar that appears and disappears while the
 * user is still ticking boxes is what makes a delete affordance feel like it went
 * missing. The count is part of the label so the number of photos at stake is
 * visible before the confirmation dialog opens.
 */
export function bulkDeleteControl(t: Translate, count: number): GalleryButtonSpec {
	const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
	const label = t("panel.deleteSelected", { count: safe });
	return {
		icon: DELETE_ICON,
		label,
		title: label,
		disabled: safe < 1,
	};
}

/** `Selected: 3`, the counter next to the bulk button */
export function selectionCountLabel(t: Translate, count: number): string {
	const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
	return t("panel.selectedCount", { count: safe });
}

/**
 * The whole selection bar for a given state.
 *
 * `visible` follows select mode, not the selection: the bar is the place the
 * delete button lives, so hiding it while nothing is ticked removes the control
 * exactly when the user is looking for it.
 */
export function selectionPanelSpec(t: Translate, active: boolean, count: number): SelectionPanelSpec {
	return {
		countLabel: selectionCountLabel(t, count),
		remove: bulkDeleteControl(t, count),
		visible: active,
	};
}

/** the "Select photos" toggle: its label flips to "Done" while select mode is on */
export function selectToggleSpec(t: Translate, active: boolean): GalleryButtonSpec {
	return {
		icon: active ? "check" : "check-square",
		label: active ? t("panel.selectPhotosDone") : t("panel.selectPhotos"),
		title: t("panel.selectPhotosTooltip"),
		disabled: false,
	};
}

/** the per-photo checkbox of select mode, with its state baked into the label */
export function photoCheckSpec(t: Translate, selected: boolean): GalleryButtonSpec {
	return {
		icon: "",
		label: selected ? "✓" : "",
		title: t("panel.selectPhoto"),
		disabled: false,
	};
}
