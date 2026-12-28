import type { Background } from './core/scene';
import type { SavePlace } from './core/save-folder';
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

const savePlaces: Record<SavePlace, string> = {
	obsidian: 'Ikuti pengaturan lampiran Obsidian',
	vault: 'Satu folder di vault',
	note: 'Di dekat catatannya',
};

const settings = {
	savePlace: { name: 'Lokasi gambar baru', desc: 'Gambar yang sudah ada tidak dipindahkan.' },
	savePlaces,
	vaultFolder: { name: 'Folder gambar', desc: 'Pilih folder, atau ketik nama baru untuk membuatnya. Kosong berarti folder teratas vault.' },
	vaultFolderExample: 'Lampiran/Gambar',
	noteSubfolder: { name: 'Subfolder di dekat catatan', desc: 'Dibuat otomatis jika belum ada. Kosong berarti satu folder dengan catatannya.' },
	noteSubfolderExample: 'Gambar',
	invalidFolder: 'Nama folder tidak boleh diawali titik atau memuat \\ : * ? " < > | # ^ [ ]',
	ribbonMode: { name: 'Gambar baru dari ribbon', desc: 'Jenis gambar yang disisipkan tombol InkFrame di ribbon.' },
	modes: { page: 'Halaman', infinite: 'Kanvas tak terbatas' },
	transparent: { name: 'Latar transparan', desc: 'Untuk gambar baru. Di tema gelap, tintanya menjadi terang. Untuk gambar yang sudah ada, pakai tombol titik tiga di toolbar.' },
	toolbarSide: { name: 'Posisi toolbar', desc: 'Letak alat gambar di editor.' },
	toolbarSides: { left: 'Kiri', right: 'Kanan', bottom: 'Bawah' },
};

export const STRINGS = {
	ribbon: 'Sisipkan gambar InkFrame',
	openNoteFirst: 'Buka catatan dalam mode edit dulu, lalu letakkan kursor di tempat gambarnya.',
	settings,
	commands: {
		insertNew: 'Sisipkan gambar baru di kursor',
		insertCanvas: 'Sisipkan kanvas tak terbatas baru di kursor',
		insertExisting: 'Sisipkan gambar yang sudah ada',
		editAtCursor: 'Edit gambar di kursor',
	},
	editDrawing: 'Edit gambar',
	exportPng: 'Ekspor PNG',
	exportPdf: 'Ekspor PDF',
	exported: (path: string) => `Hasil ekspor disimpan sebagai "${path}".`,
	tapToShare: 'Hasil ekspor siap. Ketuk di sini untuk menyimpan atau membagikannya.',
	exportFailed: 'Gambar ini gagal diekspor.',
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
	insertLink: 'Tautan catatan',
	chooseNote: 'Pilih catatan yang akan ditautkan',
	openLink: 'Buka catatan',
	linkNotFound: (link: string) => `Catatan "${link}" tidak ditemukan. Mungkin namanya sudah diganti.`,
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
	more: 'Latar, ekspor, dan toolbar',
	transparent: 'Latar transparan',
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
