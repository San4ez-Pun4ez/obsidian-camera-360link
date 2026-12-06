import { ItemView, Notice, WorkspaceLeaf } from "obsidian";
import type CollectionCameraPlugin from "../main";
import { CameraDevice, Shot } from "../types";
import { findDeviceByLabel, listCameras, warmUpPermissions } from "../capture/devices";
import { describeCapabilities, openStream, stopStream, streamInfo } from "../capture/stream";
import { captureStill } from "../capture/photo";
import { getPreset } from "../pipeline/preset";
import { renderToPreset, sharpnessScore } from "../pipeline/frame";
import { CaptureSession } from "../session";
import { buildBaseName, sanitizeName, stampOf, uniquePath } from "../naming";
import { ensureFolder, rawFolder, shotFolder } from "../storage";
import { resolvePlatform } from "../settings";
import { insertShots } from "../insert";

export const VIEW_TYPE_CAMERA = "collection-camera-view";

export class CameraView extends ItemView {
	plugin: CollectionCameraPlugin;
	stream: MediaStream | null = null;
	devices: CameraDevice[] = [];
	session = new CaptureSession();
	activeSide = "";
	busy = false;

	private videoEl: HTMLVideoElement | null = null;
	private statusEl: HTMLElement | null = null;
	private targetEl: HTMLElement | null = null;
	private stripEl: HTMLElement | null = null;
	private deviceSelect: HTMLSelectElement | null = null;
	private sideRow: HTMLElement | null = null;
	private shootBtn: HTMLButtonElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: CollectionCameraPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_CAMERA;
	}

	getDisplayText(): string {
		return "Collection Camera";
	}

	getIcon(): string {
		return "camera";
	}

	async onOpen(): Promise<void> {
		const root = this.contentEl;
		root.empty();
		root.addClass("cc-root");

		const header = root.createDiv({ cls: "cc-header" });
		this.deviceSelect = header.createEl("select", { cls: "dropdown cc-device" });
		this.deviceSelect.addEventListener("change", () => void this.connect());

		const refreshBtn = header.createEl("button", { text: "Обновить" });
		refreshBtn.addEventListener("click", () => void this.refreshDevices(true));

		this.statusEl = root.createDiv({ cls: "cc-status", text: "Запуск камеры..." });

		const stage = root.createDiv({ cls: "cc-stage" });
		this.videoEl = stage.createEl("video", { cls: "cc-video" });
		this.videoEl.autoplay = true;
		this.videoEl.muted = true;
		this.videoEl.playsInline = true;
		stage.createDiv({ cls: "cc-guide" });

		this.targetEl = root.createDiv({ cls: "cc-target" });

		this.sideRow = root.createDiv({ cls: "cc-sides" });
		this.renderSides();

		const actions = root.createDiv({ cls: "cc-actions" });
		this.shootBtn = actions.createEl("button", { text: "Снять", cls: "mod-cta" });
		this.shootBtn.addEventListener("click", () => void this.takeShot());

		const insertBtn = actions.createEl("button", { text: "Вставить в карточку" });
		insertBtn.addEventListener("click", () => void this.insertAll());

		const clearBtn = actions.createEl("button", { text: "Очистить сессию" });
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

	/** shows where the next file will land, before a single shot is taken */
	private renderTarget(): void {
		if (!this.targetEl) return;
		const file = this.app.workspace.getActiveFile();
		this.targetEl.empty();
		if (!file) {
			this.targetEl.setText("Активная карточка не найдена");
			return;
		}
		const platform = resolvePlatform(this.app, file, this.plugin.settings);
		const folder = this.plugin.settings.groupByPlatform
			? this.plugin.settings.photosFolder + "/" + platform
			: this.plugin.settings.photosFolder || "корень волта";
		const side = this.activeSide ? " - " + this.activeSide : "";
		this.targetEl.createDiv({ text: "Карточка: " + file.basename });
		this.targetEl.createDiv({ text: "Папка: " + folder });
		this.targetEl.createDiv({ text: "Имя: " + sanitizeName(file.basename) + " (дата время)" + side + ".jpg" });
	}

	private renderSides(): void {
		if (!this.sideRow) return;
		this.sideRow.empty();
		for (const side of this.plugin.settings.sides ?? []) {
			const btn = this.sideRow.createEl("button", { text: side, cls: "cc-side" });
			if (side === this.activeSide) btn.addClass("is-active");
			btn.addEventListener("click", () => {
				this.activeSide = this.activeSide === side ? "" : side;
				this.renderSides();
				this.renderTarget();
			});
		}
	}

	async refreshDevices(retry: boolean): Promise<void> {
		if (retry) await warmUpPermissions();
		try {
			this.devices = await listCameras();
		} catch (e) {
			this.setStatus("Не удалось получить список камер: " + String(e));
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
			this.setStatus("Камеры не найдены");
			return;
		}
		await this.connect();
	}

	async connect(): Promise<void> {
		if (!this.deviceSelect) return;
		const deviceId = this.deviceSelect.value || undefined;
		const label = this.devices.find((d) => d.deviceId === deviceId)?.label ?? "";

		stopStream(this.stream);
		this.stream = null;
		this.setStatus("Подключение...");

		try {
			this.stream = await openStream({
				deviceId,
				width: this.plugin.settings.requestWidth,
				height: this.plugin.settings.requestHeight,
			});
		} catch (e) {
			this.setStatus("Ошибка камеры: " + String(e));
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
			new Notice("Камера не подключена");
			return;
		}
		this.busy = true;
		if (this.shootBtn) this.shootBtn.disabled = true;

		try {
			const activeFile = this.app.workspace.getActiveFile();
			const noteTitle = activeFile ? activeFile.basename : "Untitled";
			const platform = resolvePlatform(this.app, activeFile, this.plugin.settings);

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
				console.warn("[collection-camera] preset render failed, saving unstyled capture", e);
			}

			const now = new Date();
			const stamp = stampOf(now);
			const base = buildBaseName(this.plugin.settings.filenameTemplate, {
				title: noteTitle,
				platform,
				date: stamp.date,
				time: stamp.time,
			});
			const sidePart = this.activeSide ? " - " + sanitizeName(this.activeSide, 40) : "";
			const name = base + sidePart;

			const finalDir = await ensureFolder(this.app, shotFolder(this.plugin.settings, platform));
			const rawDir = await ensureFolder(this.app, rawFolder(this.plugin.settings));

			const finalPath = await uniquePath(this.app, finalDir, name, ".jpg");
			const rawPath = await uniquePath(this.app, rawDir, name, ".jpg");

			await this.app.vault.createBinary(rawPath, await raw.arrayBuffer());
			await this.app.vault.createBinary(finalPath, await framed.arrayBuffer());

			const shot: Shot = {
				id: "shot-" + now.getTime() + "-" + Math.random().toString(36).slice(2, 7),
				side: this.activeSide,
				finalPath,
				rawPath,
				url: URL.createObjectURL(framed),
				createdAt: now.getTime(),
				noteTitle,
				platform,
				width,
				height,
			};
			this.session.add(shot);
			this.renderStrip();

			const score = await sharpnessScore(framed).catch(() => -1);
			if (score >= 0 && score < this.plugin.settings.sharpnessThreshold) {
				new Notice("Похоже на смаз (резкость " + score.toFixed(1) + "), стоит переснять");
			} else {
				new Notice("Сохранено: " + finalPath);
			}

			const suggested = this.session.nextSide(this.plugin.settings.sides ?? []);
			if (suggested && !this.activeSide) {
				this.activeSide = suggested;
				this.renderSides();
				this.renderTarget();
			}
		} catch (e) {
			console.error("[collection-camera] capture failed", e);
			new Notice("Ошибка съёмки: " + String(e));
		} finally {
			this.busy = false;
			if (this.shootBtn) this.shootBtn.disabled = false;
		}
	}

	private renderStrip(): void {
		if (!this.stripEl) return;
		this.stripEl.empty();
		if (!this.session.shots.length) {
			this.stripEl.createDiv({ cls: "cc-strip-empty", text: "Сессия пуста" });
			return;
		}
		for (const shot of this.session.shots) {
			const cell = this.stripEl.createDiv({ cls: "cc-cell" });
			const img = cell.createEl("img", { cls: "cc-thumb" });
			img.src = shot.url;
			img.alt = shot.finalPath;
			cell.createDiv({ cls: "cc-cell-meta", text: shot.side || shot.platform || "без стороны" });
			const remove = cell.createEl("button", { text: "×", cls: "cc-cell-remove" });
			remove.addEventListener("click", () => {
				this.session.remove(shot.id);
				this.renderStrip();
			});
		}
	}

	private async insertAll(): Promise<void> {
		const result = await insertShots(this.app, this.session.shots, this.plugin.settings);
		if (result.ok) {
			this.session.clear();
			this.renderStrip();
		}
	}

	private setStatus(text: string): void {
		if (this.statusEl) this.statusEl.setText(text);
	}
}
