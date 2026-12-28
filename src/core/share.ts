/** Opens the share sheet. False when the system wants a new tap first, as it does when drawing the file took too long. */
export async function shareFile(file: File): Promise<boolean> {
	try {
		await navigator.share({ files: [file] });
	} catch (error) {
		const name = error instanceof Error ? error.name : '';
		if (name === 'NotAllowedError') return false;
		if (name !== 'AbortError') throw error;
	}
	return true;
}
