import { App, PluginSettingTab, Setting } from "obsidian";
import type Camera360LinkPlugin from "../main";
import {
	DEFAULT_SETTINGS,
	MAX_IMAGE_QUALITY,
	MIN_IMAGE_QUALITY,
	clampImageQuality,
} from "../settings";
import { getPreset, listPresets } from "../pipeline/preset";
import { LanguageSetting } from "../i18n";
import type { ImageFormat } from "../types";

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
