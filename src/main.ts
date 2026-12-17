import { Notice, Plugin, TFile, WorkspaceLeaf, getLanguage } from "obsidian";
import { CameraView, VIEW_TYPE_CAMERA } from "./ui/CameraView";
import { Camera360LinkSettingTab } from "./ui/SettingsTab";
import { decorateGalleryPhotos } from "./ui/gallery-photos";
import { renderActionsBlock as renderActionsMarkup } from "./ui/actions-block";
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
import { rawFolder, shotFolder } from "./storage";
import { sanitizeName, uniquePath } from "./naming";
import { missingPhotos, notePhotos } from "./gallery-fill";
import { bytesForExistingFile, planReprocess } from "./reprocess";
import { buildContactSheet, planContactSheetGrid } from "./contact-sheet";
import { insertFilesIntoGallery } from "./gallery-insert";
import { resolvePresetForPath } from "./preset-rules";
import { resolveFolderMemoryPreset } from "./folder-preset-memory";
import { getPreset, listPresets } from "./pipeline/preset";
import { extForFormat, extForMime, MIME_BY_FORMAT, renderToPreset } from "./pipeline/frame";
import { applyControls } from "./capture/controls";
import { PtzQueue } from "./capture/ptz-actions";
import { MAX_PTZ_PRESETS, nextPresetIndex, PtzAxis, presetToPtzPatch, StepDirection } from "./capture/ptz";
import { ACTIONS_BLOCK } from "./note-template";
import { insertNoteTemplate } from "./template-insert";
import { DebugLog, type BugReport, type BugReportPoster } from "./debug/log-buffer";
import {
	BUG_REPORT_ENDPOINT,
	BugReporter,
	CameraFailureContext,
	copyToClipboard,
	createObsidianPoster,
	obsidianApiVersion,
} from "./debug/bug-reporter";
import { describeVersions } from "./debug/environment";
import {
	REPORT_QUEUE_FLUSH_MS,
	enqueueReport,
	flushReportQueue,
	resolveBugReportEndpoint,
	toQueuedReport,
	type FlushResult,
} from "./debug/report-queue";

/**
 * The block id is declared in `note-template.ts`, next to the markup that carries
 * it, and re-exported here because everything that talks about the inline buttons
 * already reaches for it through the plugin entry point.
 */
export { ACTIONS_BLOCK };

export default class Camera360LinkPlugin extends Plugin {
	settings: CollectionCameraSettings = { ...DEFAULT_SETTINGS };
	lang: Lang = "en";
	/** last note the user worked in, kept so panel buttons can insert into it */
	lastMarkdownFile: TFile | null = null;

	/**
	 * The in-memory event buffer behind the bug reports.
	 *
	 * Always recording, never persisted: it holds camera enumeration, constraint
	 * sets, timings and error names, and it is what makes the manual report in the
	 * settings useful on the first failure. Nothing is *sent* unless the user turned
	 * `debugMode` on.
	 */
	readonly log = new DebugLog();

	private bugReporterInstance: BugReporter | null = null;

	/**
	 * The timer that retries the reports the endpoint refused.
	 *
	 * Cleared in `onunload`: a queue retried by a plugin that is no longer loaded
	 * would keep posting after the workspace is gone.
	 */
	private reportQueueTimer: number | null = null;

	/**
	 * The queue behind the palette commands an encoder is bound to.
	 *
	 * Separate from the queue of the panel wheel by design: a Crown spin and a
	 * Stream Deck key are different devices, each has to coalesce its own burst,
	 * and neither should cancel the clicks of the other.
	 *
	 * `onApplied` pushes the new values into the open panel, so a hotkey press
	 * moves the sliders the user is looking at instead of leaving them stale until
	 * the next re-render.
	 */
	private ptzQueue = new PtzQueue({
		getStream: () => this.getView()?.stream ?? null,
		getSettings: () => this.settings,
		onApplied: (patch) => this.getView()?.applyExternalPtzPatch(patch),
		onError: (error) => {
			this.log.record("ptz", "queue command failed", { error: error.slice(0, 160) });
			new Notice(this.t("notice.controlsFailed", { error }));
		},
	});

