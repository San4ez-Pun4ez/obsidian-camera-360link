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
import { applyCameraPreset, applyControls, buildPresetFromState } from "../capture/controls";
import { getPreset } from "../pipeline/preset";
import { extForFormat, extForMime, renderToPreset, sharpnessScore } from "../pipeline/frame";
import { CaptureSession } from "../session";
import { buildBaseName, nextIndex, sanitizeName, stampOf, uniquePath } from "../naming";
import { rawFolder, shotFolder } from "../storage";
import { getStorageProvider } from "../storage-provider";
import { insertShots } from "../insert";
import { insertIntoGallery } from "../gallery-insert";
import { resolveGalleryHeading } from "../settings";
import { renderControlsPanel } from "./controls-panel";

export const VIEW_TYPE_CAMERA = "camera-360link-view";

/** options for a capture, used by the inline quick-capture button */
export interface CaptureOptions {
	/** write the photo into the note right away, regardless of the setting */
	insertImmediately?: boolean;
}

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
	private gridBtn: HTMLButtonElement | null = null;
	private stageEl: HTMLElement | null = null;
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

		// two regions: the top stays put so the preview is always visible while the
		// gimbal is being adjusted, the bottom scrolls on its own
		const top = root.createDiv({ cls: "cc-top" });
		const scroll = root.createDiv({ cls: "cc-scroll" });

		const header = top.createDiv({ cls: "cc-header" });
		this.deviceSelect = header.createEl("select", { cls: "dropdown cc-device" });
		this.deviceSelect.addEventListener("change", () => void this.connect());

		const refreshBtn = header.createEl("button", { text: this.t("panel.refresh") });
		refreshBtn.addEventListener("click", () => void this.refreshDevices(true));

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

		this.targetEl = scroll.createDiv({ cls: "cc-target" });

		this.tagRow = scroll.createDiv({ cls: "cc-sides" });
		this.renderTags();

		this.controlsHost = scroll.createDiv({ cls: "cc-controls-host" });

		const actions = scroll.createDiv({ cls: "cc-actions" });
		this.shootBtn = actions.createEl("button", { text: this.t("panel.shoot"), cls: "mod-cta" });
		this.shootBtn.addEventListener("click", () => void this.takeShot());

		const insertBtn = actions.createEl("button", { text: this.t("panel.insert") });
		insertBtn.addEventListener("click", () => void this.insertAll());

		const clearBtn = actions.createEl("button", { text: this.t("panel.clear") });
		clearBtn.addEventListener("click", () => {
			this.session.clear();
			this.renderStrip();
		});

		this.stripEl = scroll.createDiv({ cls: "cc-strip" });
		this.renderStrip();
		this.applyGridState();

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

	private renderControls(): void {
		if (!this.controlsHost) return;
		renderControlsPanel({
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

			// the inline button and the auto-insert setting both write straight into
			// the note; only the manual flow keeps photos in the strip
			const shouldInsert = options.insertImmediately ?? this.plugin.settings.autoInsert;
			let inserted = false;
			if (shouldInsert) {
				inserted = await insertIntoGallery(this.app, shot, this.plugin.settings, this.plugin.lang);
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
