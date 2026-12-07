import { ItemView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CameraDevice, Shot } from "../types";
import { findDeviceByLabel, listCameras, warmUpPermissions } from "../capture/devices";
import {
	describeCapabilities,
	OPEN_TIMEOUT_MS,
	openStreamWithTimeout,
	stopStream,
	streamInfo,
} from "../capture/stream";
import { captureStill } from "../capture/photo";
import { applyCameraPreset, applyControls, buildPresetFromState, readControls, readState } from "../capture/controls";
import { getPreset, listPresets } from "../pipeline/preset";
import { cropFractions } from "../pipeline/crop";
import { extForFormat, extForMime, renderToPreset, sharpnessScore } from "../pipeline/frame";
import { CaptureSession } from "../session";
import { buildBaseName, nextIndex, sanitizeName, stampOf, uniquePath } from "../naming";
import { rawFolder, shotFolder } from "../storage";
import { getStorageProvider } from "../storage-provider";
import { insertShots } from "../insert";
import { insertIntoGallery } from "../gallery-insert";
import { resolveGalleryHeading } from "../settings";
import { ControlsHandle, renderControlsPanel } from "./controls-panel";

export const VIEW_TYPE_CAMERA = "camera-360link-view";

/** options for a capture, used by the inline quick-capture button */
export interface CaptureOptions {
	/** write the photo into the note right away, regardless of the setting */
	insertImmediately?: boolean;
	/** explicit note to write into; the block processor passes the note it sits in */
	targetFile?: TFile | null;
}

export class CameraView extends ItemView {
	plugin: Camera360LinkPlugin;
	stream: MediaStream | null = null;
	devices: CameraDevice[] = [];
	session = new CaptureSession();
	activeTag = "";
	busy = false;
	currentLabel = "";
	/** true while the video track is open */
	running = false;

	private videoEl: HTMLVideoElement | null = null;
	private statusEl: HTMLElement | null = null;
	private targetEl: HTMLElement | null = null;
	private stripEl: HTMLElement | null = null;
	private controlsHost: HTMLElement | null = null;
	private deviceSelect: HTMLSelectElement | null = null;
	private tagRow: HTMLElement | null = null;
	private shootBtn: HTMLButtonElement | null = null;
	private gridBtn: HTMLButtonElement | null = null;
	private powerBtn: HTMLButtonElement | null = null;
	private stageEl: HTMLElement | null = null;
	private zoomBar: HTMLElement | null = null;
	private presetSelectEl: HTMLSelectElement | null = null;
	private frameEl: HTMLElement | null = null;
	private controlsHandle: ControlsHandle | null = null;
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

