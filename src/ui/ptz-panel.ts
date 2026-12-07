import type { RangeCap } from "../capture/controls";
import {
	describePtzPreset,
	isPresetEmpty,
	MAX_PTZ_PRESETS,
	PtzAxis,
	PtzPreset,
	presetSlotName,
	StepDirection,
} from "../capture/ptz";

export interface PtzPanelOptions {
	/** container the whole block is rendered into */
	host: HTMLElement;
	t: (key: string, vars?: Record<string, string | number>) => string;
	/** the ranges the connected device actually reports */
	pan?: RangeCap;
	tilt?: RangeCap;
	zoom?: RangeCap;
	/** current zoom, used to seed the slider */
	zoomValue?: number;
	presets: PtzPreset[];
	/** one step along an axis, coalesced by the caller */
	onStep: (axis: PtzAxis, direction: StepDirection) => void;
	/** centre the gimbal and drop the digital zoom */
	onReset: () => void;
	/** an absolute zoom value from the slider */
	onZoom: (value: number) => void;
	/** move the camera to a stored slot */
	onApplyPreset: (index: number) => void;
	/** capture the current position into a slot */
	onSavePreset: (index: number) => void;
}

/** lets the caller keep the zoom slider in sync without re-rendering the block */
export interface PtzHandle {
	setZoom(value: number): void;
}

/**
 * Compact PTZ block: four arrows, a reset, a zoom slider and five preset chips.
 *
 * Everything is conditional on what the track reports. A camera without pan and
 * tilt gets no arrow pad at all, because drawing a button that the driver will
 * reject is worse than showing nothing: the user would conclude the plugin is
 * broken rather than the camera.
 *
 * The arrows are meant for a mouse click and for a Stream Deck key alike, which is
 * why every one of them has an `aria-label` and a `title`: the same button is
 * pressed by a human and by a macro.
 */
export function renderPtzPanel(options: PtzPanelOptions): PtzHandle | null {
	const { host, t } = options;
	host.empty();

	const hasPan = options.pan !== undefined;
	const hasTilt = options.tilt !== undefined;
	const hasZoom = options.zoom !== undefined;

	if (!hasPan && !hasTilt && !hasZoom) {
		host.createDiv({ cls: "cc-ptz-empty", text: t("panel.ptzUnsupported") });
		return null;
	}

	const block = host.createDiv({ cls: "cc-ptz cc-ctl-block" });

	const head = block.createDiv({ cls: "cc-ptz-head" });
	head.createSpan({ cls: "cc-ptz-title", text: t("panel.ptz") });
	const reset = head.createEl("button", {
		cls: "cc-ptz-reset",
		text: t("panel.ptzReset"),
		attr: { title: t("panel.ptzResetTooltip"), "aria-label": t("panel.ptzResetTooltip") },
	});
	reset.addEventListener("click", () => options.onReset());

	block.createDiv({ cls: "cc-ptz-hint", text: t("panel.ptzHint") });

	if (hasPan || hasTilt) {
		const pad = block.createDiv({ cls: "cc-ptz-pad" });
		/*
		 * The pad is a 3×3 grid with only the four edge-centre cells filled, which
		 * is why each button carries its own placement class: the same markup then
		 * works when only one of the two axes exists.
		 */
		const addArrow = (
			placement: string,
			label: string,
			glyph: string,
			axis: PtzAxis,
			direction: StepDirection,
			available: boolean,
		): void => {
			if (!available) return;
			const button = pad.createEl("button", {
				cls: "cc-ptz-btn " + placement,
				text: glyph,
				attr: { "aria-label": label, title: label },
			});
			button.addEventListener("click", () => options.onStep(axis, direction));
		};

		addArrow("cc-ptz-up", t("panel.ptzTiltUp"), "↑", "tilt", 1, hasTilt);
		addArrow("cc-ptz-left", t("panel.ptzPanLeft"), "←", "pan", -1, hasPan);
		addArrow("cc-ptz-right", t("panel.ptzPanRight"), "→", "pan", 1, hasPan);
		addArrow("cc-ptz-down", t("panel.ptzTiltDown"), "↓", "tilt", -1, hasTilt);
	}

	let zoomInput: HTMLInputElement | null = null;
	let zoomReadout: HTMLElement | null = null;

	if (options.zoom && hasZoom) {
		const cap = options.zoom;
		const row = block.createDiv({ cls: "cc-ptz-zoom" });
		row.createSpan({ cls: "cc-ctl-label", text: t("panel.zoom") });

		const seed =
			typeof options.zoomValue === "number" && Number.isFinite(options.zoomValue)
				? options.zoomValue
				: Math.round((cap.min + cap.max) / 2);

		const input = row.createEl("input", { cls: "cc-ctl-range cc-ptz-zoom-input" });
		input.type = "range";
		input.min = String(cap.min);
		input.max = String(cap.max);
		input.step = String(cap.step && cap.step > 0 ? cap.step : 1);
		input.value = String(seed);
		zoomInput = input;

		zoomReadout = row.createSpan({ cls: "cc-ptz-zoom-value", text: String(seed) });

		input.addEventListener("input", () => {
			const value = Number(input.value);
			if (zoomReadout) zoomReadout.setText(String(value));
			options.onZoom(value);
		});
	}

	block.createDiv({ cls: "cc-ptz-subtitle", text: t("panel.ptzPresets") });

	const chips = block.createDiv({ cls: "cc-ptz-presets" });
	for (let i = 0; i < MAX_PTZ_PRESETS; i += 1) {
		const preset = options.presets[i];
		const empty = isPresetEmpty(preset);
		const label = empty ? t("panel.ptzEmpty") : preset.name;
		const chip = chips.createEl("button", {
			cls: "cc-ptz-chip",
			text: String(i + 1),
			attr: { "aria-label": label, title: label },
		});
		if (empty) chip.addClass("is-empty");
		chip.addEventListener("click", () => options.onApplyPreset(i));
	}

	const saveRow = block.createDiv({ cls: "cc-ptz-save" });
	saveRow.createSpan({ cls: "cc-ctl-label", text: t("panel.ptzSlot") });

	const slotSelect = saveRow.createEl("select", {
		cls: "dropdown cc-ptz-slot",
		attr: { "aria-label": t("panel.ptzSlot") },
	});
	for (let i = 0; i < MAX_PTZ_PRESETS; i += 1) {
		const preset = options.presets[i];
		const state = isPresetEmpty(preset) ? t("panel.ptzEmpty") : describePtzPreset(preset);
		const option = slotSelect.createEl("option", { text: presetSlotName(i) + " · " + state });
		option.value = String(i);
	}

	const save = saveRow.createEl("button", { cls: "cc-ptz-save-btn", text: t("panel.presetSave") });
	save.addEventListener("click", () => options.onSavePreset(Number(slotSelect.value)));

	return {
		setZoom(value: number): void {
			if (zoomInput) zoomInput.value = String(value);
			if (zoomReadout) zoomReadout.setText(String(value));
		},
	};
}
