import { Plugin, WorkspaceLeaf } from "obsidian";
import { CameraView, VIEW_TYPE_CAMERA } from "./ui/CameraView";
import { CollectionCameraSettingTab } from "./ui/SettingsTab";
import { CollectionCameraSettings, DEFAULT_SETTINGS } from "./settings";
import { runDiagnostics } from "./diagnostics";

export default class CollectionCameraPlugin extends Plugin {
	settings: CollectionCameraSettings;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_CAMERA, (leaf: WorkspaceLeaf) => new CameraView(leaf, this));

		this.addRibbonIcon("camera", "Collection Camera", () => void this.activateView());

		this.addCommand({
			id: "open-capture-panel",
			name: "Открыть панель съёмки",
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: "shoot",
			name: "Сделать снимок",
			callback: () => {
				const view = this.getView();
				if (view) void view.takeShot();
			},
		});

		this.addCommand({
			id: "insert-session",
			name: "Вставить снимки сессии в карточку",
			callback: () => {
				const view = this.getView();
				if (view) void view.insertAll();
			},
		});

		this.addCommand({
			id: "diagnostics",
			name: "Диагностика камеры (отчёт в заметку)",
			callback: async () => {
				const report = await runDiagnostics(this.app, this.settings);
				console.log("[collection-camera] diagnostics\n" + report);
			},
		});

		this.addSettingTab(new CollectionCameraSettingTab(this.app, this));
	}

	private getView(): CameraView | null {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_CAMERA);
		const view = leaves[0]?.view;
		return view instanceof CameraView ? view : null;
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
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
