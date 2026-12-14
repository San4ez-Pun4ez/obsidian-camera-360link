import { ItemView, Notice, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CameraDevice, Shot } from "../types";
import { findDeviceByLabel, listCameras, warmUpPermissions } from "../capture/devices";
import {
	describeCapabilities,
	describeFailure,
	OPEN_TIMEOUT_MS,
	OpenHandle,
	OpenOutcome,
	openSelectedCamera,
	READY_TIMEOUT_MS,
	stopStream,
	streamInfo,
	TOTAL_OPEN_BUDGET_MS,
	upgradeEventData,
	waitForVideoReady,
} from "../capture/stream";
import {
	CameraFailure,
	CameraFailureKind,
	classifyCameraFailure,
	shortenDeviceId,
	SingleFlight,
} from "../capture/stream-fallback";
import { captureStill } from "../capture/photo";
import {
	applyCameraPreset,
	applyControls,
	buildPresetFromState,
	readControls,
	readState,
	resetCameraPatch,
} from "../capture/controls";
import { wheelIntent } from "../capture/encoder";
import { PtzQueue } from "../capture/ptz-actions";
import { BurstCounter, FLASH_CLASS, FLASH_MS } from "../capture/burst";
import { describePtzPreset, isPresetEmpty, presetSlotName, PtzPreset } from "../capture/ptz";
import { getPreset, listPresets } from "../pipeline/preset";
import { resolvePresetForPath } from "../preset-rules";
import { forgetPresetFromMemory, rememberFolderPreset } from "../folder-preset-memory";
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
import { PtzHandle, renderPtzPanel } from "./ptz-panel";
import { renderStripRemoveButton, renderTemplateButton } from "./panel-actions";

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
	/** frames taken since the session was last cleared */
	burstCounter = new BurstCounter();

	private videoEl: HTMLVideoElement | null = null;
	private statusEl: HTMLElement | null = null;
	private retryEl: HTMLElement | null = null;
	private targetEl: HTMLElement | null = null;
	private stripEl: HTMLElement | null = null;
	private controlsHost: HTMLElement | null = null;
	private ptzHost: HTMLElement | null = null;
	private burstEl: HTMLElement | null = null;
	private deviceSelect: HTMLSelectElement | null = null;
	private tagRow: HTMLElement | null = null;
	private shootBtn: HTMLButtonElement | null = null;
	private burstBtn: HTMLButtonElement | null = null;
	private gridBtn: HTMLButtonElement | null = null;
	private powerBtn: HTMLButtonElement | null = null;
	private stageEl: HTMLElement | null = null;
	private zoomBar: HTMLElement | null = null;
	private presetSelectEl: HTMLSelectElement | null = null;
	private frameEl: HTMLElement | null = null;
	private controlsHandle: ControlsHandle | null = null;
	private ptzHandle: PtzHandle | null = null;
	private applyTimer: number | null = null;

	/**
	 * Wheel and arrow-pad input lands here and leaves in one request.
	 *
	 * A Crown or a dial emits a hundred events while it spins, and a UVC driver
	 * answers one `applyConstraints` at a time over USB. The shared `PtzQueue` sums
	 * the steps and sends one constraint per flush, so the camera never visits the
	 * ninety-nine intermediate positions. The palette commands in `main.ts` own a
	 * second queue: a different device, a different burst.
	 */
	private wheelQueue: PtzQueue | null = null;
	private flashTimer: number | null = null;

	/**
	 * One opening chain at a time.
	 *
	 * A quick second open used to start a rival ladder while the first was still
	 * waiting: the two competed for the same camera and made each other worse (issues
	 * #4–#7). A request that arrives while a chain is running now joins it and gets
	 * the same outcome instead of a second set of interleaved attempts.
	 */
	private openGate = new SingleFlight<OpenOutcome>();

	/**
	 * The attempt that is pending right now, so turning the camera off can abandon it.
	 *
	 * `getUserMedia` has no cancellation, so this is what makes a stream that arrives
	 * after the user pressed "off" be stopped instead of attached.
	 */
	private pendingOpen: OpenHandle | null = null;

	/**
	 * Bumped by every start and by every stop.
	 *
	 * An outcome that comes back with an older generation belongs to a world that no
	 * longer exists: the user switched the camera off, or started a different one, and
	 * nothing of that answer may touch the panel.
	 */
	private openGeneration = 0;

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
	 * Waits for the connection attempt to finish.
	 *
	 * The default budget covers the **whole ladder**, not one attempt: since 0.8.6
	 * the first attempt alone may take fifteen seconds and each fallback ten, so a
	 * caller that waited for a single deadline would declare the camera busy while
	 * the plugin was still working through the retries.
	 */
	async waitForReady(timeoutMs = TOTAL_OPEN_BUDGET_MS + 5000): Promise<boolean> {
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
		this.deviceSelect.addEventListener("change", () => this.onDeviceChanged());

		this.powerBtn = header.createEl("button", { cls: "cc-power-toggle" });
		this.powerBtn.addEventListener("click", () => void this.toggleCamera());

		const refreshBtn = header.createEl("button", { text: this.t("panel.refresh") });
		refreshBtn.addEventListener("click", () => void this.refreshDevices(true));

		this.gridBtn = header.createEl("button", {
			text: this.t("panel.grid"),
			cls: "cc-grid-toggle",
			attr: { "aria-label": this.t("panel.gridTooltip"), title: this.t("panel.gridTooltip") },
		});
		this.gridBtn.addEventListener("click", () => void this.toggleGrid());

		this.statusEl = top.createDiv({ cls: "cc-status", text: this.t("panel.starting") });

		/*
		 * The retry row belongs next to the status line, because that is where the
		 * eye already is when an open fails. It is hidden until the camera turns out
		 * to be held by another application: a button that is always present would
		 * invite clicking it instead of reading the reason.
		 *
		 * The row is switched by a class, never by a style field, and `connect()` is
		 * the same path the device selector and the power button take, so a retry
		 * cannot drift away from a normal open.
		 */
		this.retryEl = top.createDiv({ cls: "cc-retry" });
		const retryBtn = this.retryEl.createEl("button", {
			text: this.t("panel.retry"),
			cls: "cc-retry-btn mod-cta",
		});
		retryBtn.addEventListener("click", () => void this.connect());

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

		// the PTZ block sits above the full controls: it is the part a Stream Deck
		// key and a Crown reach for most often, so it must not be behind a fold
		this.ptzHost = scroll.createDiv({ cls: "cc-ptz-host" });

		this.controlsHost = scroll.createDiv({ cls: "cc-controls-host" });

		const actions = scroll.createDiv({ cls: "cc-actions" });
		this.shootBtn = actions.createEl("button", { text: this.t("panel.shoot"), cls: "mod-cta" });
		this.shootBtn.addEventListener("click", () => void this.takeShot());

		this.burstBtn = actions.createEl("button", {
			text: this.t("panel.burst"),
			cls: "cc-burst-toggle",
			attr: { title: this.t("panel.burstTooltip"), "aria-label": this.t("panel.burstTooltip") },
		});
		this.burstBtn.addEventListener("click", () => void this.toggleBurst());

		const insertBtn = actions.createEl("button", { text: this.t("panel.insert") });
		insertBtn.addEventListener("click", () => void this.insertAll());

		// photos taken before insertion worked can be re-attached from the folder
		const fillBtn = actions.createEl("button", {
			text: this.t("panel.fillGallery"),
			attr: { title: this.t("panel.fillGalleryTooltip") },
		});
		fillBtn.addEventListener("click", () => void this.plugin.fillGalleryNow());

		/*
		 * The template button belongs with the other capture actions: a note without
		 * the markup is one click away from being shootable, and the same action is
		 * registered as a command for a hotkey. The button itself is built in
		 * `panel-actions.ts`, which imports nothing from Obsidian and is therefore
		 * covered by the JSDOM tests.
		 */
		renderTemplateButton(actions, {
			setIcon,
			t: (key) => this.t(key),
			onInsert: () => void this.plugin.insertTemplateNow(),
		});

		const clearBtn = actions.createEl("button", { text: this.t("panel.clear") });
		clearBtn.addEventListener("click", () => {
			this.session.clear();
			this.burstCounter.reset();
			this.renderBurstCount();
			this.renderStrip();
		});

		this.burstEl = scroll.createDiv({ cls: "cc-burst-count" });
		this.stripEl = scroll.createDiv({ cls: "cc-strip" });
		this.renderStrip();
		this.renderBurstCount();
		this.applyGridState();
		this.applyBurstState();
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

		/*
		 * Wheel over the preview: zoom by default, Shift for pan and Alt for tilt.
		 * `passive: false` is required for `preventDefault`, otherwise the note behind
		 * the panel scrolls while the gimbal moves.
		 */
		this.registerDomEvent(this.stageEl, "wheel", (evt: WheelEvent) => this.onWheel(evt), {
			passive: false,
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

		/*
		 * Enumerating devices is safe — it never opens a camera — and it is what fills
		 * the selector. Since 0.8.16 nothing on this path, and nothing in `onload`,
		 * calls `getUserMedia`: a panel that appears by itself (on load, or from a folder
		 * rule) must not light a camera indicator. The device is opened by the power
		 * button and by nothing else.
		 */
		void this.refreshDevices(false);
	}

	async onClose(): Promise<void> {
		this.cancelPendingOpen();
		stopStream(this.stream);
		this.stream = null;
		this.running = false;
		this.session.clear();
		this.wheelQueue?.clear();
		if (this.flashTimer !== null) window.clearTimeout(this.flashTimer);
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

	/**
	 * The note whose folder a manual framing choice belongs to, or null.
	 *
	 * The note is resolved the way `renderTarget` resolves it — active file first,
	 * then the last markdown note the plugin saw — because clicking the selector
	 * moves focus into the panel and `getActiveFile()` is unreliable afterwards.
	 *
	 * A note in the vault root has no folder to attach the choice to, so it returns
	 * null rather than storing an empty path that would match everything.
	 */
	private noteFolderForMemory(): { path: string; folder: string } | null {
		const file = this.app.workspace.getActiveFile() ?? this.plugin.lastMarkdownFile;
		if (!file) return null;
		const folder = (file.parent?.path ?? "").trim();
		if (!folder || folder === "/") return null;
		return { path: file.path, folder };
	}

	/**
	 * Remembers a manual framing choice for the current note's folder (0.8.11).
	 *
	 * Skipped in three cases: no note, a note in the vault root (nothing to attach
	 * the choice to), and a folder covered by an explicit rule — a rule already
	 * decides the preset there, so a memory written next to it would never apply and
	 * would only be dead weight in the settings.
	 *
	 * Called before the settings are saved, so one write persists both the new
	 * `presetId` and the learned pair.
	 */
	private rememberPresetForFolder(presetId: string): void {
		const note = this.noteFolderForMemory();
		if (!note) return;

		const available = listPresets(this.plugin.settings).map((preset) => preset.id);
		const ruled = resolvePresetForPath(note.path, this.plugin.settings.presetFolderRules ?? [], available);
		if (ruled) return;

		this.plugin.settings.folderPresetMemory = rememberFolderPreset(
			this.plugin.settings.folderPresetMemory,
			note.folder,
			presetId,
		);
	}

	/** framing is stored in the settings, so the choice survives a restart */
	private async onPresetChanged(id: string): Promise<void> {
		if (!id) return;
		this.plugin.settings.presetId = id;
		this.rememberPresetForFolder(id);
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

	/**
	 * Opens the selected device. The one and only path to `getUserMedia`.
	 *
	 * Reached from the power button, from the retry row and from the palette command
	 * that toggles the camera — all explicit actions by the user. A panel that opens
	 * on load, a note that opens and a device picked in the selector all leave the
	 * hardware alone (0.8.16).
	 */
	async startCamera(): Promise<void> {
		if (this.running) return;
		await this.connect();
	}

	/** drops the pending attempt, so its answer is ignored and its stream released */
	private cancelPendingOpen(): void {
		this.openGeneration += 1;
		const handle = this.pendingOpen;
		this.pendingOpen = null;
		if (handle) handle.cancel();
	}

	/**
	 * A different camera was picked in the selector.
	 *
	 * The choice is used by the next open but the device is **not** opened here:
	 * picking a camera is not a request to light its indicator. On the machine behind
	 * issue #12 exactly this turned a click in a dropdown into a thirty second wait,
	 * and the attempt the user wanted to read was buried under a second one.
	 */
	private onDeviceChanged(): void {
		if (this.running) {
			this.setStatus(this.t("panel.deviceSwitchHint"));
			return;
		}
		this.plugin.log.record("camera", "device selected", {
			device: shortenDeviceId(this.deviceSelect ? this.deviceSelect.value : ""),
		});
		this.setStatus(this.t("panel.cameraStopped"));
	}

	/**
	 * Releases the device completely so it does not heat up while idle. The panel
	 * itself stays open and usable: the device list and the target preview remain.
	 */
	stopCamera(): void {
		/*
		 * The pending request cannot be cancelled, so it is abandoned: the generation is
		 * bumped (a late outcome is dropped) and the handle is cancelled (a stream that
		 * still arrives is stopped on the spot).
		 */
		this.cancelPendingOpen();
		stopStream(this.stream);
		this.stream = null;
		this.running = false;
		if (this.videoEl) this.videoEl.srcObject = null;
		this.controlsHandle = null;
		this.ptzHandle = null;
		this.wheelQueue?.clear();
		if (this.controlsHost) this.controlsHost.empty();
		if (this.ptzHost) this.ptzHost.empty();
		if (this.zoomBar) this.zoomBar.empty();
		this.setStatus(this.t("panel.cameraStopped"));
		this.setRetryVisible(false);
		this.updatePowerButton();
		this.applyFrameOverlay();
	}

	/**
	 * Whether a capture can go ahead right now.
	 *
	 * This used to *open* the camera, which meant a hotkey pressed by mistake sent a
	 * thirty second request nobody asked for, and the panel looked frozen while it
	 * waited. A capture now refuses politely and says what to press.
	 */
	get ready(): boolean {
		return this.running && this.stream !== null;
	}

	// ---------------------------------------------------------------- start-up failure

	/**
	 * Shows or hides the retry row.
	 *
	 * A class, not a style: `styles.css` owns the display value, so a theme can
	 * change it and the review's static-style rule stays satisfied.
	 */
	private setRetryVisible(visible: boolean): void {
		if (!this.retryEl) return;
		if (visible) this.retryEl.addClass("is-on");
		else this.retryEl.removeClass("is-on");
	}

	/**
	 * The status line while the connection ladder works.
	 *
	 * The first attempt keeps the plain "Connecting…": there is nothing to count
	 * yet, and a number on every healthy start is noise. From the second attempt on
	 * the number is the only thing that separates "the plugin is retrying" from "the
	 * plugin froze" — the first attempt alone may legitimately take fifteen seconds
	 * and each fallback ten more, and until 0.8.7 all of it looked identical.
	 *
	 * The same event goes into the debug buffer as `attempt_start`, so a report says
	 * which attempt started with which constraint family and how much time it was
	 * given. It is recorded only with `debugMode` on: the switch that makes a report
	 * possible is also the switch that decides whether the timeline is collected.
	 */
	private onAttemptProgress(progress: AttemptProgress): void {
		/*
		 * A backup camera is named, because "attempt 5" alone says nothing while the
		 * panel is trying a different device: the user has to recognise which camera
		 * the plugin reached for, and the label is the only thing that identifies it.
		 */
		if (progress.mode === "other" && progress.label) {
			this.setStatus(this.t("panel.connectingBackup", { label: progress.label }));
		} else {
			this.setStatus(this.t(attemptStatusKey(progress.index), { n: progress.index }));
		}
		if (!this.plugin.settings.debugMode) return;
		this.plugin.log.record("camera", "attempt_start", attemptStartData(progress));
	}

	/**
	 * A hint that names the actual cause instead of blaming a busy device.
	 *
	 * `NotAllowedError` is a Windows or macOS privacy switch, `NotReadableError` is
	 * another application holding the device, `OverconstrainedError` is a driver
	 * refusing the request, and `Timeout` is a camera that never woke up. Printing
	 * one "not responding" for all four is what made a working office webcam look
	 * broken, so the notice says which one it was and what usually fixes it.
	 */
	private failureHint(kind: CameraFailureKind, afterMs?: number): string {
		switch (kind) {
			case "permission":
				return this.t("notice.cameraHintPermission");
			case "constraints":
				return this.t("notice.cameraHintConstraints");
			case "device":
				return this.t("notice.cameraHintDevice");
			case "missing":
				return this.t("notice.cameraHintMissing");
			case "timeout":
				return this.t("notice.cameraHintTimeout", { timeout: String(afterMs ?? OPEN_TIMEOUT_MS) });
			default:
				return this.t("notice.cameraBusy");
		}
	}

	/** the full notice: what the browser said, what it means, what was tried */
	private failureNotice(failure: CameraFailure, attempts: string[], afterMs?: number): string {
		const kind = classifyCameraFailure(failure.name);
		const head = this.t("notice.cameraFailedWith", {
			name: failure.name,
			message: failure.message || this.t("notice.cameraAttempts", { list: attempts.join(", ") }),
		});
		const tried = this.t("notice.cameraAttempts", { list: attempts.join(", ") });
		return [head, this.failureHint(kind, afterMs), tried].join(" ");
	}

	/**
	 * The one failure that is not really a failure of the plugin: the camera is
	 * being captured by another application.
	 *
	 * Issue #3 was exactly this — `AbortError: Timeout starting video source` on the
	 * first attempt, then two honest fallback timeouts — and the panel used to answer
	 * with the generic "not responding", which sends the user to the USB cable. The
	 * sentence now names the cause, the log records it once, and the retry button
	 * saves a trip through the device selector.
	 */
	private inUseDetected(failure: CameraFailure, attempts: string[], deviceId: string | undefined): void {
		this.setStatus(this.t("notice.cameraInUse"));
		this.setRetryVisible(true);

		const tried = this.t("notice.cameraAttempts", { list: attempts.join(", ") });
		new Notice(
			[this.t("notice.cameraInUse"), this.t("notice.cameraHintInUse"), tried].join(" "),
			15000,
		);

		/*
		 * Recorded regardless of the debug switch: the buffer is in memory and holds
		 * no user content, and "the camera was claimed" is the single most useful line
		 * in a report that arrives later. The device id is masked the way every other
		 * event masks it.
		 */
		this.plugin.log.record("camera", "camera_busy detected", {
			device: shortenDeviceId(deviceId ?? ""),
			name: failure.name,
			message: (failure.message ?? "").slice(0, 120),
			attempts: attempts.join(", ").slice(0, 120),
		});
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

	// ---------------------------------------------------------------- burst mode

	/** every frame of a burst goes into the note, so no session strip builds up */
	private async toggleBurst(): Promise<void> {
		this.plugin.settings.burstMode = !this.plugin.settings.burstMode;
		await this.plugin.saveSettings();
		this.applyBurstState();
	}

	private applyBurstState(): void {
		if (!this.burstBtn) return;
		const on = this.plugin.settings.burstMode;
		if (on) this.burstBtn.addClass("is-active");
		else this.burstBtn.removeClass("is-active");
		this.burstBtn.setAttr("aria-pressed", on ? "true" : "false");
	}

	private renderBurstCount(): void {
		if (!this.burstEl) return;
		this.burstEl.setText(this.t("panel.burstCount", { count: this.burstCounter.value }));
	}

	/**
	 * Visible feedback for one frame: a class for a moment, nothing else.
	 *
	 * The class is toggled rather than a style written, both because the review
	 * rejects inline styles and because the animation belongs in `styles.css` where
	 * a theme can override it.
	 */
	private flash(): void {
		const stage = this.stageEl;
		if (!stage) return;
		stage.addClass(FLASH_CLASS);
		if (this.flashTimer !== null) window.clearTimeout(this.flashTimer);
		this.flashTimer = window.setTimeout(() => {
			this.flashTimer = null;
			stage.removeClass(FLASH_CLASS);
		}, FLASH_MS);
	}

	// ---------------------------------------------------------------- PTZ

	/**
	 * Pushes values that were applied somewhere else into the panel widgets.
	 *
	 * A hotkey bound to `Zoom In (Step)` runs in `main.ts`, which owns its own
	 * queue: without this the camera would move while the slider under the preview
	 * kept the old number, and the user would have no way to see where the zoom
	 * really is. An empty patch means "re-read the device", which is what a reset
	 * or a preset jump needs.
	 */
	applyExternalPtzPatch(patch: Record<string, number>): void {
		const zoom = patch.zoom;
		if (typeof zoom === "number") {
			this.ptzHandle?.setZoom(zoom);
			this.controlsHandle?.setValue("zoom", zoom);
			return;
		}

		// no explicit value: take whatever the device reports after the change
		const state = readState(this.stream);
		if (typeof state.zoom === "number") {
			this.ptzHandle?.setZoom(state.zoom);
			this.controlsHandle?.setValue("zoom", state.zoom);
		}
	}

	/** one wheel event over the preview, mapped to an axis and a direction */
	private onWheel(evt: WheelEvent): void {
		if (!this.running || !this.plugin.settings.ptzWheelEnabled) return;
		const intent = wheelIntent(evt.deltaY, evt);
		if (!intent) return;
		evt.preventDefault();

		if (!this.wheelQueue) this.wheelQueue = this.createWheelQueue();
		this.wheelQueue.step(intent.axis, intent.direction);
	}

	/** the panel's own queue: a separate device from the palette commands */
	private createWheelQueue(): PtzQueue {
		return new PtzQueue({
			getStream: () => this.stream,
			getSettings: () => this.plugin.settings,
			onApplied: (patch) => this.applyExternalPtzPatch(patch),
			onError: (error) => {
				this.plugin.log.record("ptz", "wheel step failed", { error: error.slice(0, 160) });
				new Notice(this.t("notice.controlsFailed", { error }));
			},
		});
	}

	/** the queue used by the wheel and by the arrow pad */
	private getWheelQueue(): PtzQueue {
		if (!this.wheelQueue) this.wheelQueue = this.createWheelQueue();
		return this.wheelQueue;
	}

	/** an absolute zoom value from the panel slider */
	private applyZoomValue(value: number): void {
		if (!this.stream) return;
		this.wheelQueue?.clear();
		applyControls(this.stream, { zoom: value }).catch((error: unknown) => {
			new Notice(this.t("notice.controlsFailed", { error: String(error) }));
		});
		this.controlsHandle?.setValue("zoom", value);
	}

	private async resetPtz(): Promise<void> {
		const stream = this.stream;
		const patch = resetCameraPatch(readControls(stream));
		if (!Object.keys(patch).length) {
			new Notice(this.t("panel.ptzUnsupported"));
			return;
		}
		this.wheelQueue?.clear();
		try {
			await applyControls(stream, patch);
		} catch (error) {
			new Notice(this.t("notice.controlsFailed", { error: String(error) }));
			return;
		}
		this.renderPtz();
		this.renderZoomBar();
		this.applyExternalPtzPatch({});
	}

	private async applyPtzPreset(index: number): Promise<void> {
		const preset = this.plugin.settings.ptzPresets[index];
		if (!preset || isPresetEmpty(preset)) {
			new Notice(this.t("panel.ptzEmptySlot", { slot: index + 1 }));
			return;
		}

		this.wheelQueue?.clear();
		const patch: Record<string, number> = {};
		if (typeof preset.pan === "number") patch.pan = preset.pan;
		if (typeof preset.tilt === "number") patch.tilt = preset.tilt;
		if (typeof preset.zoom === "number") patch.zoom = preset.zoom;

		try {
			await applyControls(this.stream, patch);
		} catch (error) {
			new Notice(this.t("notice.controlsFailed", { error: String(error) }));
			return;
		}

		new Notice(this.t("panel.ptzApplied", { name: preset.name }));
		this.renderZoomBar();
		this.applyExternalPtzPatch(patch);
	}

	private async savePtzPreset(index: number): Promise<void> {
		if (!this.stream) {
			new Notice(this.t("notice.cameraNotConnected"));
			return;
		}

		const state = readState(this.stream);
		const existing = this.plugin.settings.ptzPresets[index];
		const next: PtzPreset = {
			id: existing ? existing.id : "preset-" + (index + 1),
			name: existing ? existing.name : presetSlotName(index),
			pan: state.pan,
			tilt: state.tilt,
			zoom: state.zoom,
		};

		const presets = this.plugin.settings.ptzPresets.slice();
		presets[index] = next;
		this.plugin.settings.ptzPresets = presets;
		await this.plugin.saveSettings();

		this.renderPtz();
		new Notice(this.t("panel.ptzSaved", { slot: index + 1, state: describePtzPreset(next) }));
	}

	/** renders the PTZ block for the ranges the connected device reports */
	private renderPtz(): void {
		if (!this.ptzHost) return;
		const controls = readControls(this.stream);
		this.ptzHandle = renderPtzPanel({
			host: this.ptzHost,
			t: (key, vars) => this.t(key, vars),
			pan: controls.pan,
			tilt: controls.tilt,
			zoom: controls.zoom,
			zoomValue: readState(this.stream).zoom,
			presets: this.plugin.settings.ptzPresets,
			onStep: (axis, direction) => this.getWheelQueue().step(axis, direction),
			onReset: () => {
				void this.resetPtz();
			},
			onZoom: (value) => this.applyZoomValue(value),
			onApplyPreset: (index) => {
				void this.applyPtzPreset(index);
			},
			onSavePreset: (index) => {
				void this.savePtzPreset(index);
			},
		});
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
			this.ptzHandle?.setZoom(next);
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

		const provider = getStorageProvider(this.app, this.plugin.settings);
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

	/**
	 * Refreshes the device list. Never connects: see `startCamera` for the one path
	 * that opens a camera.
	 */
	async refreshDevices(retry = false): Promise<void> {
		if (retry) await warmUpPermissions();
		try {
			this.devices = await listCameras(this.plugin.settings.showVirtualCameras);
		} catch (e) {
			this.plugin.log.record("camera", "enumeration failed", { error: String(e).slice(0, 160) });
			this.setStatus(this.t("panel.deviceListError", { error: String(e) }));
			this.markReady();
			return;
		}

		/*
		 * The camera list goes into the buffer, not into anything that leaves the
		 * machine on its own: a report without "which cameras did the app even see"
		 * cannot answer the first question of every camera issue.
		 */
		this.plugin.log.record("camera", "devices listed", {
			count: this.devices.length,
			labels: this.devices.map((device) => device.label).join(" | ").slice(0, 200),
		});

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

		this.setStatus(this.t("panel.cameraStopped"));
		this.updatePowerButton();
		this.markReady();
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

		const request = {
			width: this.plugin.settings.requestWidth,
			height: this.plugin.settings.requestHeight,
		};

		/*
		 * Every open goes through one gate: a second press while a request is pending
		 * joins it instead of sending a second request for the same device. Only the
		 * chain that actually starts touches the panel state, so a joiner cannot clear
		 * a preview that is already opening.
		 */
		const chain = this.openGate.run(async () => {
			stopStream(this.stream);
			this.stream = null;
			this.running = false;
			// a retry starts from the same clean state as a first open
			this.setRetryVisible(false);
			this.setStatus(this.t("panel.connecting"));

			/*
			 * One request, the selected camera, thirty seconds. No fallback of any kind:
			 * the answer of this attempt is the answer, and a second try happens only when
			 * the user asks for one.
			 */
			const handle = openSelectedCamera({ deviceId, ...request }, OPEN_TIMEOUT_MS);
			this.pendingOpen = handle;
			return handle.promise;
		});

		if (chain.joined) {
			this.plugin.log.record("camera", "open_coalesced", {
				device: shortenDeviceId(deviceId ?? ""),
				joined: this.openGate.coalesced,
			});
		}

		/*
		 * The generation is read before the wait: a stop in between bumps it, and the
		 * outcome of a world that no longer exists must not touch the panel.
		 */
		const generation = this.openGeneration;
		const opened = await chain.promise;
		this.pendingOpen = null;
		if (chain.joined) return;

		/*
		 * An answer that arrived after the user switched the camera off belongs to a
		 * world that no longer exists: nothing of it may reach the panel, and a stream
		 * that did arrive is released on the spot.
		 */
		if (generation !== this.openGeneration) {
			if (opened.status === "ok") stopStream(opened.stream);
			this.plugin.log.record("camera", "open_ignored", { outcome: opened.status });
			return;
		}

		const elapsed = opened.log.length ? opened.log[opened.log.length - 1].afterMs : 0;
		/*
		 * One line for one attempt: the mode, the masked device, how long it took and what
		 * came out of it. This is exactly the line issue #12 could not have: a single
		 * measured request instead of the tail of a ladder.
		 */
		this.plugin.log.record("camera", "manual_open", {
			mode: "safe-start",
			device: shortenDeviceId(deviceId ?? ""),
			outcome: opened.status,
			tookMs: elapsed,
		});

		if (opened.status === "cancelled") {
			this.setStatus(this.t("panel.cameraStopped"));
			this.updatePowerButton();
			return;
		}

		/*
		 * "The camera is held by another application" is not a plugin failure and not
		 * a dead cable, so it gets its own sentence, its own log line and a retry
		 * button instead of the generic dead-end error.
		 */
		if (opened.status === "in-use") {
			this.inUseDetected(opened.failure, opened.attempts, deviceId);
			this.renderControls();
			this.updatePowerButton();
			void this.plugin.reportCameraFailure({
				failure: opened.failure,
				attempts: opened.log,
				devices: this.devices,
				request,
			});
			return;
		}

		/*
		 * Both branches carry the browser's own failure and the attempts that led to
		 * it, so the notice can name the cause: a privacy switch, a resolution the
		 * driver refused, a device another process holds, or a camera that never
		 * answered within the deadline.
		 */
		if (opened.status !== "ok") {
			const failure = opened.failure;
			this.setStatus(this.t("panel.cameraError", { error: describeFailure(failure) }));
			this.setRetryVisible(false);
			/*
			 * A deadline is its own sentence: "nothing answered within thirty seconds, press
			 * the button again" is what the user can act on, and it does not blame the driver,
			 * the antivirus or the domain, none of which this attempt measured.
			 */
			const notice =
				opened.status === "timeout"
					? [
							this.t("notice.cameraTimeout", {
								timeout: String(Math.round(opened.afterMs / 1000)),
							}),
							this.t("notice.cameraAttempts", { list: opened.attempts.join(", ") }),
						].join(" ")
					: this.failureNotice(failure, opened.attempts, undefined);
			new Notice(notice, opened.status === "timeout" ? 15000 : 12000);
			this.renderControls();
			this.updatePowerButton();
			this.plugin.log.record("camera", "open failed", {
				name: failure.name,
				attempts: opened.attempts.join(", ").slice(0, 160),
			});

			/*
			 * The report is offered here because this is the only place that knows the
			 * request, the single attempt and the camera list. It is sent only when the user
			 * turned the debug switch on; the cooldown inside the reporter keeps a camera
			 * that fails on every press from filing an issue per click.
			 */
			void this.plugin.reportCameraFailure({
				failure,
				attempts: opened.log,
				devices: this.devices,
				request,
			});
			return;
		}

		this.stream = opened.stream;
		this.running = true;
		this.setRetryVisible(false);

		/*
		 * The safe-start rung opens at 720p and then asks the live track for the
		 * configured resolution. Either answer is a working session, so this only goes
		 * to the buffer — with the settings the driver really ended up at, which is the
		 * one fact a firmware-negotiation report cannot do without.
		 */
		if (opened.upgrade.status === "ok") {
			this.plugin.log.record("camera", "resolution_upgrade", upgradeEventData(opened.upgrade));
		} else if (opened.upgrade.status === "failed") {
			this.plugin.log.record("camera", "resolution_upgrade_failed", upgradeEventData(opened.upgrade));
		}

		if (this.videoEl) {
			this.videoEl.srcObject = this.stream;
			try {
				await this.videoEl.play();
			} catch {
				/* autoplay race, harmless */
			}

			// a stream that opened is not a stream that renders: wait for the sensor
			const ready = await waitForVideoReady(this.videoEl);
			if (!ready) {
				new Notice(this.t("notice.cameraNoFrame", { timeout: String(READY_TIMEOUT_MS) }), 8000);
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
		const retryText = opened.attempts.length > 1 ? " | " + opened.attempts.join(", ") : "";
		const fpsText = info.fps > 0 ? "@" + info.fps : "";
		this.setStatus(info.width + "×" + info.height + fpsText + capText + " | " + label + retryText);
		/*
		 * The rung that succeeded and what the driver really granted. Asked for 4K and
		 * got 720p is the whole story of a firmware that refuses the 4K negotiation, and
		 * it is invisible unless the actual `getSettings()` lands in the buffer.
		 */
		const lastAttempt = opened.log.length ? opened.log[opened.log.length - 1] : null;
		this.plugin.log.record("camera", "stream opened", {
			width: info.width,
			height: info.height,
			fps: info.fps,
			mode: lastAttempt ? lastAttempt.id : "unknown",
			attempts: opened.attempts.join(", ").slice(0, 160),
			caps: capText.slice(0, 120),
		});
		this.updatePowerButton();
		this.renderTarget();
		this.renderPtz();
		this.renderControls();
		this.renderZoomBar();
		this.applyFrameOverlay();
	}

	private queueApply(patch: Record<string, unknown>): void {
		if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
		this.applyTimer = window.setTimeout(() => {
			this.applyTimer = null;
			applyControls(this.stream, patch).catch((error: unknown) => {
				this.plugin.log.record("camera", "control apply failed", { error: String(error).slice(0, 160) });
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
			this.applyExternalPtzPatch({});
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
		/*
		 * The same sweep drops the id from the folder memory. Framing presets are not
		 * deletable from this panel, so in practice this is a no-op; it is here because
		 * a learned pair that points at a preset nobody can pick any more is exactly the
		 * kind of quiet garbage that makes a settings file unreadable a year later.
		 */
		this.plugin.settings.folderPresetMemory = forgetPresetFromMemory(
			this.plugin.settings.folderPresetMemory,
			presetId,
		);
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
			const provider = getStorageProvider(this.app, this.plugin.settings);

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

			// one frame is on disk: flash the preview and count it, whatever happens next
			this.flash();
			this.burstCounter.increment();
			this.renderBurstCount();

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

			/*
			 * Burst mode is "write it now" for every frame: the session strip would
			 * otherwise grow by one thumbnail per click and the note would stay behind
			 * until the user pressed Insert.
			 */
			const shouldInsert =
				options.insertImmediately ?? (this.plugin.settings.autoInsert || this.plugin.settings.burstMode);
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
			this.plugin.log.record("storage", "capture failed", { error: String(e).slice(0, 200) });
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
			/*
			 * The same Lucide trash the gallery uses. 0.8.4 and earlier put a text `×`
			 * here, so one action looked like two different controls depending on
			 * whether the photo was still in the strip or already in the note.
			 */
			renderStripRemoveButton(cell, {
				setIcon,
				t: (key) => this.t(key),
				onRemove: () => {
					this.session.remove(shot.id);
					this.renderStrip();
				},
			});
		}
	}

	private setStatus(text: string): void {
		if (this.statusEl) this.statusEl.setText(text);
	}
}
