import { Notice, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { CameraView, VIEW_TYPE_CAMERA } from "./ui/CameraView";
import { Camera360LinkSettingTab } from "./ui/SettingsTab";
import { decorateGalleryPhotos } from "./ui/gallery-photos";
import {
	CollectionCameraSettings,
	DEFAULT_SETTINGS,
	migrateSettings,
	resolveGalleryHeading,
} from "./settings";
import { Lang, resolveLang, translate } from "./i18n";
import { runDiagnostics } from "./diagnostics";
import { matchesFolderList, normalizeFolderList } from "./folder-match";
import { getStorageProvider } from "./storage-provider";
import { shotFolder } from "./storage";
import { sanitizeName } from "./naming";
import { missingPhotos, notePhotos } from "./gallery-fill";
import { insertFilesIntoGallery } from "./gallery-insert";
import { resolvePresetForPath } from "./preset-rules";
import { getPreset, listPresets } from "./pipeline/preset";

/** markdown block that renders the two inline buttons inside a note or template */
export const ACTIONS_BLOCK = "camera-actions";

export default class Camera360LinkPlugin extends Plugin {
	settings: CollectionCameraSettings = { ...DEFAULT_SETTINGS };
	lang: Lang = "en";
	/** last note the user worked in, kept so panel buttons can insert into it */
	lastMarkdownFile: TFile | null = null;

	async onload(): Promise<void> {
		/*
		 * The ribbon icon is registered before anything that can fail. A failing
		 * loadData used to abort the rest of onload, which left the plugin with no
		 * icon on the left ribbon until a command happened to re-run it.
		 */
		this.addRibbonIcon("camera", "Camera 360Link", () => void this.activateView());

		try {
			await this.loadSettings();
		} catch (e) {
			console.error("[camera-360link] could not load settings, using defaults", e);
			this.settings = { ...DEFAULT_SETTINGS };
		}
		this.lang = resolveLang(this.settings.language);
		this.lastMarkdownFile = this.app.workspace.getActiveFile();

		this.registerView(VIEW_TYPE_CAMERA, (leaf: WorkspaceLeaf) => new CameraView(leaf, this));

		/*
		 * Command ids are bare, without the plugin id as a prefix. Obsidian already
		 * namespaces every command with the plugin id, and a repeated prefix shows up
		 * twice in the hotkey list ("Camera 360Link: Camera 360Link: shoot").
		 */
		this.addCommand({
			id: "open-capture-panel",
			name: this.t("cmd.openPanel"),
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: "shoot",
			name: this.t("cmd.shoot"),
			callback: () => void this.shootNow(),
		});

		this.addCommand({
			id: "insert-session",
			name: this.t("cmd.insert"),
			callback: () => void this.insertNow(),
		});

		/*
		 * The recovery path for photos that are already on disk: a broken insertion
		 * left whole shoots unattached, and re-shooting a physical collection is not
		 * an option. The command re-attaches them by scanning the captures folder.
		 */
		this.addCommand({
			id: "fill-gallery",
			name: this.t("cmd.fillGallery"),
			callback: () => void this.fillGalleryNow(),
		});

		this.addCommand({
			id: "toggle-camera",
			name: this.t("cmd.toggleCamera"),
			callback: () => void this.toggleCameraNow(),
		});

		this.addCommand({
			id: "diagnostics",
			name: this.t("cmd.diagnostics"),
			callback: async () => {
				const report = await runDiagnostics(this.app, this.settings, this.lang, this.manifest.version);
				console.log("[camera-360link] diagnostics\n" + report);
			},
		});

		/*
		 * The block processor receives the path of the note it lives in, which is a
		 * far better insertion target than guessing from the workspace: the click
		 * moves focus away from the editor, so the active view is unreliable.
		 */
		this.registerMarkdownCodeBlockProcessor(ACTIONS_BLOCK, (_source, el, ctx) => {
			this.renderActionsBlock(el, ctx.sourcePath);
		});

		/*
		 * Photos in the gallery get a selection checkbox and a remove button. A
		 * markdown post processor is the only place where the rendered embed is
		 * reachable together with the path of the note it belongs to, and
		 * `ctx.sourcePath` is what makes the deletion target unambiguous.
		 */
		this.registerMarkdownPostProcessor((el, ctx) => {
			decorateGalleryPhotos(el, this, ctx.sourcePath);
		});

		/*
		 * Event handlers only. Nothing here opens the camera, opens the panel or
		 * touches the network on startup: with the panel closed and the folder
		 * autostart off, loading the plugin costs one settings read and the
		 * registrations above. The device is opened by the panel, on demand, or by a
		 * folder rule the user explicitly enabled.
		 */
		this.registerEvent(
			this.app.workspace.on("file-open", (file) => {
				void this.onActiveFileChanged(file);
			}),
		);
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				void this.onActiveFileChanged(this.app.workspace.getActiveFile());
			}),
		);

		this.addSettingTab(new Camera360LinkSettingTab(this.app, this));
	}

	/**
	 * Remembers the last note, applies the framing preset of its folder, and then
	 * the camera rules:
	 *  - a note inside the configured folders opens the panel and starts the stream
	 *  - a note outside them stops the stream, so the camera does not heat up
	 */
	private async onActiveFileChanged(file: TFile | null): Promise<void> {
		if (file && file.extension === "md") this.lastMarkdownFile = file;
		if (!file) return;

		// the framing rule must run even when no camera folder is configured, so it
		// is applied before the early return below
		if (file.extension === "md") await this.applyPresetRuleFor(file);

		const folders = normalizeFolderList(this.settings.autoStartFolders);
		if (!folders.length) return;

		const inside = matchesFolderList(file.path, this.settings.autoStartFolders);

		if (this.settings.autoStartOnFolder && inside) {
			const view = await this.ensureView();
			if (view) {
				await view.ensureRunning();
			}
			return;
		}

		if (this.settings.autoStopOnLeave && !inside) {
			this.getView()?.stopCamera();
		}
	}

	/**
	 * Switches the framing preset when the note sits in a folder that has a rule.
	 *
	 * The rule is resolved against the effective preset list, so a rule pointing at
	 * a pack preset simply does not fire while the pack is off, instead of falling
	 * back to the first preset and resetting the choice silently.
	 *
	 * The selector and the frame overlay are refreshed only when the panel is open:
	 * with no panel there is nothing to redraw, and the next open reads the setting.
	 */
	private async applyPresetRuleFor(file: TFile): Promise<void> {
		const rules = this.settings.presetFolderRules ?? [];
		if (!rules.length) return;

		const available = listPresets(this.settings).map((preset) => preset.id);
		const chosen = resolvePresetForPath(file.path, rules, available);
		if (!chosen || chosen === this.settings.presetId) return;

		this.settings.presetId = chosen;
		await this.saveSettings();

		const view = this.getView();
		if (view) {
			view.renderPresetSelect();
			view.applyFrameOverlay();
		}

		new Notice(this.t("notice.presetAutoSwitched", { name: getPreset(this.settings, chosen).name }));
	}

	/**
	 * Two buttons inside a note: quick capture writes a photo straight into the
	 * gallery section, setup opens the side panel for manual adjustment.
	 *
	 * `sourcePath` comes from the block processor and points at the note containing
	 * the block, so the photo lands there even if the panel had focus before.
	 */
	private renderActionsBlock(el: HTMLElement, sourcePath: string): void {
		const row = el.createDiv({ cls: "cc-inline-actions" });

		const quick = row.createEl("button", {
			text: this.t("block.quickCapture"),
			cls: "cc-inline-btn mod-cta",
			attr: { title: this.t("block.quickCaptureTooltip") },
		});
		quick.addEventListener("click", () => void this.quickCapture(this.resolveNote(sourcePath)));

		const setup = row.createEl("button", {
			text: this.t("block.cameraSetup"),
			cls: "cc-inline-btn",
			attr: { title: this.t("block.cameraSetupTooltip") },
		});
		setup.addEventListener("click", () => void this.activateView());
	}

	/** turns a block `sourcePath` into a file, so insertion does not depend on focus */
	private resolveNote(sourcePath: string): TFile | null {
		if (sourcePath) {
			const file = this.app.vault.getAbstractFileByPath(sourcePath);
			if (file instanceof TFile) {
				this.lastMarkdownFile = file;
				return file;
			}
		}
		return this.app.workspace.getActiveFile() ?? this.lastMarkdownFile;
	}

	/** translation helper used by every interface element */
	t(key: string, vars?: Record<string, string | number>): string {
		return translate(this.lang, key, vars);
	}

	private getView(): CameraView | null {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_CAMERA);
		const view = leaves[0]?.view;
		return view instanceof CameraView ? view : null;
	}

	/**
	 * One keystroke has to be enough: if the panel is closed, open it, wait until
	 * the camera is actually ready, then shoot.
	 */
	async shootNow(): Promise<void> {
		const view = await this.ensureView();
		if (!view) {
			new Notice(this.t("notice.panelNotReady"));
			return;
		}

		await view.ensureRunning();
		const ready = await view.waitForReady();
		if (!ready || !view.running) {
			new Notice(this.t("notice.cameraBusy"));
			return;
		}

		await view.takeShot();
	}

	/** inline button: always write the photo into the note, whatever the setting */
	async quickCapture(note: TFile | null = null): Promise<void> {
		const view = await this.ensureView();
		if (!view) {
			new Notice(this.t("notice.panelNotReady"));
			return;
		}

		await view.ensureRunning();
		const ready = await view.waitForReady();
		if (!ready || !view.running) {
			new Notice(this.t("notice.cameraBusy"));
			return;
		}

		await view.takeShot({ insertImmediately: true, targetFile: note });
	}

	async insertNow(): Promise<void> {
		const view = this.getView();
		if (!view) {
			new Notice(this.t("notice.noShots"));
			return;
		}
		await view.insertAll();
	}

	/**
	 * Re-attaches every capture of the active note that the gallery does not
	 * mention yet, ordered by the `№N` index rather than by file name.
	 *
	 * Nothing is guessed from the file system alone: a file counts as a photo of
	 * this note only when the note title is part of its name, because the captures
	 * folder is shared with the other notes of the same platform.
	 */
	async fillGalleryNow(): Promise<void> {
		const file = this.app.workspace.getActiveFile() ?? this.lastMarkdownFile;
		if (!file) {
			new Notice(this.t("notice.noActiveNote"));
			return;
		}
		this.lastMarkdownFile = file;

		const folder = shotFolder(this.settings, file);
		const files = getStorageProvider(this.app).listFiles(folder);
		if (!files.length) {
			new Notice(this.t("notice.fillNoFolder", { folder: folder || this.t("panel.vaultRoot") }));
			return;
		}

		const noteBase = sanitizeName(file.basename);
		if (!notePhotos(files, noteBase).length) {
			new Notice(this.t("notice.fillNoPhotos", { note: file.basename, folder }));
			return;
		}

		let text = "";
		try {
			text = await this.app.vault.read(file);
		} catch (e) {
			new Notice(this.t("notice.insertFailed", { error: String(e) }));
			return;
		}

		const waiting = missingPhotos(files, text, noteBase);
		if (!waiting.length) {
			new Notice(this.t("notice.fillNothing"));
			return;
		}

		const result = await insertFilesIntoGallery(
			this.app,
			waiting,
			this.settings,
			this.lang,
			file,
			this.manifest.version,
		);
		if (result.ok) {
			new Notice(
				this.t("notice.fillAdded", {
					count: result.inserted || waiting.length,
					heading: resolveGalleryHeading(this.settings, this.lang),
				}),
			);
			return;
		}
		new Notice(this.t("notice.fillFailed", { count: waiting.length }));
	}

	private async toggleCameraNow(): Promise<void> {
		const view = await this.ensureView();
		if (!view) {
			new Notice(this.t("notice.panelNotReady"));
			return;
		}
		if (view.running) view.stopCamera();
		else await view.startCamera();
	}

	/** returns the panel, creating it when needed */
	private async ensureView(): Promise<CameraView | null> {
		const existing = this.getView();
		if (existing) return existing;
		await this.activateView();
		return this.getView();
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(VIEW_TYPE_CAMERA);
		if (existing.length) {
			await workspace.revealLeaf(existing[0]);
			return;
		}
		const leaf = workspace.getRightLeaf(false);
		if (!leaf) return;
		await leaf.setViewState({ type: VIEW_TYPE_CAMERA, active: true });
		await workspace.revealLeaf(leaf);
	}

	async loadSettings(): Promise<void> {
		this.settings = migrateSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.lang = resolveLang(this.settings.language);
	}
}
