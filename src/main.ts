import { Notice, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { CameraView, VIEW_TYPE_CAMERA } from "./ui/CameraView";
import { Camera360LinkSettingTab } from "./ui/SettingsTab";
import { CollectionCameraSettings, DEFAULT_SETTINGS, migrateSettings } from "./settings";
import { Lang, resolveLang, translate } from "./i18n";
import { runDiagnostics } from "./diagnostics";
import { matchesFolderList, normalizeFolderList } from "./folder-match";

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

		this.addCommand({
			id: "toggle-camera",
			name: this.t("cmd.toggleCamera"),
			callback: () => void this.toggleCameraNow(),
		});

		this.addCommand({
			id: "diagnostics",
			name: this.t("cmd.diagnostics"),
			callback: async () => {
				const report = await runDiagnostics(this.app, this.settings, this.lang);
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

		// track the last note, and apply the folder based autostart rules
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
	 * Remembers the last note and applies the folder rules:
	 *  - a note inside the configured folders opens the panel and starts the stream
	 *  - a note outside them stops the stream, so the camera does not heat up
	 */
	private async onActiveFileChanged(file: TFile | null): Promise<void> {
		if (file && file.extension === "md") this.lastMarkdownFile = file;
		if (!file) return;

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
