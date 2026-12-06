import type { CameraPreset } from "../types";

export interface PresetsPanelOptions {
	/** container to render into, usually the body of the controls block */
	host: HTMLElement;
	t: (key: string, vars?: Record<string, string | number>) => string;
	/** every stored preset; filtered by device label inside */
	presets: CameraPreset[];
	/** label of the connected camera, presets are scoped to it */
	deviceLabel: string;
	onApply: (presetId: string) => void;
	onDelete: (presetId: string) => void;
	onSave: (name: string) => void;
}

/**
 * Saved camera states for the current device: pick and apply, delete, or snapshot
 * the current state under a name.
 *
 * Kept separate from the controls panel because the two have different lifecycles:
 * sliders are rebuilt from `getCapabilities()` on every reconnect, while the preset
 * list changes only when the user adds or removes one.
 */
export function renderPresetsPanel(options: PresetsPanelOptions): void {
	const { host, t, deviceLabel } = options;

	const group = host.createDiv({ cls: "cc-ctl-group cc-presets" });
	group.createDiv({ cls: "cc-ctl-group-title", text: t("panel.cameraPresets") });

	const mine = (options.presets ?? []).filter((preset) => preset.deviceLabel === deviceLabel);

	const applyRow = group.createDiv({ cls: "cc-ctl-row cc-preset-row" });
	const select = applyRow.createEl("select", { cls: "dropdown cc-preset-select" });
	for (const preset of mine) {
		const option = select.createEl("option", { text: preset.name });
		option.value = preset.id;
	}

	const applyBtn = applyRow.createEl("button", { text: t("panel.presetApply") });
	applyBtn.disabled = !mine.length;
	applyBtn.addEventListener("click", () => {
		if (select.value) options.onApply(select.value);
	});

	const deleteBtn = applyRow.createEl("button", { text: t("panel.presetDelete") });
	deleteBtn.disabled = !mine.length;
	deleteBtn.addEventListener("click", () => {
		if (select.value) options.onDelete(select.value);
	});

	if (!mine.length) {
		group.createDiv({ cls: "cc-ctl-hint", text: t("panel.noPresets") });
	}

	const saveRow = group.createDiv({ cls: "cc-ctl-row cc-preset-row" });
	const nameInput = saveRow.createEl("input", { cls: "cc-preset-name" });
	nameInput.type = "text";
	nameInput.placeholder = t("panel.presetNamePlaceholder");
	nameInput.addEventListener("keydown", (evt: KeyboardEvent) => {
		// space is the capture shortcut, typing a name must not take a photo
		evt.stopPropagation();
		if (evt.key !== "Enter") return;
		evt.preventDefault();
		options.onSave(nameInput.value);
	});

	const saveBtn = saveRow.createEl("button", { text: t("panel.presetSave") });
	saveBtn.addEventListener("click", () => options.onSave(nameInput.value));
}
