import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type Camera360LinkPlugin from "../main";
import {
	DEFAULT_SETTINGS,
	MAX_IMAGE_QUALITY,
	MAX_PTZ_STEP,
	MIN_IMAGE_QUALITY,
	MIN_PTZ_STEP,
	PTZ_STEP_FRACTION,
	clampImageQuality,
	clampPtzStep,
} from "../settings";
import type { StorageChoice } from "../settings";
import { getPreset, listPresets } from "../pipeline/preset";
import { LanguageSetting } from "../i18n";
import type { ImageFormat } from "../types";
import { MAX_PTZ_PRESETS, PtzPreset, presetSlotName } from "../capture/ptz";
import { testWebDavConnection } from "../storage/webdav-test";

export class Camera360LinkSettingTab extends PluginSettingTab {
	plugin: Camera360LinkPlugin;

	constructor(app: App, plugin: Camera360LinkPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private t(key: string, vars?: Record<string, string | number>): string {
		return this.plugin.t(key, vars);
	}

	/**
	 * Section headings go through `Setting.setHeading()` rather than a raw
	 * `createEl("h2")`. It is the documented pattern: the heading then picks up the
	 * same spacing, font and folding behaviour as the headings in the settings of
	 * Obsidian itself, and it survives a theme that restyles `.setting-item`.
	 */
	private heading(containerEl: HTMLElement, name: string): void {
		new Setting(containerEl).setName(name).setHeading();
	}

	/** a row that labels a group and carries no control of its own */
	private groupLabel(containerEl: HTMLElement, name: string, desc: string): void {
		new Setting(containerEl).setName(name).setDesc(desc);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		this.heading(containerEl, this.t("plugin.name"));

		this.renderLanguage(containerEl);
		this.renderStorage(containerEl);
		this.renderInsertion(containerEl);
		this.renderGallery(containerEl);
		this.renderCapture(containerEl);
		this.renderPresetRules(containerEl);
		this.renderAutostart(containerEl);
		this.renderPtz(containerEl);
		this.renderStorageBackend(containerEl);
		this.renderDiagnostics(containerEl);
		this.renderProcessing(containerEl);
	}

	private renderLanguage(containerEl: HTMLElement): void {
		new Setting(containerEl)
			.setName(this.t("settings.language"))
			.setDesc(this.t("settings.languageDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("auto", this.t("settings.languageAuto"));
				dropdown.addOption("en", "English");
				dropdown.addOption("ru", "Русский");
				dropdown.setValue(this.plugin.settings.language).onChange(async (value) => {
					this.plugin.settings.language = value as LanguageSetting;
					await this.plugin.saveSettings();
					this.display();
				});
			});
	}

	private renderStorage(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.storage"));

		new Setting(containerEl)
			.setName(this.t("settings.photosFolder"))
			.setDesc(this.t("settings.photosFolderDesc"))
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.photosFolder)
					.setValue(this.plugin.settings.photosFolder)
					.onChange(async (value) => {
						this.plugin.settings.photosFolder = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.rawSubfolder"))
			.setDesc(this.t("settings.rawSubfolderDesc"))
			.addText((text) =>
				text.setValue(this.plugin.settings.rawSubfolder).onChange(async (value) => {
					this.plugin.settings.rawSubfolder = value.trim() || DEFAULT_SETTINGS.rawSubfolder;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.groupByParentFolder"))
			.setDesc(this.t("settings.groupByParentFolderDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.groupByParentFolder).onChange(async (value) => {
					this.plugin.settings.groupByParentFolder = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.filenameTemplate"))
			.setDesc(this.t("settings.filenameTemplateDesc"))
			.addText((text) =>
				text.setValue(this.plugin.settings.filenameTemplate).onChange(async (value) => {
					this.plugin.settings.filenameTemplate = value.trim() || DEFAULT_SETTINGS.filenameTemplate;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.imageFormat"))
			.setDesc(this.t("settings.imageFormatDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("jpeg", this.t("settings.formatJpeg"));
				dropdown.addOption("webp", this.t("settings.formatWebp"));
				dropdown.addOption("png", this.t("settings.formatPng"));
				dropdown.setValue(this.plugin.settings.imageFormat).onChange(async (value) => {
					this.plugin.settings.imageFormat = value as ImageFormat;
					await this.plugin.saveSettings();
				});
			});

		/*
		 * One slider for the whole library. Before this, quality could only be
		 * changed by editing preset objects in the data file, which nobody does.
		 *
		 * No `setDynamicTooltip()`: it is deprecated, and the current value is
		 * already displayed next to the slider by the slider component itself.
		 */
		new Setting(containerEl)
			.setName(this.t("settings.imageQuality"))
			.setDesc(this.t("settings.imageQualityDesc"))
			.addSlider((slider) =>
				slider
					.setLimits(MIN_IMAGE_QUALITY, MAX_IMAGE_QUALITY, 1)
					.setValue(clampImageQuality(this.plugin.settings.imageQuality))
					.onChange(async (value) => {
						this.plugin.settings.imageQuality = clampImageQuality(value);
						await this.plugin.saveSettings();
					}),
			);
	}

	private renderInsertion(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.insertion"));

		new Setting(containerEl)
			.setName(this.t("settings.insertionMode"))
			.setDesc(this.t("settings.insertionModeDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("cursor", this.t("settings.modeCursor"));
				dropdown.addOption("anchor", this.t("settings.modeAnchor"));
				dropdown.setValue(this.plugin.settings.insertionMode).onChange(async (value) => {
					this.plugin.settings.insertionMode = value === "anchor" ? "anchor" : "cursor";
					await this.plugin.saveSettings();
					this.display();
				});
			});

		if (this.plugin.settings.insertionMode === "anchor") {
			new Setting(containerEl)
				.setName(this.t("settings.anchorTag"))
				.setDesc(this.t("settings.anchorTagDesc"))
				.addText((text) =>
					text
						.setPlaceholder("<!-- camera-captures -->")
						.setValue(this.plugin.settings.anchorTag)
						.onChange(async (value) => {
							this.plugin.settings.anchorTag = value.trim();
							await this.plugin.saveSettings();
						}),
				);

			new Setting(containerEl)
				.setName(this.t("settings.anchorHeading"))
				.setDesc(this.t("settings.anchorHeadingDesc"))
				.addText((text) =>
					text
						.setPlaceholder("## Camera Captures")
						.setValue(this.plugin.settings.anchorHeading)
						.onChange(async (value) => {
							this.plugin.settings.anchorHeading = value.trim();
							await this.plugin.saveSettings();
						}),
				);
		}

		new Setting(containerEl)
			.setName(this.t("settings.embedStyle"))
			.setDesc(this.t("settings.embedStyleDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("wikilink", "![[file|width]]");
				dropdown.addOption("markdown", "![name](path)");
				dropdown.setValue(this.plugin.settings.embedStyle).onChange(async (value) => {
					this.plugin.settings.embedStyle = value === "markdown" ? "markdown" : "wikilink";
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(this.t("settings.embedWidth"))
			.setDesc(this.t("settings.embedWidthDesc"))
			.addText((text) =>
				text.setValue(String(this.plugin.settings.embedWidth)).onChange(async (value) => {
					const parsed = Number(value);
					this.plugin.settings.embedWidth = Number.isFinite(parsed) && parsed >= 0 ? parsed : 400;
					await this.plugin.saveSettings();
				}),
			);
	}

	private renderGallery(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.gallery"));

		new Setting(containerEl)
			.setName(this.t("settings.autoInsert"))
			.setDesc(this.t("settings.autoInsertDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoInsert).onChange(async (value) => {
					this.plugin.settings.autoInsert = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.galleryHeading"))
			.setDesc(this.t("settings.galleryHeadingDesc"))
			.addText((text) =>
				text
					.setPlaceholder(this.t("settings.galleryHeadingAuto"))
					.setValue(this.plugin.settings.galleryHeading)
					.onChange(async (value) => {
						this.plugin.settings.galleryHeading = value.trim();
						await this.plugin.saveSettings();
					}),
			)
			.addExtraButton((button) =>
				button
					.setIcon("rotate-ccw")
					.setTooltip(this.t("settings.galleryHeadingAuto"))
					.onClick(async () => {
						this.plugin.settings.galleryHeading = DEFAULT_SETTINGS.galleryHeading;
						await this.plugin.saveSettings();
						this.display();
					}),
			);

		// same action as the command, for the people who look here first
		new Setting(containerEl)
			.setName(this.t("settings.fillGallery"))
			.setDesc(this.t("settings.fillGalleryDesc"))
			.addButton((button) =>
				button
					.setButtonText(this.t("settings.fillGalleryButton"))
					.setCta()
					.onClick(() => {
						// the command reports the outcome itself, so no second notice here
						void this.plugin.fillGalleryNow();
					}),
			);
	}

	private renderCapture(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.capture"));

		new Setting(containerEl)
			.setName(this.t("settings.resolution"))
			.setDesc(this.t("settings.resolutionDesc"))
			.addText((text) =>
				text
					.setValue(this.plugin.settings.requestWidth + "x" + this.plugin.settings.requestHeight)
					.onChange(async (value) => {
						const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(value.trim());
						if (!match) return;
						this.plugin.settings.requestWidth = Number(match[1]);
						this.plugin.settings.requestHeight = Number(match[2]);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.showVirtualCameras"))
			.setDesc(this.t("settings.showVirtualCamerasDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showVirtualCameras).onChange(async (value) => {
					this.plugin.settings.showVirtualCameras = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.showGridOverlay"))
			.setDesc(this.t("settings.showGridOverlayDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showGridOverlay).onChange(async (value) => {
					this.plugin.settings.showGridOverlay = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.preset"))
			.setDesc(this.t("settings.presetDesc"))
			.addDropdown((dropdown) => {
				for (const preset of listPresets(this.plugin.settings)) dropdown.addOption(preset.id, preset.name);
				dropdown.setValue(getPreset(this.plugin.settings, this.plugin.settings.presetId).id).onChange(
					async (value) => {
						this.plugin.settings.presetId = value;
						await this.plugin.saveSettings();
						this.display();
					},
				);
			});

		/*
		 * The pack is opt-in. An ordinary note does not need nineteen ratios, and a
		 * long menu makes the four that matter harder to hit.
		 */
		new Setting(containerEl)
			.setName(this.t("settings.presetPack"))
			.setDesc(this.t("settings.presetPackDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.boxPresets).onChange(async (value) => {
					this.plugin.settings.boxPresets = value;
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		const active = getPreset(this.plugin.settings, this.plugin.settings.presetId);
		containerEl.createEl("p", {
			cls: "setting-item-description",
			text: active.aspect > 0
				? this.t("settings.presetActive", {
					name: active.name,
					aspect: active.aspect.toFixed(2),
					longSide: active.longSide,
					quality: Math.round(active.quality * 100),
				})
				: active.name + " — " + this.t("settings.presetOriginal"),
		});

		this.renderQuickTags(containerEl);

		new Setting(containerEl)
			.setName(this.t("settings.sharpness"))
			.setDesc(this.t("settings.sharpnessDesc"))
			.addText((text) =>
				text.setValue(String(this.plugin.settings.sharpnessThreshold)).onChange(async (value) => {
					const parsed = Number(value);
					if (Number.isFinite(parsed) && parsed >= 0) {
						this.plugin.settings.sharpnessThreshold = parsed;
						await this.plugin.saveSettings();
					}
				}),
			);
	}

	/**
	 * Folder → preset rules.
	 *
	 * A collection keeps one folder per platform, and each platform has its own
	 * box, so the aspect for a note is really a property of where the note lives.
	 * The rule list is the smallest thing that expresses that without a template
	 * engine: a folder, a preset, and the same matching the camera autostart uses.
	 */
	private renderPresetRules(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.presetRules"));
		containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.presetRulesDesc") });

		const presets = listPresets(this.plugin.settings);
		const rules = this.plugin.settings.presetFolderRules ?? [];

		if (!rules.length) {
			containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.presetRulesEmpty") });
		}

		rules.forEach((rule, index) => {
			const setting = new Setting(containerEl)
				.setName(this.t("settings.presetRulesFolder") + " " + (index + 1))
				.addText((text) =>
					text
						.setPlaceholder(this.t("settings.presetRulesFolderPlaceholder"))
						.setValue(rule.folder)
						.onChange(async (value) => {
							rule.folder = value.trim();
							await this.plugin.saveSettings();
						}),
				)
				.addDropdown((dropdown) => {
					for (const preset of presets) dropdown.addOption(preset.id, preset.name);
					dropdown.setValue(rule.presetId).onChange(async (value) => {
						rule.presetId = value;
						await this.plugin.saveSettings();
					});
				});

			setting.addExtraButton((button) =>
				button
					.setIcon("trash")
					.setTooltip(this.t("settings.presetRulesRemove"))
					.onClick(async () => {
						const current = this.plugin.settings.presetFolderRules ?? [];
						this.plugin.settings.presetFolderRules = current.filter((_, i) => i !== index);
						await this.plugin.saveSettings();
						this.display();
					}),
			);
		});

		new Setting(containerEl).addButton((button) =>
			button
				.setButtonText(this.t("settings.presetRulesAdd"))
				.setCta()
				.onClick(async () => {
					const current = this.plugin.settings.presetFolderRules ?? [];
					this.plugin.settings.presetFolderRules = [
						...current,
						{ folder: "", presetId: this.plugin.settings.presetId },
					];
					await this.plugin.saveSettings();
					this.display();
				}),
		);
	}

	/** camera startup rules and the folder list that drives them */
	private renderAutostart(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.autostart"));

		new Setting(containerEl)
			.setName(this.t("settings.autoStartCamera"))
			.setDesc(this.t("settings.autoStartCameraDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoStartCamera).onChange(async (value) => {
					this.plugin.settings.autoStartCamera = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.autoStartOnFolder"))
			.setDesc(this.t("settings.autoStartOnFolderDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoStartOnFolder).onChange(async (value) => {
					this.plugin.settings.autoStartOnFolder = value;
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.autoStartFolders"))
			.setDesc(this.t("settings.autoStartFoldersDesc"))
			.addTextArea((area) => {
				area.setPlaceholder(this.t("settings.autoStartFoldersPlaceholder"));
				area.setValue(this.plugin.settings.autoStartFolders);
				area.onChange(async (value) => {
					this.plugin.settings.autoStartFolders = value;
					await this.plugin.saveSettings();
				});
				area.inputEl.rows = 5;
				area.inputEl.addClass("cc-folders-input");
			});

		new Setting(containerEl)
			.setName(this.t("settings.autoStopOnLeave"))
			.setDesc(this.t("settings.autoStopOnLeaveDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoStopOnLeave).onChange(async (value) => {
					this.plugin.settings.autoStopOnLeave = value;
					await this.plugin.saveSettings();
				}),
			);
	}

	/**
	 * PTZ and the controllers that drive it.
	 *
	 * The step is a share of the range the device reports, not a raw UVC unit: the
	 * same camera family reports zoom as `1..4` or as `100..400` depending on the
	 * driver, so a fixed number of units would be a third of a percent on one
	 * machine and a quarter of the range on another.
	 *
	 * Both sliders move in tenths of a percent. On an Insta360 Link the pan range is
	 * ±522000, where a whole percent is a jump of more than five thousand units —
	 * visible in the preview and impossible to fine-tune past. The component draws
	 * the current value next to the slider, so no tooltip is needed.
	 */
	private renderPtz(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.ptzControllers"));
		containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.ptzIntro") });

		new Setting(containerEl)
			.setName(this.t("settings.ptzStepZoom"))
			.setDesc(this.t("settings.ptzStepZoomDesc"))
			.addSlider((slider) =>
				slider
					.setLimits(MIN_PTZ_STEP, MAX_PTZ_STEP, PTZ_STEP_FRACTION)
					.setValue(clampPtzStep(this.plugin.settings.ptzZoomStep))
					.onChange(async (value) => {
						this.plugin.settings.ptzZoomStep = clampPtzStep(value);
						await this.plugin.saveSettings();
					}),
			);

		// one slider for both axes: a pan that moves further than a tilt on the same
		// dial click feels broken, and nobody tunes them apart in practice
		new Setting(containerEl)
			.setName(this.t("settings.ptzStepPan"))
			.setDesc(this.t("settings.ptzStepPanDesc"))
			.addSlider((slider) =>
				slider
					.setLimits(MIN_PTZ_STEP, MAX_PTZ_STEP, PTZ_STEP_FRACTION)
					.setValue(clampPtzStep(this.plugin.settings.ptzPanStep))
					.onChange(async (value) => {
						const step = clampPtzStep(value);
						this.plugin.settings.ptzPanStep = step;
						this.plugin.settings.ptzTiltStep = step;
						await this.plugin.saveSettings();
					}),
			);

		this.groupLabel(containerEl, this.t("settings.ptzInvert"), this.t("settings.ptzInvertDesc"));

		new Setting(containerEl)
			.setName(this.t("settings.ptzInvertZoom"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.ptzInvertZoom).onChange(async (value) => {
					this.plugin.settings.ptzInvertZoom = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.ptzInvertPan"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.ptzInvertPan).onChange(async (value) => {
					this.plugin.settings.ptzInvertPan = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.ptzInvertTilt"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.ptzInvertTilt).onChange(async (value) => {
					this.plugin.settings.ptzInvertTilt = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.ptzWheel"))
			.setDesc(this.t("settings.ptzWheelDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.ptzWheelEnabled).onChange(async (value) => {
					this.plugin.settings.ptzWheelEnabled = value;
					await this.plugin.saveSettings();
				}),
			);

		this.heading(containerEl, this.t("settings.ptzPresets"));
		containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.ptzPresetsDesc") });

		for (let slot = 0; slot < MAX_PTZ_PRESETS; slot += 1) {
			const current = this.plugin.settings.ptzPresets[slot];
			new Setting(containerEl)
				.setName(this.t("settings.ptzPresetName", { slot: slot + 1 }))
				.setDesc(this.describeSlot(slot))
				.addText((text) =>
					text.setValue(current ? current.name : presetSlotName(slot)).onChange(async (value) => {
						const name = value.trim();
						if (!name) return;
						this.renamePtzPreset(slot, name);
						await this.plugin.saveSettings();
					}),
				);
		}
	}

	/** `pan 10 · zoom 200`, or the localized "empty" */
	private describeSlot(slot: number): string {
		const preset = this.plugin.settings.ptzPresets[slot];
		if (!preset || (preset.pan === undefined && preset.tilt === undefined && preset.zoom === undefined)) {
			return this.t("settings.ptzPresetEmpty");
		}
		const parts: string[] = [];
		if (typeof preset.pan === "number") parts.push(this.t("panel.pan") + " " + preset.pan);
		if (typeof preset.tilt === "number") parts.push(this.t("panel.tilt") + " " + preset.tilt);
		if (typeof preset.zoom === "number") parts.push(this.t("panel.zoom") + " " + preset.zoom);
		return parts.join(" · ");
	}

	/** renames one slot, keeping the array immutable so the save cannot race */
	private renamePtzPreset(slot: number, name: string): void {
		const presets: PtzPreset[] = this.plugin.settings.ptzPresets.map((preset) => ({ ...preset }));
		const existing = presets[slot];
		if (existing) presets[slot] = { ...existing, name };
		else presets[slot] = { id: "preset-" + (slot + 1), name };
		this.plugin.settings.ptzPresets = presets;
	}

	/**
	 * Where the photos land: the vault, or a WebDAV share on the LAN.
	 *
	 * The remote fields are only drawn for WebDAV, so a user who never leaves the
	 * vault is not asked for a password that would sit unused in `data.json`.
	 */
	private renderStorageBackend(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.storageBackend"));

		new Setting(containerEl)
			.setName(this.t("settings.storageBackend"))
			.setDesc(this.t("settings.storageBackendDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("vault", this.t("settings.storageVault"));
				dropdown.addOption("webdav", this.t("settings.storageWebdavOption"));
				dropdown.setValue(this.plugin.settings.storageProvider).onChange(async (value) => {
					const choice: StorageChoice = value === "webdav" ? "webdav" : "vault";
					this.plugin.settings.storageProvider = choice;
					await this.plugin.saveSettings();
					this.display();
				});
			});

		if (this.plugin.settings.storageProvider !== "webdav") return;

		containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.webdavCaveat") });

		new Setting(containerEl)
			.setName(this.t("settings.webdavUrl"))
			.setDesc(this.t("settings.webdavUrlDesc"))
			.addText((text) =>
				text
					.setPlaceholder(this.t("settings.webdavUrlPlaceholder"))
					.setValue(this.plugin.settings.webdavUrl)
					.onChange(async (value) => {
						this.plugin.settings.webdavUrl = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.webdavUser"))
			.setDesc(this.t("settings.webdavUserDesc"))
			.addText((text) =>
				text.setValue(this.plugin.settings.webdavUsername).onChange(async (value) => {
					this.plugin.settings.webdavUsername = value.trim();
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.webdavPassword"))
			.setDesc(this.t("settings.webdavPasswordDesc"))
			.addText((text) => {
				// a masked field: the value is a password, and a plain text box would
				// show it to anyone looking over the shoulder during a screen share
				text.inputEl.type = "password";
				text.setValue(this.plugin.settings.webdavPassword).onChange(async (value) => {
					this.plugin.settings.webdavPassword = value;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(this.t("settings.webdavFolder"))
			.setDesc(this.t("settings.webdavFolderDesc"))
			.addText((text) =>
				text
					.setPlaceholder(this.plugin.settings.photosFolder)
					.setValue(this.plugin.settings.webdavFolder)
					.onChange(async (value) => {
						this.plugin.settings.webdavFolder = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.webdavTest"))
			.setDesc(this.t("settings.webdavTestDesc"))
			.addButton((button) =>
				button
					.setButtonText(this.t("settings.webdavTestButton"))
					.onClick(() => {
						// the handler stays synchronous: an async callback hands a Promise
						// to a slot that expects nothing back
						void this.checkWebdav();
					}),
			);
	}

	/** one PROPFIND with the settings as they are right now */
	private async checkWebdav(): Promise<void> {
		if (!this.plugin.settings.webdavUrl.trim()) {
			new Notice(this.t("settings.webdavNeedUrl"));
			return;
		}

		const progress = new Notice(this.t("settings.webdavTesting"), 0);
		const result = await testWebDavConnection({
			baseUrl: this.plugin.settings.webdavUrl,
			username: this.plugin.settings.webdavUsername,
			password: this.plugin.settings.webdavPassword,
			folder: this.plugin.settings.webdavFolder,
		});
		progress.hide();

		if (result.ok) {
			new Notice(this.t("settings.webdavOk", { status: result.status, ms: result.ms }));
			return;
		}

		const detail = result.status ? "HTTP " + result.status : result.error ?? "unknown error";
		new Notice(this.t("settings.webdavFail", { detail }));
	}

	/** add and remove buttons for the quick tags shown in the capture panel */
	private renderQuickTags(containerEl: HTMLElement): void {
		const wrapper = containerEl.createDiv({ cls: "cc-quicktags" });
		let inputEl: HTMLInputElement | null = null;

		new Setting(wrapper)
			.setName(this.t("settings.quickTags"))
			.setDesc(this.t("settings.quickTagsDesc"))
			.addText((text) => {
				text.setPlaceholder(this.t("settings.quickTagsPlaceholder"));
				inputEl = text.inputEl;
				text.inputEl.addEventListener("keydown", (evt: KeyboardEvent) => {
					evt.stopPropagation();
					if (evt.key !== "Enter") return;
					evt.preventDefault();
					void this.addQuickTag(text.inputEl.value);
				});
			})
			.addButton((button) =>
				button.setButtonText(this.t("settings.quickTagsAdd")).setCta().onClick(async () => {
					await this.addQuickTag(inputEl ? inputEl.value : "");
				}),
			);

		const list = wrapper.createDiv({ cls: "cc-quicktags-list" });
		const tags = this.plugin.settings.quickTags ?? [];
		if (!tags.length) {
			list.createDiv({ cls: "setting-item-description", text: this.t("settings.quickTagsEmpty") });
			return;
		}

		for (const tag of tags) {
			const chip = list.createDiv({ cls: "cc-quicktag-chip" });
			chip.createSpan({ text: tag });
			const remove = chip.createEl("button", {
				text: "×",
				attr: { "aria-label": this.t("settings.quickTagsRemove"), title: this.t("settings.quickTagsRemove") },
			});
			/*
			 * The listener stays synchronous: an `async` callback hands a Promise to
			 * `addEventListener`, which expects nothing back, and that mismatch is what
			 * the review reports. The work is started with `void` instead.
			 */
			remove.addEventListener("click", () => {
				void this.deleteQuickTag(tag);
			});
		}
	}

	private async addQuickTag(raw: string): Promise<void> {
		const tag = (raw ?? "").trim();
		if (!tag) return;
		const tags = this.plugin.settings.quickTags ?? [];
		if (tags.some((item) => item.toLowerCase() === tag.toLowerCase())) return;
		this.plugin.settings.quickTags = [...tags, tag];
		await this.plugin.saveSettings();
		this.display();
	}

	private async deleteQuickTag(tag: string): Promise<void> {
		this.plugin.settings.quickTags = (this.plugin.settings.quickTags ?? []).filter((item) => item !== tag);
		await this.plugin.saveSettings();
		this.display();
	}

	/** the diagnostics run, the insertion debug note, and the bug reports */
	private renderDiagnostics(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.diagnostics"));

		new Setting(containerEl)
			.setName(this.t("settings.diagVirtual"))
			.setDesc(this.t("settings.diagVirtualDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.diagnosticsIncludeVirtual).onChange(async (value) => {
					this.plugin.settings.diagnosticsIncludeVirtual = value;
					await this.plugin.saveSettings();
				}),
			);

		/*
		 * Off by default. The debug note is what found the buffer-versus-file bug,
		 * but it writes into the vault root on every capture, which is noise during
		 * normal work.
		 */
		new Setting(containerEl)
			.setName(this.t("settings.insertDebug"))
			.setDesc(this.t("settings.insertDebugDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.writeInsertDebug).onChange(async (value) => {
					this.plugin.settings.writeInsertDebug = value;
					await this.plugin.saveSettings();
				}),
			);

		this.renderBugReports(containerEl);
	}

	/**
	 * Bug reports: the switch, and the two buttons behind it.
	 *
	 * The switch is off on a fresh install and the catalog rules require it to stay
	 * that way until the user turns it on: nothing leaves the machine by itself. The
	 * buttons only appear once it is on, so a user who never wants a report never
	 * sees a control that would send one.
	 */
	private renderBugReports(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.debug"));

		new Setting(containerEl)
			.setName(this.t("settings.debugMode"))
			.setDesc(this.t("settings.debugModeDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.debugMode).onChange(async (value) => {
					this.plugin.settings.debugMode = value;
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		containerEl.createEl("p", { cls: "setting-item-description", text: this.t("settings.debugPrivacy") });

		/*
		 * The receiver, for the day it has to move. It sits above the switch because
		 * the address may need fixing before a report is ever sent, and an empty value
		 * keeps the built-in endpoint.
		 */
		new Setting(containerEl)
			.setName(this.t("settings.debugEndpoint"))
			.setDesc(this.t("settings.debugEndpointDesc"))
			.addText((text) =>
				text
					.setPlaceholder("https://")
					.setValue(this.plugin.settings.bugReportUrl)
					.onChange(async (value) => {
						this.plugin.settings.bugReportUrl = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		if (!this.plugin.settings.debugMode) return;

		new Setting(containerEl)
			.setName(this.t("settings.debugSend"))
			.setDesc(this.t("settings.debugSendDesc"))
			.addButton((button) =>
				button
					.setButtonText(this.t("settings.debugSendButton"))
					.setCta()
					.onClick(() => {
						// the command reports the outcome itself, with the issue reference
						void this.plugin.sendBugReportNow();
					}),
			);

		new Setting(containerEl)
			.setName(this.t("settings.debugCopy"))
			.setDesc(this.t("settings.debugCopyDesc"))
			.addButton((button) =>
				button.setButtonText(this.t("settings.debugCopyButton")).onClick(() => {
					void this.plugin.copyBugReport();
				}),
			);
	}

	private renderProcessing(containerEl: HTMLElement): void {
		this.heading(containerEl, this.t("settings.processing"));

		new Setting(containerEl)
			.setName(this.t("settings.server"))
			.setDesc(this.t("settings.serverDesc"))
			.addText((text) =>
				text
					.setPlaceholder("http://127.0.0.1:8765")
					.setValue(this.plugin.settings.serverUrl)
					.onChange(async (value) => {
						this.plugin.settings.serverUrl = value.trim();
						await this.plugin.saveSettings();
					}),
			);
	}
}
