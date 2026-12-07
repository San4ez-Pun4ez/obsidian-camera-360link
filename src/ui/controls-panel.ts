import type { CameraPreset } from "../types";
import {
	CameraModeKey,
	CameraNumberKey,
	hasAnyControl,
	RangeCap,
	readControls,
	readState,
	resetCameraPatch,
} from "../capture/controls";
import { renderPresetsPanel } from "./presets-panel";

export interface ControlsPanelOptions {
	/** container the whole collapsible block is rendered into */
	host: HTMLElement;
	stream: MediaStream | null;
	t: (key: string, vars?: Record<string, string | number>) => string;
	/** applies a partial constraint set, debounced by the caller */
	queueApply: (patch: Record<string, unknown>) => void;
	presets: CameraPreset[];
	deviceLabel: string;
	onApplyPreset: (presetId: string) => void;
	onDeletePreset: (presetId: string) => void;
	onSavePreset: (name: string) => void;
}

/**
 * Handle returned to the caller so external widgets (the quick zoom buttons near
 * the preview) can keep the internal sliders in sync without re-rendering the
 * whole block and losing its expanded state.
 */
export interface ControlsHandle {
	setValue(key: string, value: number): void;
}

/**
 * Collapsible camera controls, built strictly from what the connected track
 * reports. A device without pan and tilt gets no PTZ group at all, so no slider
 * can ever be shown for a control the camera does not have.
 *
 * The current values come from `readState`, which is typed as `CameraState`, so a
 * slider reads `state.zoom` instead of casting the settings object to `any`.
 */
export function renderControlsPanel(options: ControlsPanelOptions): ControlsHandle | null {
	const { host, stream, t, queueApply } = options;
	host.empty();

	const controls = readControls(stream);
	if (!hasAnyControl(controls)) {
		if (stream) host.createDiv({ cls: "cc-ctl-empty", text: t("panel.noControls") });
		return null;
	}

	const state = readState(stream);

	/** current slider elements, needed when a mode select switches to manual */
	const inputs: Record<string, HTMLInputElement> = {};
	const values: Record<string, HTMLElement> = {};

	const addSlider = (parent: HTMLElement, key: CameraNumberKey, labelKey: string, cap: RangeCap | undefined): void => {
		if (!cap) return;
		const row = parent.createDiv({ cls: "cc-ctl-row" });
		row.createSpan({ text: t(labelKey), cls: "cc-ctl-label" });
		const valueEl = row.createSpan({ cls: "cc-ctl-value" });

		const input = row.createEl("input", { cls: "cc-ctl-range" });
		input.type = "range";
		input.min = String(cap.min);
		input.max = String(cap.max);
		input.step = String(cap.step && cap.step > 0 ? cap.step : 1);

		const initial = state[key];
		if (typeof initial === "number" && Number.isFinite(initial)) {
			input.value = String(initial);
		} else {
			input.value = String(Math.round((cap.min + cap.max) / 2));
		}
		valueEl.setText(input.value);
		inputs[key] = input;
		values[key] = valueEl;

		input.addEventListener("input", () => {
			valueEl.setText(input.value);
			queueApply({ [key]: Number(input.value) });
		});
	};

	const selects: Record<string, HTMLSelectElement> = {};

	const addModeSelect = (
		parent: HTMLElement,
		key: CameraModeKey,
		labelKey: string,
		modes: string[] | undefined,
	): void => {
		if (!modes || !modes.length) return;
		const row = parent.createDiv({ cls: "cc-ctl-row" });
		row.createSpan({ text: t(labelKey), cls: "cc-ctl-label" });

		const select = row.createEl("select", { cls: "dropdown cc-ctl-select" });
		for (const mode of modes) {
			const option = select.createEl("option", { text: mode });
			option.value = mode;
		}
		const current = state[key];
		if (typeof current === "string" && modes.includes(current)) select.value = current;

		select.addEventListener("change", () => {
			const patch: Record<string, unknown> = { [key]: select.value };
			// switching to manual needs a concrete value, otherwise the camera keeps
			// whatever auto had settled on and the slider stops describing reality
			if (key === "focusMode" && select.value === "manual") {
				const slider = inputs["focusDistance"];
				if (slider) patch.focusDistance = Number(slider.value);
			}
			if (key === "whiteBalanceMode" && select.value === "manual") {
				const slider = inputs["colorTemperature"];
				if (slider) patch.colorTemperature = Number(slider.value);
			}
			queueApply(patch);
		});
		selects[key] = select;
	};

	const details = host.createEl("details", { cls: "cc-ctl-block" });
	const summary = details.createEl("summary", { text: t("panel.controls") });
	summary.addClass("cc-ctl-summary");

	const body = details.createDiv({ cls: "cc-ctl-body" });
	body.createDiv({ cls: "cc-ctl-hint", text: t("panel.controlsHint") });

	const ptz = body.createDiv({ cls: "cc-ctl-group" });
	addSlider(ptz, "pan", "panel.pan", controls.pan);
	addSlider(ptz, "tilt", "panel.tilt", controls.tilt);
	addSlider(ptz, "zoom", "panel.zoom", controls.zoom);

	const focus = body.createDiv({ cls: "cc-ctl-group" });
	addModeSelect(focus, "focusMode", "panel.focusMode", controls.focusMode);
	addSlider(focus, "focusDistance", "panel.focusDistance", controls.focusDistance);

	const wb = body.createDiv({ cls: "cc-ctl-group" });
	addModeSelect(wb, "whiteBalanceMode", "panel.whiteBalanceMode", controls.whiteBalanceMode);
	addSlider(wb, "colorTemperature", "panel.colorTemperature", controls.colorTemperature);

	const extra = body.createDiv({ cls: "cc-ctl-group" });
	addSlider(extra, "brightness", "panel.brightness", controls.brightness);
	addSlider(extra, "contrast", "panel.contrast", controls.contrast);

	/*
	 * A stray digital zoom is the most common way a photo session goes wrong: one
	 * accidental click crops the sensor and every following photo is soft. The reset
	 * undoes that, centres the gimbal and hands focus and white balance back to the
	 * camera, and it updates the sliders in place so the block does not collapse.
	 */
	const resetRow = body.createDiv({ cls: "cc-ctl-group cc-ctl-reset" });
	const resetBtn = resetRow.createEl("button", {
		text: t("panel.resetControls"),
		cls: "cc-ctl-reset-btn",
		attr: { title: t("panel.resetControlsTooltip") },
	});
	resetBtn.addEventListener("click", () => {
		const patch = resetCameraPatch(controls);
		if (!Object.keys(patch).length) return;
		queueApply(patch);
		for (const key of Object.keys(patch)) {
			const value = patch[key];
			if (typeof value !== "number") continue;
			const input = inputs[key];
			if (!input) continue;
			input.value = String(value);
			const label = values[key];
			if (label) label.setText(String(value));
		}
		for (const key of Object.keys(patch)) {
			if (key !== "focusMode" && key !== "whiteBalanceMode") continue;
			const select = selects[key];
			const value = patch[key];
			if (select && typeof value === "string") select.value = value;
		}
	});

	renderPresetsPanel({
		host: body,
		t,
		presets: options.presets,
		deviceLabel: options.deviceLabel,
		onApply: options.onApplyPreset,
		onDelete: options.onDeletePreset,
		onSave: options.onSavePreset,
	});

	return {
		setValue(key: string, value: number): void {
			const input = inputs[key];
			if (!input) return;
			input.value = String(value);
			const label = values[key];
			if (label) label.setText(String(value));
		},
	};
}
