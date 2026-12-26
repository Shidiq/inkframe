import type { Background } from './core/scene';
import type { Kind, ShapeTool, TextTool } from './core/shape';

const backgrounds: Record<Background, string> = {
	plain: 'Polos',
	lines: 'Garis',
	grid: 'Grid',
	dots: 'Titik',
};

const object: Record<ShapeTool | TextTool, string> = {
	rectangle: 'Persegi',
	ellipse: 'Elips',
	line: 'Garis',
	arrow: 'Panah',
	text: 'Teks',
	note: 'Catatan tempel',
};

const thickness = ['Tipis', 'Sedang', 'Tebal'];
const fontSize = ['Kecil', 'Sedang', 'Besar'];
const sizes: Record<Kind, string[]> = { pen: thickness, highlighter: thickness, text: fontSize, note: fontSize };

export const STRINGS = {
	commands: {
		insertNew: 'Sisipkan gambar baru di kursor',
		insertCanvas: 'Sisipkan kanvas tak terbatas baru di kursor',
		insertExisting: 'Sisipkan gambar yang sudah ada',
		editAtCursor: 'Edit gambar di kursor',
	},
	editDrawing: 'Edit gambar',
	drawingName: 'Gambar',
	chooseDrawing: 'Pilih gambar yang akan disisipkan',
	toolbar: 'Alat gambar',
	pen: 'Pena',
	highlighter: 'Stabilo',
	eraser: 'Penghapus',
	lasso: 'Laso',
	objects: 'Objek',
	object,
	typeText: 'Ketik teks',
	insertImage: 'Gambar dari vault',
	pasteImage: 'Tempel gambar',
	chooseImage: 'Pilih gambar dari vault',
	noImageCopied: 'Tidak ada gambar yang bisa dibaca di clipboard. Jika gambarnya sudah disalin, coba salin tangkapan layarnya.',
	pasteFailed: 'Clipboard tidak bisa dibaca. Jika muncul tombol Paste atau Tempel, ketuk tombol itu.',
	downloading: 'Mengunduh gambar…',
	downloadFailed: 'Gambar tidak bisa diunduh dari alamat yang tersalin. Ambil tangkapan layar gambarnya, salin, lalu tempel lagi.',
	imageFailed: 'Gambar ini tidak bisa dibuka di perangkat ini.',
	selection: 'Pilihan',
	duplicate: 'Duplikat',
	remove: 'Hapus',
	undo: 'Urungkan',
	redo: 'Ulangi',
	more: 'Latar dan toolbar',
	moveToolbar: 'Pindahkan toolbar',
	backgrounds,
	sizes,
	color: (name: string) => `Warna ${name}`,
	toInfinite: 'Ubah ke kanvas tak terbatas',
	toPage: 'Ubah ke halaman',
	autoFrame: 'Frame mengikuti isi',
	frame: 'Frame',
	adjustFrame: 'Atur frame',
	showFrame: 'Tampilkan frame',
	showInk: 'Tampilkan semua isi',
	wideFrame: 'Frame ini lebar, jadi tulisannya akan kecil di catatan.',
	scaleTitle: 'Isi lebih lebar dari halaman',
	scaleText: 'Semua isi akan diperkecil agar muat di lebar halaman. Tidak ada yang terpotong, dan perubahan ini bisa diurungkan.',
	scaleToFit: 'Skalakan agar muat',
	cancel: 'Batal',
	pageWidth: (width: number) => `Lebar halaman ${width}`,
	conflict: (path: string) => `Gambar ini juga diubah di perangkat lain. Versi Anda disimpan sebagai "${path}".`,
	saveFailed: 'Gambar gagal disimpan. InkFrame mencoba lagi setelah coretan berikutnya atau saat tab ditutup.',
	createFailed: 'Gambar baru gagal dibuat.',
	readOnly: {
		corrupt: 'Data gambar ini rusak atau bukan buatan InkFrame, jadi hanya bisa dilihat. File tidak diubah.',
		newer: 'Gambar ini dibuat dengan InkFrame yang lebih baru, jadi hanya bisa dilihat. Perbarui plugin untuk mengeditnya.',
	},
	scribbleTip: 'Jika ada coretan yang hilang saat menulis, matikan Scribble di Settings > Apple Pencil.',
};
