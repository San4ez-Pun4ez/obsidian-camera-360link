import { ItemView, Notice, WorkspaceLeaf } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CameraDevice, Shot } from "../types";
import { findDeviceByLabel, listCameras, warmUpPermissions } from "../capture/devices";
import { describeCapabilities, openStream, stopStream, streamInfo } from "../capture/stream";
import { captureStill } from "../capture/photo";
import { getPreset } from "../pipeline/preset";
import { renderToPreset, sharpnessScore } from "../pipeline/frame";
import { CaptureSession } from "../session";
import { buildBaseName, nextIndex, sanitizeName, stampOf, uniquePath } from "../naming";
import { ensureFolder, rawFolder, shotFolder } from "../storage";
import { insertShots } from "../insert";

export const VIEW_TYPE_CAMERA = "camera-360link-view";

export class CameraView extends ItemView {
	plugin: Camera360LinkPlugin;
	stream: MediaStream | null = null;
	devices: CameraDevice[] = [];
	session = new CaptureSession();
	activeTag = "";
	busy = false;

	private videoEl: HTMLVideoElement | null = null;
	private statusEl: HTMLElement | null = null;
	private targetEl: HTMLElement | null = null;
	private stripEl: HTMLElement | null = null;
	private deviceSelect: HTMLSelectElement | null = null;
	private tagRow: HTMLElement | null = null;
	private shootBtn: HTMLButtonElement | null = null;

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

	async onOpen(): Promise<void> {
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

		await this.refreshDevices(false);
	}

	async onClose(): Promise<void> {
		stopStream(this.stream);
		this.stream = null;
		this.session.clear();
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

		const folder = shotFolder(this.plugin.settings, file) || this.t("panel.vaultRoot");
		const noteBase = sanitizeName(file.basename);
		const index = nextIndex(this.app, shotFolder(this.plugin.settings, file), noteBase);
		const tagPart = this.activeTag ? " - " + sanitizeName(this.activeTag, 40) : "";

		this.targetEl.createDiv({ text: this.t("panel.targetNote", { note: file.basename }) });
		this.targetEl.createDiv({ text: this.t("panel.targetFolder", { folder }) });
		this.targetEl.createDiv({
			text: this.t("panel.targetName", { name: noteBase + " (date time) #" + index + tagPart + ".jpg" }),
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
			this.devices = await listCameras();
		} catch (e) {
			this.setStatus(this.t("panel.deviceListError", { error: String(e) }));
			return;
		}

		if (!this.deviceSelect) return;
		this.deviceSelect.empty();
		for (const device of this.devices) {
			const option = this.deviceSelect.createEl("option", { text: device.label });
			option.value = device.deviceId;
		}

		const remembered = findDeviceByLabel(this.devices, this.plugin.settings.preferredDeviceLabel);
		const target = remembered ?? this.devices[0] ?? null;
		if (target && this.deviceSelect) this.deviceSelect.value = target.deviceId;

		if (!this.devices.length) {
			this.setStatus(this.t("panel.noCameras"));
			return;
		}
		await this.connect();
	}

	async connect(): Promise<void> {
		if (!this.deviceSelect) return;
		const deviceId = this.deviceSelect.value || undefined;
		const label = this.devices.find((device) => device.deviceId === deviceId)?.label ?? "";

		stopStream(this.stream);
		this.stream = null;
		this.setStatus(this.t("panel.connecting"));

		try {
			this.stream = await openStream({
				deviceId,
				width: this.plugin.settings.requestWidth,
				height: this.plugin.settings.requestHeight,
			});
		} catch (e) {
			this.setStatus(this.t("panel.cameraError", { error: String(e) }));
			return;
		}

		if (this.videoEl) {
			this.videoEl.srcObject = this.stream;
			try {
				await this.videoEl.play();
			} catch (e) {
				/* autoplay race, harmless */
			}
		}

		if (label && label !== this.plugin.settings.preferredDeviceLabel) {
			this.plugin.settings.preferredDeviceLabel = label;
			await this.plugin.saveSettings();
		}

		const info = streamInfo(this.stream);
		const caps = describeCapabilities(this.stream);
		const capText = caps.length ? " | UVC: " + caps.join(", ") : "";
		this.setStatus(info.width + "×" + info.height + capText + " | " + label);
		this.renderTarget();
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

			const raw = await captureStill(this.stream, this.videoEl);
			const preset = getPreset(this.plugin.settings, this.plugin.settings.presetId);
			let framed: Blob = raw;
			let width = preset.longSide;
			let height = preset.longSide;
			try {
				const rendered = await renderToPreset(raw, preset);
				framed = rendered.blob;
				width = rendered.width;
				height = rendered.height;
			} catch (e) {
				console.warn("[camera-360link] preset render failed, saving the untouched capture", e);
			}

			const now = new Date();
			const stamp = stampOf(now);
			const folder = shotFolder(this.plugin.settings, activeFile);
			const index = nextIndex(this.app, folder, noteBase);

			const base = buildBaseName(this.plugin.settings.filenameTemplate, {
				note: noteBase,
				date: stamp.date,
				time: stamp.time,
				index: String(index),
				tag: this.activeTag,
			});
			const tagPart = this.activeTag ? " - " + sanitizeName(this.activeTag, 40) : "";
			const name = base + tagPart;

			const finalDir = await ensureFolder(this.app, folder);
			const rawDir = await ensureFolder(this.app, rawFolder(this.plugin.settings, activeFile));

			const finalPath = uniquePath(this.app, finalDir, name, ".jpg");
			const rawPath = uniquePath(this.app, rawDir, name, ".jpg");

			await this.app.vault.createBinary(rawPath, await raw.arrayBuffer());
			await this.app.vault.createBinary(finalPath, await framed.arrayBuffer());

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

			const score = await sharpnessScore(framed).catch(() => -1);
			if (score >= 0 && score < this.plugin.settings.sharpnessThreshold) {
				new Notice(this.t("notice.blurry", { score: score.toFixed(1) }));
			} else {
				new Notice(this.t("notice.saved", { path: finalPath }));
			}

			const suggested = this.session.nextTag(this.plugin.settings.quickTags ?? []);
			if (suggested && !this.activeTag) {
				this.activeTag = suggested;
				this.renderTags();
				this.renderTarget();
			}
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
