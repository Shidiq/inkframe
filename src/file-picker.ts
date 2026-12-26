import { type App, FuzzySuggestModal, type TFile } from 'obsidian';

interface FileChoice {
	placeholder: string;
	accepts(file: TFile): boolean;
	label(file: TFile): string;
	choose(file: TFile): void;
}

/** Lists files of the vault, the latest first. */
export class FilePicker extends FuzzySuggestModal<TFile> {
	constructor(app: App, private choice: FileChoice) {
		super(app);
		this.setPlaceholder(choice.placeholder);
	}

	getItems(): TFile[] {
		return this.app.vault.getFiles()
			.filter((file) => this.choice.accepts(file))
			.sort((a, b) => b.stat.mtime - a.stat.mtime);
	}

	getItemText(file: TFile): string {
		return this.choice.label(file);
	}

	onChooseItem(file: TFile): void {
		this.choice.choose(file);
	}
}