	/** which slot Next / Previous cycles from */
	private ptzCursor = 0;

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
		this.lang = resolveLang(this.settings.language, getLanguage());
		this.lastMarkdownFile = this.app.workspace.getActiveFile();
		/*
		 * The renderer versions are part of the timeline from the first event: a camera
		 * report that cannot name its Electron and Chromium build cannot be matched to
		 * a renderer behaviour, and issue #12 is exactly that kind of report.
		 */
		const versions = describeVersions(this.app);
		this.log.record("plugin", "loaded", {
			version: this.manifest.version,
			api: versions.obsidian,
			electron: versions.electron,
			chromium: versions.chromium,
			lang: this.lang,
			debug: this.settings.debugMode,
		});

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

		/*
		 * The same action as the template button in the panel, reachable from a
		 * hotkey. A note used for a whole shelf of objects is laid out once, and a
		 * hotkey is faster than reaching for the panel.
		 */
		this.addCommand({
			id: "insert-template",
			name: this.t("cmd.insertTemplate"),
			callback: () => void this.insertTemplateNow(),
		});

		/*
		 * Re-cropping every photo of the note with the preset that is active now.
		 * A preset applies once, at capture time; the raw original next to the photo is
		 * what makes a later change possible without re-shooting a physical object.
		 */
		this.addCommand({
			id: "reprocess-note-photos",
			name: this.t("cmd.reprocess"),
			callback: () => void this.reprocessNoteNow(),
		});

		/*
		 * One image with every photo of the note, numbered in gallery order. Built for
		 * "show the whole note at once": a publication, a message, a shelf overview.
		 */
		this.addCommand({
			id: "contact-sheet-note",
			name: this.t("cmd.contactSheet"),
			callback: () => void this.contactSheetNow(),
		});

		this.addCommand({
			id: "toggle-camera",
			name: this.t("cmd.toggleCamera"),
			callback: () => void this.toggleCameraNow(),
		});

		this.addCommand({
			id: "diagnostics",
			name: this.t("cmd.diagnostics"),
			callback: () => runDiagnostics(this.app, this.settings, this.lang, this.manifest.version),
		});

		this.registerPtzCommands();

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

		/*
		 * The retry timer for reports that could not be delivered is started after the
		 * settings are read, so its first tick already sees a queue restored from
		 * `data.json`.
		 */
		this.startReportQueueTimer();

