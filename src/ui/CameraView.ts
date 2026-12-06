import { ItemView, Notice, WorkspaceLeaf } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CameraDevice, CameraPreset, Shot } from "../types";
import { findDeviceByLabel, listCameras, warmUpPermissions } from "../capture/devices";
import {
	describeCapabilities,
	OPEN_TIMEOUT_MS,
	openStreamWithTimeout,
	stopStream,
	streamInfo,
} from "../capture/stream";
import { captureStill } from "../capture/photo";
import {
	applyCameraPreset,
	applyControls,
	buildPresetFromState,
	hasAnyControl,
	RangeCap,
	readControls,
	readState,
} from "../capture/controls";
import { getPreset } from "../pipeline/preset";
import { extForFormat, extForMime, renderToPreset, sharpnessScore } from "../pipeline/frame";
import { CaptureSession } from "../session";
import { buildBaseName, nextIndex, sanitizeName, stampOf, uniquePath } from "../naming";
import { rawFolder, shotFolder } from "../storage";
import { getStorageProvider } from "../storage-provider";
import { insertShots } from "../insert";

export const VIEW_TYPE_CAMERA = "camera-360link-view";

export class CameraView extends ItemView {
	plugin: Camera360LinkPlugin;
	stream: MediaStream | null = null;
	devices: CameraDevice[] = [];
	session = new CaptureSession();
	activeTag = "";
	busy = false;
	currentLabel = "";

	private videoEl: HTMLVideoElement | null = null;
	private statusEl: HTMLElement | null = null;
	private targetEl: HTMLElement | null = null;
	private stripEl: HTMLElement | null = null;
	private controlsHost: HTMLElement | null = null;
	private deviceSelect: HTMLSelectElement | null = null;
	private tagRow: HTMLElement | null = null;
	private shootBtn: HTMLButtonElement | null = null;
	private controlInputs: Record<string, HTMLInputElement> = {};
	private applyTimer: number | null = null;

