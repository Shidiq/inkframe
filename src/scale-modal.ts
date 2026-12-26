import { type App, Modal, Setting } from 'obsidian';
import { STRINGS } from './strings';

/** Asks before ink that is wider than a page is made smaller. */
export class ScaleModal extends Modal {
	constructor(app: App, private scale: () => void) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(STRINGS.scaleTitle);
		this.contentEl.createEl('p', { text: STRINGS.scaleText });
		new Setting(this.contentEl)
			.addButton((button) => button.setButtonText(STRINGS.cancel).onClick(() => this.close()))
			.addButton((button) => button.setButtonText(STRINGS.scaleToFit).setCta().onClick(() => {
				this.close();
				this.scale();
			}));
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
