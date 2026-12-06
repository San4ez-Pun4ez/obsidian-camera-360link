import { App, PluginSettingTab, Setting } from "obsidian";
import type CollectionCameraPlugin from "../main";
import { DEFAULT_SETTINGS } from "../settings";
import { getPreset } from "../pipeline/preset";

export class CollectionCameraSettingTab extends PluginSettingTab {
	plugin: CollectionCameraPlugin;

	constructor(app: App, plugin: CollectionCameraPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Collection Camera" });

		containerEl.createEl("h3", { text: "Хранение" });

		new Setting(containerEl)
			.setName("Корневая папка для фото")
			.setDesc("Создаётся автоматически. Пустое значение — корень волта.")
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
			.setName("Подпапка с оригиналами")
			.setDesc("Необработанные снимки. Нужны, чтобы позже пересобрать всю коллекцию другим пресетом.")
			.addText((text) =>
				text.setValue(this.plugin.settings.rawSubfolder).onChange(async (value) => {
					this.plugin.settings.rawSubfolder = value.trim() || DEFAULT_SETTINGS.rawSubfolder;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Раскладывать по платформам")
			.setDesc("Создавать подпапку на каждую платформу внутри корневой папки.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.groupByPlatform).onChange(async (value) => {
					this.plugin.settings.groupByPlatform = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Поле платформы")
			.setDesc("Свойство frontmatter с названием платформы. Если его нет — берётся папка заметки.")
			.addText((text) =>
				text.setValue(this.plugin.settings.platformField).onChange(async (value) => {
					this.plugin.settings.platformField = value.trim() || "платформа";
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Шаблон имени файла")
			.setDesc("Доступно: {title} {platform} {date} {time}. Сторона добавляется в конец автоматически.")
			.addText((text) =>
				text
					.setPlaceholder("{title} ({date} {time})")
					.setValue(this.plugin.settings.filenameTemplate)
					.onChange(async (value) => {
						this.plugin.settings.filenameTemplate = value.trim() || DEFAULT_SETTINGS.filenameTemplate;
						await this.plugin.saveSettings();
					}),
			);

		containerEl.createEl("h3", { text: "Вставка в карточку" });

		new Setting(containerEl)
			.setName("Заголовок раздела с фото")
			.setDesc("Снимки вставляются в конец этого раздела. Эмодзи и регистр не важны. Пустое значение — вставка в курсор.")
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.photoHeading)
					.setValue(this.plugin.settings.photoHeading)
					.onChange(async (value) => {
						this.plugin.settings.photoHeading = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Формат ссылки")
			.setDesc("Wikilink понимает Obsidian и позволяет задавать размер. Markdown-ссылка переносима в другие редакторы.")
			.addDropdown((dropdown) => {
				dropdown.addOption("wikilink", "![[файл|ширина]]");
				dropdown.addOption("markdown", "![имя](путь)");
				dropdown.setValue(this.plugin.settings.embedStyle).onChange(async (value) => {
					this.plugin.settings.embedStyle = value === "markdown" ? "markdown" : "wikilink";
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("Ширина вставки, px")
			.setDesc("0 — без указания размера, картинка на всю ширину.")
			.addText((text) =>
				text.setValue(String(this.plugin.settings.embedWidth)).onChange(async (value) => {
					const parsed = Number(value);
					this.plugin.settings.embedWidth = Number.isFinite(parsed) && parsed >= 0 ? parsed : 400;
					await this.plugin.saveSettings();
				}),
			);

		containerEl.createEl("h3", { text: "Съёмка" });

		new Setting(containerEl)
			.setName("Запрашиваемое разрешение")
			.setDesc("Ширина и высота через x, например 3840x2160. Драйвер может отдать меньше.")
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
			.setName("Пресет кадрирования")
			.setDesc("Применяется к каждому снимку: одинаковый холст, поля и фон для всей коллекции.")
			.addDropdown((dropdown) => {
				for (const preset of this.plugin.settings.presets) dropdown.addOption(preset.id, preset.name);
				dropdown.setValue(this.plugin.settings.presetId).onChange(async (value) => {
					this.plugin.settings.presetId = value;
					await this.plugin.saveSettings();
					this.display();
				});
			});

		const active = getPreset(this.plugin.settings, this.plugin.settings.presetId);
		containerEl.createEl("p", {
			cls: "setting-item-description",
			text:
				"Активный пресет: " +
				active.name +
				" | аспект " +
				active.aspect.toFixed(2) +
				" | длинная сторона " +
				active.longSide +
				" px | качество " +
				Math.round(active.quality * 100) +
				"%",
		});

		new Setting(containerEl)
			.setName("Стороны предмета")
			.setDesc("Через запятую, в порядке съёмки. Эти кнопки появятся в панели.")
			.addText((text) =>
				text.setValue(this.plugin.settings.sides.join(", ")).onChange(async (value) => {
					const sides = value
						.split(",")
						.map((s) => s.trim())
						.filter((s) => !!s);
					this.plugin.settings.sides = sides.length ? sides : DEFAULT_SETTINGS.sides;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Порог предупреждения о смазе")
			.setDesc("Ниже этого значения плагин предложит переснять. 0 — отключить проверку.")
			.addText((text) =>
				text.setValue(String(this.plugin.settings.sharpnessThreshold)).onChange(async (value) => {
					const parsed = Number(value);
					if (Number.isFinite(parsed) && parsed >= 0) {
						this.plugin.settings.sharpnessThreshold = parsed;
						await this.plugin.saveSettings();
					}
				}),
			);

		containerEl.createEl("h3", { text: "Локальный сервер обработки" });

		new Setting(containerEl)
			.setName("Адрес сервера")
			.setDesc("Опционально: вырезание фона, теги, поиск дублей. Пустое значение — плагин работает полностью офлайн.")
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
