import { PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import { type SavePlace, isValidFolder } from './core/save-folder';
import type { Scene } from './core/scene';
import type InkFramePlugin from './main';
import { STRINGS } from './strings';
import type { ToolbarSide } from './toolbar';

export interface Settings {
	savePlace: SavePlace;
	/** For the place 'vault'. */
	vaultFolder: string;
	/** For the place 'note'; empty is the note's own folder. */
	noteSubfolder: string;
	/** What the ribbon button inserts. */
	ribbonMode: Scene['mode'];
	/** Whether new drawings have no paper. */
	transparent: boolean;
	toolbarSide: ToolbarSide;
	scribbleTipShown: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	savePlace: 'obsidian',
	vaultFolder: '',
	noteSubfolder: '',
	ribbonMode: 'page',
	transparent: false,
	toolbarSide: 'left',
	scribbleTipShown: false,
};

export class InkFrameSettingTab extends PluginSettingTab {
	constructor(private inkframe: InkFramePlugin) {
		super(inkframe.app, inkframe);
	}

	getSettingDefinitions(): SettingDefinitionItem<keyof Settings>[] {
		const { settings } = this.inkframe;
		const text = STRINGS.settings;
		const validate = (folder: string) => isValidFolder(folder) ? undefined : text.invalidFolder;
		return [
			{ ...text.savePlace, control: { type: 'dropdown', key: 'savePlace', options: text.savePlaces } },
			{
				...text.vaultFolder,
				visible: () => settings.savePlace === 'vault',
				control: { type: 'folder', key: 'vaultFolder', placeholder: text.vaultFolderExample, includeRoot: true, validate },
			},
			{
				...text.noteSubfolder,
				visible: () => settings.savePlace === 'note',
				control: { type: 'text', key: 'noteSubfolder', placeholder: text.noteSubfolderExample, validate },
			},
			{ ...text.ribbonMode, control: { type: 'dropdown', key: 'ribbonMode', options: text.modes } },
			{ ...text.transparent, control: { type: 'toggle', key: 'transparent' } },
			{ ...text.toolbarSide, control: { type: 'dropdown', key: 'toolbarSide', options: text.toolbarSides } },
		];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		await super.setControlValue(key, value);
		this.inkframe.showToolbarSide();
		this.refreshDomState();
	}
}