		this.addSettingTab(new Camera360LinkSettingTab(this.app, this));
	}

	// ------------------------------------------------------------ bug reports

	/** the reporter, created once so the cooldown and the buffer are shared */
	private bugReporter(): BugReporter {
		if (!this.bugReporterInstance) {
			this.bugReporterInstance = new BugReporter({
				log: this.log,
				version: () => this.manifest.version,
				apiVersion: () => obsidianApiVersion(this.app),
				enabled: () => this.settings.debugMode,
				/*
				 * Both callbacks read the settings at the moment of the call, so a changed
				 * endpoint or a queue restored from disk applies without a reload.
				 */
				poster: (payload) => this.reportPoster()(payload),
				onUndelivered: (report, origin) => this.keepUndeliveredReport(report, origin),
			});
		}
		return this.bugReporterInstance;
	}

	/** the address a report goes to: the settings field, or the built-in endpoint */
	private reportEndpoint(): string {
		return resolveBugReportEndpoint(this.settings.bugReportUrl, BUG_REPORT_ENDPOINT);
	}

	/** a poster per send, so an endpoint edited in the settings is used immediately */
	private reportPoster(): BugReportPoster {
		return createObsidianPoster(this.reportEndpoint());
	}

	/**
	 * Keeps a report the endpoint refused, for a later retry.
	 *
	 * The queue is a setting, so it is written to `data.json` and survives a
	 * restart: an endpoint that is unreachable for a day must not cost the report of
	 * the failure that started it.
	 */
	private async keepUndeliveredReport(report: BugReport, origin: "automatic" | "manual"): Promise<void> {
		const queue = enqueueReport(this.settings.reportQueue ?? [], toQueuedReport(report, origin, Date.now()));
		this.settings.reportQueue = queue;
		this.log.record("plugin", "report_queued", {
			title: report.title.slice(0, 80),
			origin,
			size: queue.length,
		});
		await this.saveSettings();
	}

	/**
	 * Sends everything the queue holds and keeps whatever still fails.
	 *
	 * The switch is checked here, not only where the queue is filled: turning
	 * telemetry off has to stop a queue that is already on disk as well, or a value
	 * stored yesterday would send data today.
	 */
	private async flushQueuedReports(): Promise<FlushResult> {
		const nothing: FlushResult = { remaining: [], sent: 0, failed: 0, issues: [] };
		const queue = this.settings.reportQueue ?? [];
		if (!queue.length || !this.settings.debugMode) return nothing;

		const result = await flushReportQueue(queue, this.reportPoster());
		this.settings.reportQueue = result.remaining;
		this.log.record("plugin", "queue_flush", {
			sent: result.sent,
			failed: result.failed,
			left: result.remaining.length,
		});
		await this.saveSettings();
		return result;
	}

	/**
	 * One timer tick.
	 *
	 * An empty queue costs nothing. A tick where nothing went out stays silent apart
	 * from the debug log: a notice every fifteen minutes about a receiver that is
	 * down is worse than the silence it would replace.
	 */
	private async retryQueuedReports(): Promise<void> {
		if (!(this.settings.reportQueue ?? []).length) return;

		const result = await this.flushQueuedReports();
		if (result.sent > 0) {
			new Notice(this.t("notice.reportsSent", { count: result.sent }), 8000);
			return;
		}
		if (result.failed > 0) this.log.record("plugin", "queue_flush_failed", { failed: result.failed });
	}

	private startReportQueueTimer(): void {
		this.reportQueueTimer = window.setInterval(() => {
			void this.retryQueuedReports();
		}, REPORT_QUEUE_FLUSH_MS);
	}

	/** the timer goes with the plugin */
	onunload(): void {
		if (this.reportQueueTimer !== null) {
			window.clearInterval(this.reportQueueTimer);
			this.reportQueueTimer = null;
		}
	}

	/**
	 * Records a failed camera start and, when the user opted in, sends the report.
	 *
	 * The notice is compact on purpose: a failed start is already reported by the
	 * panel with the browser's own words, so this only says whether the report left
	 * the machine.
	 */
	async reportCameraFailure(context: CameraFailureContext): Promise<void> {
		const result = await this.bugReporter().reportCameraFailure(context);

		if (result.status === "sent") {
			new Notice(
				result.issueUrl
					? this.t("notice.reportSent", { ref: result.issueUrl })
					: this.t("notice.reportSentNoRef"),
				8000,
			);
			return;
		}
		if (result.status === "failed" && this.settings.debugMode) {
			new Notice(this.t("notice.reportFailed", { error: result.error ?? "" }), 8000);
		}
	}

	/**
	 * The settings button: an explicit request, so the cooldown does not apply.
	 *
	 * The current buffer goes first, then whatever the queue has been holding: a
	 * user who presses the button after an outage expects both, and the answer is
	 * the total rather than the fate of one report.
	 */
	async sendBugReportNow(): Promise<void> {
		const first = await this.bugReporter().sendNow();
		const flushed = await this.flushQueuedReports();

		/*
		 * With nothing waiting in the queue the answer is about the one report that was
		 * just built, and the issue link is the most useful thing in it.
		 */
		if (flushed.sent + flushed.failed === 0) {
			if (first.status === "sent") {
				new Notice(
					first.issueUrl
						? this.t("notice.reportSent", { ref: first.issueUrl })
						: this.t("notice.reportSentNoRef"),
					8000,
				);
				return;
			}
			new Notice(this.t("notice.reportFailed", { error: first.error ?? "" }), 8000);
			return;
		}

		/*
		 * A report that just failed was queued and retried within the same press, so
		 * it is already inside the flush counts: adding it again would report two
		 * failures for one report.
		 */
		const sent = flushed.sent + (first.status === "sent" ? 1 : 0);
		const failed = flushed.failed;
		if (failed === 0) {
			new Notice(this.t("notice.reportsSent", { count: sent }), 8000);
			return;
		}
		new Notice(this.t("notice.reportsPartly", { sent, failed }), 8000);
	}

	/** the settings button: the same markdown, without leaving the app */
	async copyBugReport(): Promise<void> {
		const report = this.bugReporter().buildReport();
		const copied = await copyToClipboard(report.title + "\n\n" + report.body);
		new Notice(this.t(copied ? "notice.reportCopied" : "notice.reportCopyFailed"));
	}

	/**
	 * The granular commands an external controller is bound to.
	 *
	 * A Ulanzi D200 key or a Logitech Crown profile sends a hotkey, and a hotkey can
	 * only run a command: there is no "rotate" event a plugin can subscribe to. So
	 * the whole PTZ surface is exposed as separate commands, one per direction,
	 * each with a step small enough to be useful on its own when one dial click
	 * fires it once.
	 */
	private registerPtzCommands(): void {
		const steps: Array<{ id: string; name: string; axis: PtzAxis; direction: StepDirection }> = [
			{ id: "zoom-in-step", name: this.t("cmd.zoomInStep"), axis: "zoom", direction: 1 },
			{ id: "zoom-out-step", name: this.t("cmd.zoomOutStep"), axis: "zoom", direction: -1 },
			{ id: "pan-left-step", name: this.t("cmd.panLeftStep"), axis: "pan", direction: -1 },
			{ id: "pan-right-step", name: this.t("cmd.panRightStep"), axis: "pan", direction: 1 },
			{ id: "tilt-up-step", name: this.t("cmd.tiltUpStep"), axis: "tilt", direction: 1 },
			{ id: "tilt-down-step", name: this.t("cmd.tiltDownStep"), axis: "tilt", direction: -1 },
		];

		for (const step of steps) {
			this.addCommand({
				id: step.id,
				name: step.name,
				callback: () => this.stepPtz(step.axis, step.direction),
			});
		}

		this.addCommand({
			id: "reset-ptz",
			name: this.t("cmd.resetPtz"),
			callback: () => void this.resetPtzNow(),
		});

		this.addCommand({
			id: "next-ptz-preset",
			name: this.t("cmd.nextPtzPreset"),
			callback: () => void this.cyclePtzPreset(1),
		});

		this.addCommand({
			id: "prev-ptz-preset",
			name: this.t("cmd.prevPtzPreset"),
			callback: () => void this.cyclePtzPreset(-1),
		});

		for (let slot = 0; slot < MAX_PTZ_PRESETS; slot += 1) {
			this.addCommand({
				id: "apply-ptz-preset-" + (slot + 1),
				name: this.t("cmd.applyPtzPreset", { slot: slot + 1 }),
				callback: () => void this.applyPtzPreset(slot),
			});
		}
	}

	/** one step from a key or a dial click; the queue merges a burst into one request */
	private stepPtz(axis: PtzAxis, direction: StepDirection): void {
		const view = this.getView();
		const running = Boolean(view && view.running);
		this.log.record("ptz", "step from a command", { axis, direction, running });
		if (!view || !view.running) {
			new Notice(this.t("notice.ptzUnavailable"));
			return;
		}
		if (!this.ptzQueue.step(axis, direction)) new Notice(this.t("notice.ptzUnavailable"));
	}

	private async resetPtzNow(): Promise<void> {
		const view = this.getView();
		if (!view || !view.running) {
			new Notice(this.t("notice.ptzUnavailable"));
			return;
		}
		const moved = await this.ptzQueue.reset();
		if (!moved) {
			new Notice(this.t("panel.ptzUnsupported"));
			return;
		}
		// the panel re-reads the device state, so the sliders show the centre
		view.applyExternalPtzPatch({});
	}

	/** the slot the user asked for by number */
	private async applyPtzPreset(slot: number): Promise<void> {
		const view = this.getView();
		if (!view || !view.stream) {
			new Notice(this.t("notice.ptzUnavailable"));
			return;
		}

		const preset = this.settings.ptzPresets[slot];
		if (!preset || (preset.pan === undefined && preset.tilt === undefined && preset.zoom === undefined)) {
			new Notice(this.t("panel.ptzEmptySlot", { slot: slot + 1 }));
			return;
		}

		const patch = presetToPtzPatch(preset);
		try {
			await applyControls(view.stream, patch);
		} catch (error) {
			this.log.record("ptz", "preset apply failed", { error: String(error).slice(0, 160) });
			new Notice(this.t("notice.controlsFailed", { error: String(error) }));
			return;
		}
		this.ptzCursor = slot;
		view.applyExternalPtzPatch(patch);
		new Notice(this.t("panel.ptzApplied", { name: preset.name }));
	}

	/**
	 * Next / Previous, skipping empty slots.
	 *
	 * A Stream Deck key bound to Next is the usual way to walk the five slots, and
	 * landing on an empty one would look like a dropped press: the camera would not
	 * move and nothing would explain why.
	 */
	private async cyclePtzPreset(direction: StepDirection): Promise<void> {
		const target = nextPresetIndex(this.ptzCursor, this.settings.ptzPresets, direction);
		if (target < 0) {
			new Notice(this.t("notice.ptzNoPresets"));
			return;
		}
		await this.applyPtzPreset(target);
	}

	/**
	 * Remembers the last note, applies the framing preset of its folder, and then
	 * the camera rules:
	 *  - a note inside the configured folders opens the panel and leaves the device
	 *    alone: since 0.8.16 only the power button opens a camera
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
			/*
			 * The panel opens; the camera does not. An automatic open on a note change lit
			 * the camera indicator while the user was only reading, and on a slow renderer
			 * that turned into a thirty second wait nobody asked for (0.8.16).
			 */
			await this.ensureView();
			return;
		}

		if (this.settings.autoStopOnLeave && !inside) {
			this.getView()?.stopCamera();
		}
	}

	/**
	 * Switches the framing preset when the note sits in a folder that has a rule, or
	 * in a folder whose manual choice was remembered (0.8.11).
	 *
	 * Priority is explicit: a written rule beats a learned habit. The rule is a
	 * decision the user typed into the settings; the memory is only what the panel
	 * picked up from the last manual change in that folder, so it must never
	 * override it. Both are resolved against the effective preset list, so a rule or
	 * a memory pointing at a pack preset does not fire while the pack is off, instead
	 * of falling back to the first preset and resetting the choice silently.
	 *
	 * The selector and the frame overlay are refreshed only when the panel is open:
	 * with no panel there is nothing to redraw, and the next open reads the setting.
	 *
	 * Only a rule announces itself with a notice: the existing sentence says "from
	 * the folder rule", and a remembered choice is not a rule. The frame overlay in
	 * the panel still shows the result, and inventing a second sentence for the same
	 * event would mean a new translation for a message the user cannot act on.
	 */
	private async applyPresetRuleFor(file: TFile): Promise<void> {
		const available = listPresets(this.settings).map((preset) => preset.id);
		const ruled = resolvePresetForPath(file.path, this.settings.presetFolderRules ?? [], available);
		const chosen = ruled ?? resolveFolderMemoryPreset(file.path, this.settings.folderPresetMemory, available);
		if (!chosen || chosen === this.settings.presetId) return;

		this.settings.presetId = chosen;
		await this.saveSettings();

		const view = this.getView();
		if (view) {
			view.renderPresetSelect();
			view.applyFrameOverlay();
		}

		if (ruled) {
			new Notice(this.t("notice.presetAutoSwitched", { name: getPreset(this.settings, chosen).name }));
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
		/*
		 * The markup lives in `./ui/actions-block`, where both buttons carry the pointer
		 * guard of `./ui/pointer-guard`: a block processor renders inside the note, which
		 * in Live Preview is a CodeMirror widget, and an unguarded press never turns into
		 * a click (0.8.18). The work itself stays here, where the note is resolved and the
		 * panel is opened.
		 */
		renderActionsMarkup(el, {
			t: (key) => this.t(key),
			onQuickCapture: () => void this.quickCapture(this.resolveNote(sourcePath)),
			onCameraSetup: () => void this.activateView(),
		});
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

		/*
		 * No hidden open: a hotkey pressed while the camera is off says so instead of
		 * starting a thirty second request the user never asked for.
		 */
		if (!view.ready) {
			new Notice(this.t("notice.cameraOffFirst"));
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

		if (!view.ready) {
			new Notice(this.t("notice.cameraOffFirst"));
			return;
		}

		await view.takeShot({ insertImmediately: true, targetFile: note });
	}

	/**
	 * Rebuilds every photo of the active note from its raw original, with the preset
	 * that is active right now.
	 *
	 * The preset is read from `settings.presetId` and **not resolved again**: a rule
	 * or a remembered folder choice has already been applied when the note opened,
	 * and resolving a second time would use a different code path than the panel
	 * shows. What the user sees selected is what gets rendered.
	 *
	 * Each processed file is rewritten at **its own path and with its own extension**,
	 * so every embed in the note keeps working — a re-render that renamed a file
	 * would leave a note full of broken links, which is worse than a photo in the old
	 * frame. When the renderer's format no longer matches the file on disk, the pixels
	 * are re-encoded into the file's format rather than the name being changed.
	 *
	 * The raw originals are only ever read.
	 *
	 * Failures are counted per photo and never stop the run: one unreadable raw must
	 * not leave the other twenty photos untouched. The list is folded into a single
	 * notice at the end instead of twenty popups.
	 */
	async reprocessNoteNow(): Promise<void> {
		const file = this.app.workspace.getActiveFile() ?? this.lastMarkdownFile;
		if (!file) {
			new Notice(this.t("notice.noActiveNote"));
			return;
		}
		this.lastMarkdownFile = file;

		const provider = getStorageProvider(this.app, this.settings);
		if (!provider.canList) {
			// the same limitation Fill gallery has: a WebDAV share cannot be listed
			// synchronously, so there is no folder to walk
			new Notice(this.t("settings.webdavCaveat"));
			return;
		}

		const folder = shotFolder(this.settings, file);
		const photos = notePhotos(provider.listFiles(folder), sanitizeName(file.basename));
		if (!photos.length) {
			new Notice(this.t("notice.reprocessNoPhotos"));
			return;
		}

		const rawFiles = provider.listFiles(rawFolder(this.settings, file)).map((entry) => entry.path);
		const plan = planReprocess(
			photos.map((photo) => photo.path),
			rawFiles,
		);
		const preset = getPreset(this.settings, this.settings.presetId);

		let done = 0;
		let failed = 0;

		for (const target of plan.targets) {
			try {
				const raw = await provider.read(target.raw);
				const rendered = await renderToPreset(
					new Blob([raw]),
					preset,
					this.settings.imageFormat,
					this.settings.imageQuality,
				);
				// null means the renderer already produced the format of the file on disk
				const reencoded = await bytesForExistingFile(
					rendered.blob,
					target.photo,
					this.settings.imageQuality,
				);
				const bytes = reencoded ?? (await rendered.blob.arrayBuffer());
				await provider.overwrite(target.photo, bytes);
				done += 1;
			} catch (e) {
				failed += 1;
				this.log.record("storage", "reprocess failed", { error: String(e).slice(0, 160) });
			}
		}

		const skipped = plan.skippedNoRaw + failed;
		if (!done && failed) {
			new Notice(this.t("notice.reprocessFailed", { count: failed }));
			return;
		}
		new Notice(this.t("notice.reprocessDone", { count: done, skipped }));
	}

	/**
	 * Builds one numbered grid image out of every photo of the note and links it.
	 *
	 * The photo order is the gallery order from `notePhotos`, so the sheet reads the
	 * same way the note does. The file name starts with `contact-sheet - ` and
	 * **never** with the note title: `Fill gallery` and the re-crop command both
	 * treat "a file whose name contains the note title" as a photo of the note, and a
	 * sheet dropped under the note name would be picked up by them as one more photo.
	 *
	 * The link is appended through `vault.modify` over the text that was just read,
	 * not through an editor buffer: a buffer can accept a write Obsidian never saves,
	 * which is the lesson the gallery insertion already learnt the hard way.
	 *
	 * Photos that cannot be decoded are skipped and the sheet is still built from the
	 * rest: one corrupt file must not cost the whole overview.
	 */
	async contactSheetNow(): Promise<void> {
		const file = this.app.workspace.getActiveFile() ?? this.lastMarkdownFile;
		if (!file) {
			new Notice(this.t("notice.noActiveNote"));
			return;
		}
		this.lastMarkdownFile = file;

		const provider = getStorageProvider(this.app, this.settings);
		if (!provider.canList) {
			new Notice(this.t("settings.webdavCaveat"));
			return;
		}

		const folder = shotFolder(this.settings, file);
		const noteBase = sanitizeName(file.basename);
		const photos = notePhotos(provider.listFiles(folder), noteBase);
		if (!photos.length) {
			new Notice(this.t("notice.contactNoPhotos"));
			return;
		}

		const bitmaps: ImageBitmap[] = [];
		try {
			for (const photo of photos) {
				try {
					const bytes = await provider.read(photo.path);
					bitmaps.push(await createImageBitmap(new Blob([bytes])));
				} catch (e) {
					this.log.record("storage", "contact sheet photo skipped", { error: String(e).slice(0, 160) });
				}
			}

			if (!bitmaps.length) {
				new Notice(this.t("notice.contactFailed"));
				return;
			}

			/*
			 * The grid follows the photos that actually decoded, not the files that were
			 * listed: a skipped file would otherwise leave a permanently empty cell in the
			 * middle of the sheet.
			 */
			const grid = planContactSheetGrid(bitmaps.length);
			if (!grid) {
				new Notice(this.t("notice.contactFailed"));
				return;
			}

			const blob = await buildContactSheet(
				bitmaps,
				grid,
				MIME_BY_FORMAT[this.settings.imageFormat],
				this.settings.imageQuality,
			);

			// the extension describes the bytes that came out, never the request
			const produced = extForMime(blob.type);
			const ext = produced === "bin" ? extForFormat(this.settings.imageFormat) : produced;

			const base = "contact-sheet - " + noteBase;
			const target = uniquePath(provider, folder, base, ext);
			const embedPath = await provider.write(target, await blob.arrayBuffer());

			const sheetName = embedPath.split("/").pop() ?? embedPath;
			let content = "";
			try {
				content = await this.app.vault.read(file);
			} catch (e) {
				this.log.record("storage", "note read failed", { error: String(e).slice(0, 160) });
				new Notice(this.t("notice.insertFailed", { error: String(e) }));
				return;
			}

			if (!content.includes(sheetName)) {
				await this.app.vault.modify(file, content.trimEnd() + "\n\n![[" + embedPath + "|400]]\n");
			}

			// the manifest version is public API and the sheet embeds it for provenance
			this.log.record("storage", "contact sheet written", {
				photos: bitmaps.length,
				cells: grid.cells.length,
			});
			new Notice(this.t("notice.contactDone", { path: embedPath, count: bitmaps.length }));
		} catch (e) {
			this.log.record("storage", "contact sheet failed", { error: String(e).slice(0, 200) });
			new Notice(this.t("notice.contactFailed"));
		} finally {
			for (const bitmap of bitmaps) bitmap.close();
		}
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
	 * Lays out the note the user is working in: the `camera-actions` block and an
	 * empty gallery callout, in one action, so a note can be shot into without
	 * typing markdown first.
	 *
	 * The note is resolved inside `insertNoteTemplate`, through the same fallback
	 * chain the photo insertion uses: pressing this very button in the side panel
	 * moves focus into the panel, and `getActiveViewOfType(MarkdownView)` answers
	 * `null` on almost every real click.
	 *
	 * Only the half a note is missing is written: a note that already has both is
	 * reported as a duplicate instead of gaining a second gallery that would never
	 * receive a photo, because only the first callout is used.
	 */
	async insertTemplateNow(): Promise<void> {
		const file = this.app.workspace.getActiveFile() ?? this.lastMarkdownFile;
		const heading = resolveGalleryHeading(this.settings, this.lang);
		const result = await insertNoteTemplate(this.app, heading, file);

		if (result.status === "no-note") {
			new Notice(this.t("notice.noActiveNote"));
			return;
		}
		if (result.status === "duplicate") {
			new Notice(this.t("notice.templateExists"));
			return;
		}
		if (result.status === "failed") {
			new Notice(this.t("notice.insertFailed", { error: result.error ?? "" }));
			return;
		}
		new Notice(this.t("notice.templateInserted"));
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

		const provider = getStorageProvider(this.app, this.settings);
		if (!provider.canList) {
			// a WebDAV share cannot be listed synchronously, so the scan would find
			// nothing and the command would look broken instead of unsupported
			new Notice(this.t("settings.webdavCaveat"));
			return;
		}

		const folder = shotFolder(this.settings, file);
		const files = provider.listFiles(folder);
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
			this.log.record("storage", "note read failed", { error: String(e).slice(0, 160) });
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
		this.lang = resolveLang(this.settings.language, getLanguage());
	}
}