	async waitForReady(timeoutMs = OPEN_TIMEOUT_MS + 10000): Promise<boolean> {
		if (!this.readyPromise) return true;
		const ready = this.readyPromise.then(() => true);
		const timeout = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), timeoutMs));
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

		// two regions: the top stays put so the preview is always visible while the
		// gimbal is being adjusted, the bottom scrolls on its own
		const top = root.createDiv({ cls: "cc-top" });
		const scroll = root.createDiv({ cls: "cc-scroll" });

		const header = top.createDiv({ cls: "cc-header" });
		this.deviceSelect = header.createEl("select", { cls: "dropdown cc-device" });
		this.deviceSelect.addEventListener("change", () => void this.connect());

		this.powerBtn = header.createEl("button", { cls: "cc-power-toggle" });
		this.powerBtn.addEventListener("click", () => void this.toggleCamera());

		const refreshBtn = header.createEl("button", { text: this.t("panel.refresh") });
		refreshBtn.addEventListener("click", () => void this.refreshDevices(true, this.running));

		this.gridBtn = header.createEl("button", {
			text: this.t("panel.grid"),
			cls: "cc-grid-toggle",
			attr: { "aria-label": this.t("panel.gridTooltip"), title: this.t("panel.gridTooltip") },
		});
		this.gridBtn.addEventListener("click", () => void this.toggleGrid());

		this.statusEl = top.createDiv({ cls: "cc-status", text: this.t("panel.starting") });

		this.stageEl = top.createDiv({ cls: "cc-stage" });
		this.videoEl = this.stageEl.createEl("video", { cls: "cc-video" });
		this.videoEl.autoplay = true;
		this.videoEl.muted = true;
		this.videoEl.playsInline = true;

		this.stageEl.createDiv({ cls: "cc-guide" });
		// rule of thirds plus a centre cross, hidden by the class on the stage
		this.stageEl.createDiv({ cls: "cc-thirds" });
		this.stageEl.createDiv({ cls: "cc-crosshair" });
		// the framing frame: dims everything the preset will crop away
		this.frameEl = this.stageEl.createDiv({ cls: "cc-frame" });
		this.zoomBar = this.stageEl.createDiv({ cls: "cc-zoom-bar" });

		/*
		 * The framing preset lives here, right below the preview, because it is the
		 * one setting that is changed per shot. Going into the settings tab for it
		 * broke the rhythm of a photo session, and the overlay makes the result
		 * visible before the photo is taken.
		 */
		const framing = top.createDiv({ cls: "cc-framing" });
		framing.createSpan({ cls: "cc-framing-label", text: this.t("panel.frame") });
		this.presetSelectEl = framing.createEl("select", {
			cls: "dropdown cc-framing-select",
			attr: { title: this.t("panel.frameTooltip"), "aria-label": this.t("panel.frameTooltip") },
		});
		this.presetSelectEl.addEventListener("change", () => {
			void this.onPresetChanged(this.presetSelectEl ? this.presetSelectEl.value : "");
		});
		this.renderPresetSelect();

		this.targetEl = scroll.createDiv({ cls: "cc-target" });

		this.tagRow = scroll.createDiv({ cls: "cc-sides" });
		this.renderTags();

		this.controlsHost = scroll.createDiv({ cls: "cc-controls-host" });

		const actions = scroll.createDiv({ cls: "cc-actions" });
		this.shootBtn = actions.createEl("button", { text: this.t("panel.shoot"), cls: "mod-cta" });
		this.shootBtn.addEventListener("click", () => void this.takeShot());

		const insertBtn = actions.createEl("button", { text: this.t("panel.insert") });
		insertBtn.addEventListener("click", () => void this.insertAll());

		// photos taken before insertion worked can be re-attached from the folder
		const fillBtn = actions.createEl("button", {
			text: this.t("panel.fillGallery"),
			attr: { title: this.t("panel.fillGalleryTooltip") },
		});
		fillBtn.addEventListener("click", () => void this.plugin.fillGalleryNow());

		const clearBtn = actions.createEl("button", { text: this.t("panel.clear") });
		clearBtn.addEventListener("click", () => {
			this.session.clear();
			this.renderStrip();
		});

		this.stripEl = scroll.createDiv({ cls: "cc-strip" });
		this.renderStrip();
		this.applyGridState();
		this.updatePowerButton();
		this.applyFrameOverlay();

		this.registerDomEvent(root, "keydown", (evt: KeyboardEvent) => {
			// typing in a field or pressing space on a button must not take a photo
			if (evt.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(evt.target.tagName)) {
				return;
			}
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

		// the frame depends on the real frame size, which is only known once metadata
		// arrives; resizing the panel changes the letterboxing inside the video element
		this.registerDomEvent(this.videoEl, "loadedmetadata", () => this.applyFrameOverlay());
		this.registerDomEvent(window, "resize", () => this.applyFrameOverlay());

		// deliberately not awaited: the panel must appear immediately, the camera
		// connects in the background. Awaiting here would block the workspace while
		// getUserMedia is pending, which is exactly how the app used to freeze.
		const autostart = this.plugin.settings.autoStartCamera;
		void this.refreshDevices(false, autostart);
	}

	async onClose(): Promise<void> {
		stopStream(this.stream);
		this.stream = null;
		this.running = false;
		this.session.clear();
		this.markReady();
	}

	// ---------------------------------------------------------------- framing

	/** fills the selector from the settings, so custom presets appear as well */
	renderPresetSelect(): void {
		if (!this.presetSelectEl) return;
		this.presetSelectEl.empty();

		for (const preset of listPresets(this.plugin.settings)) {
			const label = preset.aspect > 0 ? preset.name : this.t("panel.frameOriginal");
			const option = this.presetSelectEl.createEl("option", { text: label });
			option.value = preset.id;
		}

		this.presetSelectEl.value = getPreset(this.plugin.settings, this.plugin.settings.presetId).id;
	}

	/** framing is stored in the settings, so the choice survives a restart */
	private async onPresetChanged(id: string): Promise<void> {
		if (!id) return;
		this.plugin.settings.presetId = id;
		await this.plugin.saveSettings();
		this.applyFrameOverlay();
		this.renderTarget();
		const preset = getPreset(this.plugin.settings, id);
		new Notice(this.t("notice.frameChanged", { name: preset.name }));
	}

	/**
	 * Draws the crop region over the preview: everything outside it is dimmed, so
	 * the framing is visible before the photo is taken.
	 *
	 * The maths comes from `cropFractions`, the same function the renderer uses,
	 * so the frame and the saved file cannot disagree. The video element uses
	 * `object-fit: contain`, so the drawn content can be smaller than the element;
	 * the content box is computed first and the frame is placed inside it.
	 *
	 * The rectangle only exists at runtime, so it cannot live in `styles.css`; it
	 * is written through the public `setCssStyles()` helper. Assigning
	 * `frame.style.left = …` by hand is what the review rejects, and `is-on` stays
	 * a plain CSS class.
	 */
	applyFrameOverlay(): void {
		const frame = this.frameEl;
		const video = this.videoEl;
		if (!frame || !video) return;

		const preset = getPreset(this.plugin.settings, this.plugin.settings.presetId);
		const vw = video.videoWidth;
		const vh = video.videoHeight;

		if (!(preset.aspect > 0) || !vw || !vh) {
			frame.setCssStyles({ display: "none" });
			frame.removeClass("is-on");
			return;
		}

		const elW = video.clientWidth;
		const elH = video.clientHeight;
		if (!elW || !elH) {
			frame.setCssStyles({ display: "none" });
			frame.removeClass("is-on");
			return;
		}

		const fractions = cropFractions(vw, vh, preset.aspect, preset.marginPct);
		const scale = Math.min(elW / vw, elH / vh);
		const contentW = vw * scale;
		const contentH = vh * scale;
		const offsetX = (elW - contentW) / 2 + video.offsetLeft;
		const offsetY = (elH - contentH) / 2 + video.offsetTop;

		frame.setCssStyles({
			display: "block",
			left: Math.round(offsetX + fractions.fx * contentW) + "px",
			top: Math.round(offsetY + fractions.fy * contentH) + "px",
			width: Math.round(fractions.fw * contentW) + "px",
			height: Math.round(fractions.fh * contentH) + "px",
		});
		frame.addClass("is-on");
	}

	// ---------------------------------------------------------------- camera power

	private updatePowerButton(): void {
		if (!this.powerBtn) return;
		this.powerBtn.setText(this.running ? this.t("panel.cameraOff") : this.t("panel.cameraOn"));
		const tip = this.running ? this.t("panel.cameraOffTooltip") : this.t("panel.cameraOnTooltip");
		this.powerBtn.setAttr("aria-label", tip);
		this.powerBtn.setAttr("title", tip);
		if (this.running) this.powerBtn.addClass("is-active");
		else this.powerBtn.removeClass("is-active");
	}

	private async toggleCamera(): Promise<void> {
		if (this.running) this.stopCamera();
		else await this.startCamera();
	}

	/** opens the stream for the selected device */
	async startCamera(): Promise<void> {
		if (this.running) return;
		await this.refreshDevices(false, true);
	}

	/**
	 * Releases the device completely so it does not heat up while idle. The panel
	 * itself stays open and usable: the device list and the target preview remain.
	 */
	stopCamera(): void {
		stopStream(this.stream);
		this.stream = null;
		this.running = false;
		if (this.videoEl) this.videoEl.srcObject = null;
		this.controlsHandle = null;
		if (this.controlsHost) this.controlsHost.empty();
		if (this.zoomBar) this.zoomBar.empty();
		this.setStatus(this.t("panel.cameraStopped"));
		this.updatePowerButton();
		this.applyFrameOverlay();
	}

	/** makes sure the stream is open before a capture, used by the commands */
	async ensureRunning(): Promise<void> {
		if (this.running) return;
		await this.startCamera();
	}

	// ---------------------------------------------------------------- grid

	private applyGridState(): void {
		if (!this.stageEl) return;
		if (this.plugin.settings.showGridOverlay) this.stageEl.addClass("cc-grid-on");
		else this.stageEl.removeClass("cc-grid-on");

		if (this.gridBtn) {
			if (this.plugin.settings.showGridOverlay) this.gridBtn.addClass("is-active");
			else this.gridBtn.removeClass("is-active");
		}
	}

	private async toggleGrid(): Promise<void> {
		this.plugin.settings.showGridOverlay = !this.plugin.settings.showGridOverlay;
		await this.plugin.saveSettings();
		this.applyGridState();
	}

	// ---------------------------------------------------------------- quick zoom

	/**
	 * Compact zoom control over the preview, so the framing can be nudged without
	 * expanding the full camera controls block. Only rendered when the device
	 * actually reports a zoom range.
	 *
	 * Every node here comes from an Obsidian DOM helper: `createEl` for the two
	 * buttons and `createSpan` for the readout, with the attributes passed at
	 * creation time. Building a node by hand and setting its fields afterwards is
	 * what `obsidianmd/prefer-create-el` asks to avoid.
	 */
	private renderZoomBar(): void {
		if (!this.zoomBar) return;
		this.zoomBar.empty();

		const cap = readControls(this.stream).zoom;
		if (!cap) {
			// visibility switches through the helper, never through a style field
			this.zoomBar.setCssStyles({ display: "none" });
			return;
		}
		this.zoomBar.setCssStyles({ display: "flex" });

		// one click should be visible on screen: the raw step is often 1 out of 300
		const step = Math.max(cap.step && cap.step > 0 ? cap.step : 1, Math.round((cap.max - cap.min) / 20));

		// `readState` is typed, so the zoom value needs no cast
		const current = readState(this.stream).zoom;
		const start = typeof current === "number" && Number.isFinite(current) ? current : Math.round((cap.min + cap.max) / 2);

		const minus = this.zoomBar.createEl("button", {
			text: "−",
			cls: "cc-zoom-btn",
			attr: { "aria-label": this.t("panel.zoomOut"), title: this.t("panel.zoomOut") },
		});
		const value = this.zoomBar.createSpan({ cls: "cc-zoom-value", text: String(start) });
		const plus = this.zoomBar.createEl("button", {
			text: "+",
			cls: "cc-zoom-btn",
			attr: { "aria-label": this.t("panel.zoomIn"), title: this.t("panel.zoomIn") },
		});

		const apply = (delta: number): void => {
			const now = Number(value.textContent ?? start);
			const next = Math.min(cap.max, Math.max(cap.min, Math.round(now + delta)));
			if (next === now) return;
			value.setText(String(next));
			// keep the big control block in sync without re-rendering it
			this.controlsHandle?.setValue("zoom", next);
			this.queueApply({ zoom: next });
		};

		minus.addEventListener("click", () => apply(-step));
		plus.addEventListener("click", () => apply(step));
	}

	// ---------------------------------------------------------------- target preview

	private renderTarget(): void {
		if (!this.targetEl) return;
		const file = this.app.workspace.getActiveFile() ?? this.plugin.lastMarkdownFile;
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
		const preset = getPreset(this.plugin.settings, this.plugin.settings.presetId);

		this.targetEl.createDiv({ text: this.t("panel.targetNote", { note: file.basename }) });
		this.targetEl.createDiv({ text: this.t("panel.targetFolder", { folder }) });
		this.targetEl.createDiv({
			text: this.t("panel.targetName", {
				name: noteBase + " (date time) №" + index + tagPart + "." + ext,
			}),
		});
		if (preset.aspect > 0) {
			this.targetEl.createDiv({
				cls: "cc-target-frame",
				text: this.t("panel.frame") + ": " + preset.name,
			});
		}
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

	async refreshDevices(retry: boolean, autoConnect = true): Promise<void> {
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

		if (autoConnect) {
			await this.connect();
		} else {
			this.setStatus(this.t("panel.cameraStopped"));
			this.markReady();
		}
	}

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
		this.running = false;
		this.setStatus(this.t("panel.connecting"));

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
			this.updatePowerButton();
			return;
		}
		if (opened.status === "error") {
			this.setStatus(this.t("panel.cameraError", { error: opened.error }));
			this.renderControls();
			this.updatePowerButton();
			return;
		}

		this.stream = opened.stream;
		this.running = true;

		if (this.videoEl) {
			this.videoEl.srcObject = this.stream;
			try {
				await this.videoEl.play();
			} catch {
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
		this.updatePowerButton();
		this.renderTarget();
		this.renderControls();
		this.renderZoomBar();
		this.applyFrameOverlay();
	}

	private queueApply(patch: Record<string, unknown>): void {
		if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
		this.applyTimer = window.setTimeout(() => {
			this.applyTimer = null;
			applyControls(this.stream, patch).catch((error: unknown) => {
				new Notice(this.t("notice.controlsFailed", { error: String(error) }));
			});
		}, 60);
	}

	private renderControls(): void {
		if (!this.controlsHost) return;
		this.controlsHandle = renderControlsPanel({
			host: this.controlsHost,
			stream: this.stream,
			t: (key, vars) => this.t(key, vars),
			queueApply: (patch) => this.queueApply(patch),
			presets: this.plugin.settings.cameraPresets ?? [],
			deviceLabel: this.currentLabel,
			onApplyPreset: (presetId) => void this.applyPreset(presetId),
			onDeletePreset: (presetId) => void this.deletePreset(presetId),
			onSavePreset: (name) => void this.savePreset(name),
		});
	}

	private async applyPreset(presetId: string): Promise<void> {
		const mine = (this.plugin.settings.cameraPresets ?? []).filter(
			(preset) => preset.deviceLabel === this.currentLabel,
		);
		const preset = mine.find((item) => item.id === presetId);
		if (!preset) return;
		try {
			await applyCameraPreset(this.stream, preset);
			new Notice(this.t("notice.presetApplied", { name: preset.name }));
			this.renderControls();
			this.renderZoomBar();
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

	async takeShot(options: CaptureOptions = {}): Promise<void> {
		if (this.busy) return;
		if (!this.stream) {
			new Notice(this.t("notice.cameraNotConnected"));
			return;
		}
		this.busy = true;
		if (this.shootBtn) this.shootBtn.disabled = true;

		try {
			// an explicit target wins: the block processor knows which note holds the
			// button, while the active file is unreliable once focus moved
			const activeFile =
				options.targetFile ?? this.app.workspace.getActiveFile() ?? this.plugin.lastMarkdownFile;
			const noteTitle = activeFile ? activeFile.basename : "Untitled";
			const noteBase = sanitizeName(noteTitle);
			const provider = getStorageProvider(this.app);

			const captured = await captureStill(this.stream, this.videoEl);
			const raw = captured.blob;
			let rawExt = extForMime(raw.type);
			if (rawExt === "bin") rawExt = "png";

			const preset = getPreset(this.plugin.settings, this.plugin.settings.presetId);
			let framed: Blob = raw;
			let width = preset.longSide;
			let height = preset.longSide;
			let finalExt = rawExt;

			try {
				// the global quality setting wins over the preset value, so the balance
				// between file size and detail is one slider away
				const rendered = await renderToPreset(
					raw,
					preset,
					this.plugin.settings.imageFormat,
					this.plugin.settings.imageQuality,
				);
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

			const shouldInsert = options.insertImmediately ?? this.plugin.settings.autoInsert;
			let inserted = false;
			if (shouldInsert) {
				// the manifest version is public API; the plugin registry is not, so the
				// version is passed down instead of being looked up there
				inserted = await insertIntoGallery(
					this.app,
					shot,
					this.plugin.settings,
					this.plugin.lang,
					activeFile,
					this.plugin.manifest.version,
				);
				URL.revokeObjectURL(shot.url);
			} else {
				this.session.add(shot);
				this.renderStrip();
			}

			const sourceLabel =
				captured.source === "still" ? this.t("panel.sourceStill") : this.t("panel.sourceFrame");
			const score = await sharpnessScore(framed).catch(() => -1);

			if (score >= 0 && score < this.plugin.settings.sharpnessThreshold) {
				new Notice(this.t("notice.blurry", { score: score.toFixed(1) }));
			} else if (shouldInsert && !inserted) {
				// the photo exists on disk but did not reach the note: say so instead of
				// claiming success, which is exactly what confused the first live test
				new Notice(this.t("notice.savedNotInserted", { path: finalPath }));
			} else if (inserted) {
				new Notice(
					this.t("notice.savedAndInserted", {
						heading: resolveGalleryHeading(this.plugin.settings, this.plugin.lang),
						path: finalPath,
					}),
				);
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
		const result = await insertShots(
			this.app,
			this.session.shots,
			this.plugin.settings,
			this.plugin.lang,
			this.plugin.lastMarkdownFile,
		);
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
			// the source and the alt text are passed at creation time: the helper
			// builds the whole element, so no field is assigned afterwards
			cell.createEl("img", {
				cls: "cc-thumb",
				attr: { src: shot.url, alt: shot.finalPath },
			});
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