	/** resolved once the first connection attempt has finished, success or not */
	private readyPromise: Promise<void> | null = null;
	private readyResolve: (() => void) | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: Camera360LinkPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_CAMERA;
	}

	getDisplayText(): string {
		return this.plugin.t("plugin.name");
	}

	getIcon(): string {
		return "camera";
	}

	private t(key: string, vars?: Record<string, string | number>): string {
		return this.plugin.t(key, vars);
	}

	/**
	 * Resolves when the panel has finished its first connection attempt.
	 * Callers that need a ready camera (the shoot command) await this instead of
	 * guessing how long initialisation takes.
	 */
	async waitForReady(timeoutMs = OPEN_TIMEOUT_MS + 10000): Promise<boolean> {
		if (!this.readyPromise) return true;
		const ready = this.readyPromise.then(() => true);
		const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
		return Promise.race([ready, timeout]);
	}

	private initReady(): void {
		if (this.readyPromise) return;
		this.readyPromise = new Promise<void>((resolve) => {
			this.readyResolve = resolve;
		});
	}

	private markReady(): void {
		if (this.readyResolve) {
			this.readyResolve();
			this.readyResolve = null;
		}
	}

	async onOpen(): Promise<void> {
		this.initReady();

		const root = this.contentEl;
		root.empty();
		root.addClass("cc-root");

		const header = root.createDiv({ cls: "cc-header" });
		this.deviceSelect = header.createEl("select", { cls: "dropdown cc-device" });
		this.deviceSelect.addEventListener("change", () => void this.connect());

		const refreshBtn = header.createEl("button", { text: this.t("panel.refresh") });
		refreshBtn.addEventListener("click", () => void this.refreshDevices(true));

		this.statusEl = root.createDiv({ cls: "cc-status", text: this.t("panel.starting") });

		const stage = root.createDiv({ cls: "cc-stage" });
		this.videoEl = stage.createEl("video", { cls: "cc-video" });
		this.videoEl.autoplay = true;
		this.videoEl.muted = true;
		this.videoEl.playsInline = true;
		stage.createDiv({ cls: "cc-guide" });

		this.targetEl = root.createDiv({ cls: "cc-target" });

		this.tagRow = root.createDiv({ cls: "cc-sides" });
		this.renderTags();

		this.controlsHost = root.createDiv({ cls: "cc-controls-host" });

		const actions = root.createDiv({ cls: "cc-actions" });
		this.shootBtn = actions.createEl("button", { text: this.t("panel.shoot"), cls: "mod-cta" });
		this.shootBtn.addEventListener("click", () => void this.takeShot());

		const insertBtn = actions.createEl("button", { text: this.t("panel.insert") });
		insertBtn.addEventListener("click", () => void this.insertAll());

		const clearBtn = actions.createEl("button", { text: this.t("panel.clear") });
		clearBtn.addEventListener("click", () => {
			this.session.clear();
			this.renderStrip();
		});

		this.stripEl = root.createDiv({ cls: "cc-strip" });
		this.renderStrip();

		this.registerDomEvent(root, "keydown", (evt: KeyboardEvent) => {
			if (evt.key === " " && !this.busy) {
				evt.preventDefault();
				void this.takeShot();
			}
		});

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.renderTarget();
			}),
		);

		// deliberately not awaited: the panel must appear immediately, the camera
		// connects in the background. Awaiting here would block the workspace while
		// getUserMedia is pending, which is exactly how the app used to freeze.
		void this.refreshDevices(false);
	}

	async onClose(): Promise<void> {
		stopStream(this.stream);
		this.stream = null;
		this.session.clear();
		this.markReady();
	}

	/** shows where the next file will land, before a single photo is taken */
	private renderTarget(): void {
		if (!this.targetEl) return;
		const file = this.app.workspace.getActiveFile();
		this.targetEl.empty();
		if (!file) {
			this.targetEl.setText(this.t("panel.noActiveNote"));
			return;
		}

		const provider = getStorageProvider(this.app);
		const folder = shotFolder(this.plugin.settings, file) || this.t("panel.vaultRoot");
		const noteBase = sanitizeName(file.basename);
		const index = nextIndex(provider, shotFolder(this.plugin.settings, file), noteBase);
		const tagPart = this.activeTag ? " - " + sanitizeName(this.activeTag, 40) : "";
		const ext = extForFormat(this.plugin.settings.imageFormat);

		this.targetEl.createDiv({ text: this.t("panel.targetNote", { note: file.basename }) });
		this.targetEl.createDiv({ text: this.t("panel.targetFolder", { folder }) });
		this.targetEl.createDiv({
			text: this.t("panel.targetName", {
				name: noteBase + " (date time) №" + index + tagPart + "." + ext,
			}),
		});
	}

	private renderTags(): void {
		if (!this.tagRow) return;
		this.tagRow.empty();
		for (const tag of this.plugin.settings.quickTags ?? []) {
			const btn = this.tagRow.createEl("button", { text: tag, cls: "cc-side" });
			if (tag === this.activeTag) btn.addClass("is-active");
			btn.addEventListener("click", () => {
				this.activeTag = this.activeTag === tag ? "" : tag;
				this.renderTags();
				this.renderTarget();
			});
		}
	}

	async refreshDevices(retry: boolean): Promise<void> {
		if (retry) await warmUpPermissions();
		try {
			this.devices = await listCameras(this.plugin.settings.showVirtualCameras);
		} catch (e) {
			this.setStatus(this.t("panel.deviceListError", { error: String(e) }));
			this.markReady();
			return;
		}

		if (!this.deviceSelect) {
			this.markReady();
			return;
		}

		this.deviceSelect.empty();
		for (const device of this.devices) {
			const option = this.deviceSelect.createEl("option", { text: device.label });
			option.value = device.deviceId;
		}

		if (!this.devices.length) {
			this.setStatus(this.t("panel.noPhysicalCameras"));
			this.renderControls();
			this.markReady();
			return;
		}

		const remembered = findDeviceByLabel(this.devices, this.plugin.settings.preferredDeviceLabel);
		const target = remembered ?? this.devices[0] ?? null;
		if (target && this.deviceSelect) this.deviceSelect.value = target.deviceId;

		await this.connect();
	}

	/** always resolves the readiness promise, whatever path connect takes */
	async connect(): Promise<void> {
		try {
			await this.connectInternal();
		} finally {
			this.markReady();
		}
	}

	private async connectInternal(): Promise<void> {
		if (!this.deviceSelect) return;
		const deviceId = this.deviceSelect.value || undefined;
		const label = this.devices.find((device) => device.deviceId === deviceId)?.label ?? "";

		stopStream(this.stream);
		this.stream = null;
		this.setStatus(this.t("panel.connecting"));

		// a deadline here, not a bare getUserMedia: when another application holds
		// the camera, the request may never settle and the whole app stops responding
		const opened = await openStreamWithTimeout(
			{
				deviceId,
				width: this.plugin.settings.requestWidth,
				height: this.plugin.settings.requestHeight,
			},
			OPEN_TIMEOUT_MS,
		);

		if (opened.status === "busy") {
			this.setStatus(this.t("notice.cameraBusy"));
			new Notice(this.t("notice.cameraBusy"));
			this.renderControls();
			return;
		}
		if (opened.status === "error") {
			this.setStatus(this.t("panel.cameraError", { error: opened.error }));
			this.renderControls();
			return;
		}

		this.stream = opened.stream;

		if (this.videoEl) {
			this.videoEl.srcObject = this.stream;
			try {
				await this.videoEl.play();
			} catch (e) {
				/* autoplay race, harmless */
			}
		}

		this.currentLabel = label;
		if (label && label !== this.plugin.settings.preferredDeviceLabel) {
			this.plugin.settings.preferredDeviceLabel = label;
			await this.plugin.saveSettings();
		}

		const info = streamInfo(this.stream);
		const caps = describeCapabilities(this.stream);
		const capText = caps.length ? " | UVC: " + caps.join(", ") : "";
		this.setStatus(info.width + "×" + info.height + capText + " | " + label);
		this.renderTarget();
		this.renderControls();
	}

	/** debounced so dragging a slider does not flood applyConstraints */
	private queueApply(patch: Record<string, unknown>): void {
		if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
		this.applyTimer = window.setTimeout(() => {
			this.applyTimer = null;
			applyControls(this.stream, patch).catch((error) => {
				new Notice(this.t("notice.controlsFailed", { error: String(error) }));
			});
		}, 60);
	}

	private addSlider(parent: HTMLElement, key: string, labelKey: string, cap: RangeCap | undefined): void {
		if (!cap) return;
		const row = parent.createDiv({ cls: "cc-ctl-row" });
		row.createSpan({ text: this.t(labelKey), cls: "cc-ctl-label" });
		const valueEl = row.createSpan({ cls: "cc-ctl-value" });

		const input = row.createEl("input", { cls: "cc-ctl-range" });
		input.type = "range";
		input.min = String(cap.min);
		input.max = String(cap.max);
		input.step = String(cap.step && cap.step > 0 ? cap.step : 1);

		const state = readState(this.stream) as any;
		const initial = state[key];
		if (typeof initial === "number" && Number.isFinite(initial)) {
			input.value = String(initial);
		} else {
			input.value = String(Math.round((cap.min + cap.max) / 2));
		}
		valueEl.setText(input.value);
		this.controlInputs[key] = input;

		input.addEventListener("input", () => {
			valueEl.setText(input.value);
			this.queueApply({ [key]: Number(input.value) });
		});
	}

	private addModeSelect(parent: HTMLElement, key: string, labelKey: string, modes: string[] | undefined): void {
		if (!modes || !modes.length) return;
		const row = parent.createDiv({ cls: "cc-ctl-row" });
		row.createSpan({ text: this.t(labelKey), cls: "cc-ctl-label" });

		const select = row.createEl("select", { cls: "dropdown cc-ctl-select" });
		for (const mode of modes) {
			const option = select.createEl("option", { text: mode });
			option.value = mode;
		}
		const state = readState(this.stream) as any;
		if (typeof state[key] === "string" && modes.includes(state[key])) select.value = state[key];

		select.addEventListener("change", () => {
			const patch: Record<string, unknown> = { [key]: select.value };
			// switching to manual needs a concrete value, otherwise the camera keeps
			// whatever it had while auto was driving the lens
			if (key === "focusMode" && select.value === "manual") {
				const slider = this.controlInputs["focusDistance"];
				if (slider) patch.focusDistance = Number(slider.value);
			}
			if (key === "whiteBalanceMode" && select.value === "manual") {
				const slider = this.controlInputs["colorTemperature"];
				if (slider) patch.colorTemperature = Number(slider.value);
			}
			this.queueApply(patch);
		});
	}

	/** collapsible camera controls, built strictly from what the track reports */
	private renderControls(): void {
		if (!this.controlsHost) return;
		this.controlsHost.empty();
		this.controlInputs = {};

		const controls = readControls(this.stream);
		if (!hasAnyControl(controls)) {
			if (this.stream) {
				this.controlsHost.createDiv({ cls: "cc-ctl-empty", text: this.t("panel.noControls") });
			}
			return;
		}

		const details = this.controlsHost.createEl("details", { cls: "cc-ctl-block" });
		const summary = details.createEl("summary", { text: this.t("panel.controls") });
		summary.addClass("cc-ctl-summary");

		const body = details.createDiv({ cls: "cc-ctl-body" });
		body.createDiv({ cls: "cc-ctl-hint", text: this.t("panel.controlsHint") });

		const ptz = body.createDiv({ cls: "cc-ctl-group" });
		this.addSlider(ptz, "pan", "panel.pan", controls.pan);
		this.addSlider(ptz, "tilt", "panel.tilt", controls.tilt);
		this.addSlider(ptz, "zoom", "panel.zoom", controls.zoom);

		const focus = body.createDiv({ cls: "cc-ctl-group" });
		this.addModeSelect(focus, "focusMode", "panel.focusMode", controls.focusMode);
		this.addSlider(focus, "focusDistance", "panel.focusDistance", controls.focusDistance);

		const wb = body.createDiv({ cls: "cc-ctl-group" });
		this.addModeSelect(wb, "whiteBalanceMode", "panel.whiteBalanceMode", controls.whiteBalanceMode);
		this.addSlider(wb, "colorTemperature", "panel.colorTemperature", controls.colorTemperature);

		const extra = body.createDiv({ cls: "cc-ctl-group" });
		this.addSlider(extra, "brightness", "panel.brightness", controls.brightness);
		this.addSlider(extra, "contrast", "panel.contrast", controls.contrast);

		this.renderPresets(body);
	}

	/** named camera states, scoped to the currently connected device label */
	private renderPresets(parent: HTMLElement): void {
		const group = parent.createDiv({ cls: "cc-ctl-group cc-presets" });
		group.createDiv({ cls: "cc-ctl-group-title", text: this.t("panel.cameraPresets") });

		const all = this.plugin.settings.cameraPresets ?? [];
		const mine = all.filter((preset) => preset.deviceLabel === this.currentLabel);

		const applyRow = group.createDiv({ cls: "cc-ctl-row cc-preset-row" });
		const select = applyRow.createEl("select", { cls: "dropdown cc-preset-select" });
		for (const preset of mine) {
			const option = select.createEl("option", { text: preset.name });
			option.value = preset.id;
		}

		const applyBtn = applyRow.createEl("button", { text: this.t("panel.presetApply") });
		applyBtn.disabled = !mine.length;
		applyBtn.addEventListener("click", () => void this.applyPreset(select.value, mine));

		const deleteBtn = applyRow.createEl("button", { text: this.t("panel.presetDelete") });
		deleteBtn.disabled = !mine.length;
		deleteBtn.addEventListener("click", () => void this.deletePreset(select.value));

		if (!mine.length) {
			group.createDiv({ cls: "cc-ctl-hint", text: this.t("panel.noPresets") });
		}

		const saveRow = group.createDiv({ cls: "cc-ctl-row cc-preset-row" });
		const nameInput = saveRow.createEl("input", { cls: "cc-preset-name" });
		nameInput.type = "text";
		nameInput.placeholder = this.t("panel.presetNamePlaceholder");
		nameInput.addEventListener("keydown", (evt: KeyboardEvent) => {
			evt.stopPropagation();
			if (evt.key !== "Enter") return;
			evt.preventDefault();
			void this.savePreset(nameInput.value);
		});

		const saveBtn = saveRow.createEl("button", { text: this.t("panel.presetSave") });
		saveBtn.addEventListener("click", () => void this.savePreset(nameInput.value));
	}

	private async applyPreset(presetId: string, presets: CameraPreset[]): Promise<void> {
		const preset = presets.find((item) => item.id === presetId);
		if (!preset) return;
		try {
			await applyCameraPreset(this.stream, preset);
			new Notice(this.t("notice.presetApplied", { name: preset.name }));
			this.renderControls();
		} catch (error) {
			new Notice(this.t("notice.controlsFailed", { error: String(error) }));
		}
	}

	private async savePreset(rawName: string): Promise<void> {
		const name = (rawName ?? "").trim();
		if (!name) {
			new Notice(this.t("notice.presetNameRequired"));
			return;
		}
		if (!this.stream) {
			new Notice(this.t("notice.cameraNotConnected"));
			return;
		}

		const preset = buildPresetFromState(this.stream, name, this.currentLabel);
		const all = this.plugin.settings.cameraPresets ?? [];
		this.plugin.settings.cameraPresets = [...all, preset];
		await this.plugin.saveSettings();
		new Notice(this.t("notice.presetSaved", { name }));
		this.renderControls();
	}

	private async deletePreset(presetId: string): Promise<void> {
		const all = this.plugin.settings.cameraPresets ?? [];
		const preset = all.find((item) => item.id === presetId);
		if (!preset) return;
		this.plugin.settings.cameraPresets = all.filter((item) => item.id !== presetId);
		await this.plugin.saveSettings();
		new Notice(this.t("notice.presetDeleted", { name: preset.name }));
		this.renderControls();
	}

	async takeShot(): Promise<void> {
		if (this.busy) return;
		if (!this.stream) {
			new Notice(this.t("notice.cameraNotConnected"));
			return;
		}
		this.busy = true;
		if (this.shootBtn) this.shootBtn.disabled = true;

		try {
			const activeFile = this.app.workspace.getActiveFile();
			const noteTitle = activeFile ? activeFile.basename : "Untitled";
			const noteBase = sanitizeName(noteTitle);
			const provider = getStorageProvider(this.app);

			const captured = await captureStill(this.stream, this.videoEl);
			const raw = captured.blob;
			// the raw file keeps its own real format, whatever the still came back as
			let rawExt = extForMime(raw.type);
			if (rawExt === "bin") rawExt = "png";

			const preset = getPreset(this.plugin.settings, this.plugin.settings.presetId);
			let framed: Blob = raw;
			let width = preset.longSide;
			let height = preset.longSide;
			let finalExt = rawExt;

			try {
				const rendered = await renderToPreset(raw, preset, this.plugin.settings.imageFormat);
				framed = rendered.blob;
				width = rendered.width;
				height = rendered.height;
				finalExt = rendered.ext;
			} catch (e) {
				console.warn("[camera-360link] preset render failed, saving the untouched capture", e);
			}

			const now = new Date();
			const stamp = stampOf(now);
			const folder = shotFolder(this.plugin.settings, activeFile);
			const index = nextIndex(provider, folder, noteBase);

			const base = buildBaseName(this.plugin.settings.filenameTemplate, {
				note: noteBase,
				date: stamp.date,
				time: stamp.time,
				index: String(index),
				tag: this.activeTag,
			});
			const tagPart = this.activeTag ? " - " + sanitizeName(this.activeTag, 40) : "";
			const name = base + tagPart;

			const finalDir = await provider.ensureFolder(folder);
			const rawDir = await provider.ensureFolder(rawFolder(this.plugin.settings, activeFile));

			const finalPath = uniquePath(provider, finalDir, name, finalExt);
			const rawPath = uniquePath(provider, rawDir, name, rawExt);

			await provider.write(rawPath, await raw.arrayBuffer());
			await provider.write(finalPath, await framed.arrayBuffer());

			const shot: Shot = {
				id: "shot-" + now.getTime() + "-" + Math.random().toString(36).slice(2, 7),
				tag: this.activeTag,
				finalPath,
				rawPath,
				url: URL.createObjectURL(framed),
				createdAt: now.getTime(),
				noteTitle,
				folder: finalDir,
				width,
				height,
			};
			this.session.add(shot);
			this.renderStrip();

			const sourceLabel =
				captured.source === "still" ? this.t("panel.sourceStill") : this.t("panel.sourceFrame");
			const score = await sharpnessScore(framed).catch(() => -1);
			if (score >= 0 && score < this.plugin.settings.sharpnessThreshold) {
				new Notice(this.t("notice.blurry", { score: score.toFixed(1) }));
			} else {
				new Notice(
					this.t("notice.saved", {
						path: finalPath,
						source: sourceLabel,
						device: this.currentLabel || "?",
					}),
				);
			}

			const suggested = this.session.nextTag(this.plugin.settings.quickTags ?? []);
			if (suggested && !this.activeTag) {
				this.activeTag = suggested;
				this.renderTags();
			}
			this.renderTarget();
		} catch (e) {
			console.error("[camera-360link] capture failed", e);
			new Notice(this.t("notice.captureFailed", { error: String(e) }));
		} finally {
			this.busy = false;
			if (this.shootBtn) this.shootBtn.disabled = false;
		}
	}

	async insertAll(): Promise<void> {
		const result = await insertShots(this.app, this.session.shots, this.plugin.settings, this.plugin.lang);
		if (result.ok) {
			this.session.clear();
			this.renderStrip();
		}
	}

	private renderStrip(): void {
		if (!this.stripEl) return;
		this.stripEl.empty();
		if (!this.session.shots.length) {
			this.stripEl.createDiv({ cls: "cc-strip-empty", text: this.t("panel.sessionEmpty") });
			return;
		}
		for (const shot of this.session.shots) {
			const cell = this.stripEl.createDiv({ cls: "cc-cell" });
			const img = cell.createEl("img", { cls: "cc-thumb" });
			img.src = shot.url;
			img.alt = shot.finalPath;
			cell.createDiv({ cls: "cc-cell-meta", text: shot.tag || this.t("panel.noTag") });
			const remove = cell.createEl("button", {
				text: "×",
				cls: "cc-cell-remove",
				attr: { "aria-label": this.t("panel.remove"), title: this.t("panel.remove") },
			});
			remove.addEventListener("click", () => {
				this.session.remove(shot.id);
				this.renderStrip();
			});
		}
	}

	private setStatus(text: string): void {
		if (this.statusEl) this.statusEl.setText(text);
	}
}
