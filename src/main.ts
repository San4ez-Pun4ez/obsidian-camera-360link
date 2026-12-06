import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { CameraView, VIEW_TYPE_CAMERA } from "./ui/CameraView";
import { Camera360LinkSettingTab } from "./ui/SettingsTab";
import { CollectionCameraSettings, DEFAULT_SETTINGS, migrateSettings } from "./settings";
import { Lang, resolveLang, translate } from "./i18n";
import { runDiagnostics } from "./diagnostics";

export default class Camera360LinkPlugin extends Plugin {
	settings: CollectionCameraSettings = { ...DEFAULT_SETTINGS };
	lang: Lang = "en";

	async onload(): Promise<void> {
		// settings are loaded first because the ribbon tooltip uses the language,
		// but a failure here must not stop the ribbon from being registered
		try {
			await this.loadSettings();
		} catch (e) {
			console.error("[camera-360link] could not load settings, using defaults", e);
			this.settings = { ...DEFAULT_SETTINGS };
		}
		this.lang = resolveLang(this.settings.language);

		// the ribbon icon and the view are registered before any command, so the
		// icon is present on the left ribbon immediately at startup
		this.registerView(VIEW_TYPE_CAMERA, (leaf: WorkspaceLeaf) => new CameraView(leaf, this));
		this.addRibbonIcon("camera", this.t("plugin.name"), () => void this.activateView());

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
			id: "diagnostics",
			name: this.t("cmd.diagnostics"),
			callback: async () => {
				const report = await runDiagnostics(this.app, this.settings, this.lang);
				console.log("[camera-360link] diagnostics\n" + report);
			},
		});

		this.addSettingTab(new Camera360LinkSettingTab(this.app, this));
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
	 * the camera is actually ready, then shoot. Silently doing nothing (the old
	 * behaviour) looked like a broken command.
	 */
	async shootNow(): Promise<void> {
		const view = await this.ensureView();
		if (!view) {
			new Notice(this.t("notice.panelNotReady"));
			return;
		}

		const ready = await view.waitForReady();
		if (!ready) {
			new Notice(this.t("notice.cameraBusy"));
			return;
		}

		await view.takeShot();
	}

	async insertNow(): Promise<void> {
		const view = this.getView();
		if (!view) {
			new Notice(this.t("notice.noShots"));
			return;
		}
		await view.insertAll();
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
		// migrateSettings repairs stored values that an older version wrote in a
		// form the current code cannot honour, which Object.assign alone never did
		this.settings = migrateSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.lang = resolveLang(this.settings.language);
	}
}
