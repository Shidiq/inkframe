/** Marked as deprecated in the types of Document, but nothing replaces them on iPadOS. */
interface PasteCommand {
	queryCommandSupported(name: 'paste'): boolean;
	execCommand(name: 'paste'): boolean;
}

/** An image, or the web address of one. */
export type Pasted = Blob | string;

export function imageIn(data: DataTransfer | null): Pasted | null {
	const file = [...(data?.files ?? [])].find(({ type }) => type.startsWith('image/'));
	// For WebP and other newer formats, Safari on iPadOS lets a web view see only the address.
	return file ?? data?.getData('text/uri-list').split(/\r?\n/).find((line) => /^https?:/i.test(line)) ?? null;
}

/**
 * The copied image, or null when something else was copied. Has to be called within the event of a
 * tap, and fails when the user does not allow pasting.
 */
export async function readClipboardImage(doc: Document): Promise<Pasted | null> {
	// iPadOS lists no types at all in clipboard.read() for a photo, but pastes it like any file.
	if ((doc as PasteCommand).queryCommandSupported('paste')) return paste(doc);
	for (const item of await navigator.clipboard.read()) {
		const type = item.types.find((name) => name.startsWith('image/'));
		if (type) return item.getType(type);
	}
	return null;
}

function paste(doc: Document): Pasted | null {
	const target = doc.createElement('div');
	target.contentEditable = 'true';
	// Keeps the keyboard away.
	target.inputMode = 'none';
	target.className = 'inkframe-paste';
	let pasted: DataTransfer | null = null;
	let image: Pasted | null = null;
	target.addEventListener('paste', (event) => {
		event.preventDefault();
		event.stopPropagation();
		pasted = event.clipboardData;
		image = imageIn(pasted);
	});
	doc.body.appendChild(target);
	target.focus({ preventScroll: true });
	(doc as PasteCommand).execCommand('paste');
	target.remove();
	if (!pasted) throw new Error('Pasting was not allowed');
	return image;
}
