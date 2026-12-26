# InkFrame: plugin kanvas stylus untuk Obsidian

> Nama kerja `inkframe`, boleh diganti. Dokumen ini adalah spesifikasi sekaligus instruksi untuk Claude Code.

## 1. Peran dan cara kerja

Kamu membangun plugin Obsidian dalam TypeScript. Penggunanya satu orang: dosen geofisika yang menulis tangan di iPad dan membaca catatan di MacBook.

Aturan kerja:

1. Kerjakan **satu fase per giliran**. Di akhir tiap fase, berhenti, laporkan hasil terhadap kriteria lulus, lalu tunggu konfirmasi saya.
2. Kamu tidak bisa menguji Apple Pencil. Untuk hal yang hanya bisa diuji di iPad, beri saya checklist uji manual yang singkat. Jangan menyatakan "berfungsi di iPad" sebelum saya melaporkan hasilnya.
3. Verifikasi setiap API Obsidian terhadap `node_modules/obsidian/obsidian.d.ts`. Jangan menebak. Jika terpaksa memakai API tak terdokumentasi, isolasi di `src/obsidian-internal.ts`, beri fallback, dan beri tahu saya.
4. Jika spesifikasi ini ternyata keliru atau ada jalan yang lebih sederhana, katakan sebelum menulis kode.
5. Jangan menambah fitur di luar cakupan fase.
6. **Jangan pernah** menulis ke vault utama saya (`~/Documents/Second Brain/`). Semua pengujian memakai vault uji terpisah.

## 2. Masalah yang diselesaikan

Tulisan tangan dan sketsa harus bisa disisipkan di antara paragraf Markdown, diedit lagi kapan saja, dan **tetap terbaca di Reading view**. Kanvas infinite biasa gagal pada poin terakhir: jika seluruh isinya dipaskan ke lebar catatan, tulisannya menjadi terlalu kecil.

Karena itu ada dua mode:

| | `page` (default) | `infinite` |
|---|---|---|
| Lebar | Tetap, default 768 unit logis, bisa diatur per file | Tidak terbatas |
| Tinggi | Bertambah otomatis ke bawah saat tulisan mendekati tepi | Tidak terbatas |
| Navigasi | Scroll vertikal; tampilan awal *fit to width*; zoom boleh, tetapi tidak bisa keluar dari sisi kiri/kanan halaman | Pan dan zoom bebas |
| Preview di catatan | Seluruh halaman, selebar kolom catatan | Hanya isi **frame** yang dipilih pengguna |
| Cocok untuk | Catatan kuliah, penurunan rumus | Mind map, sketsa besar |

**Frame** adalah persegi panjang yang bisa digeser dan diubah ukurannya di kanvas `infinite`, dan menentukan area preview. Jika belum diatur, pakai bounding box seluruh isi ditambah margin. Tampilkan peringatan kecil jika lebar frame melebihi 2x lebar halaman default, karena preview akan sulit dibaca.

Konversi mode:
- `page` ke `infinite`: tanpa kehilangan; batas halaman menjadi frame awal.
- `infinite` ke `page`: jika isi lebih lebar dari halaman, tawarkan "skalakan agar muat" atau "batal". Jangan memotong isi diam-diam.

## 3. Keputusan arsitektur

Ini keputusan awal beserta alasannya. Tantang jika kamu menemukan bukti yang membantahnya.

### 3.1 Format file: SVG yang bisa diedit

- Satu gambar = satu file `nama.ink.svg`. Ekstensi sebenarnya tetap `svg`.
- Isi visual adalah SVG biasa. Data sumber (scene) disimpan sebagai JSON terkompresi dan di-encode base64 di dalam elemen `<metadata>`, dengan `schemaVersion`.
- Disisipkan dengan sintaks standar: `![[nama.ink.svg]]`.
- Alasan: Obsidian sudah merender SVG secara native, jadi preview seharusnya tetap muncul di Reading view, Live Preview, ekspor PDF, dan saat plugin dimatikan. Tidak ada file pendamping yang bisa terpisah saat sync.

Konsekuensi yang harus ditangani:
- SVG di dalam `<img>` tidak memuat sumber eksternal. Gambar harus di-embed sebagai data URI (perkecil dulu, sisi terpanjang maksimal 1600 px), dan teks memakai font sistem.
- SVG di dalam `<img>` tidak mengikuti tema Obsidian. Default: kertas putih dan tinta gelap di kedua tema. Opsi latar transparan dengan inversi di dark mode masuk Fase 4.
- Jangan mendaftarkan ulang ekstensi `svg`, karena sudah dimiliki Obsidian. Buka editor lewat command, menu file, dan gestur pada embed.
- Baca file dengan `DOMParser`. Jangan memasukkan isi SVG lewat `innerHTML`.
- Bulatkan koordinat ke 0,1 unit dan sederhanakan titik stroke agar ukuran file terkendali.

### 3.2 Engine: buatan sendiri dan kecil

- Canvas 2D ditambah `perfect-freehand` (MIT) untuk bentuk stroke. Tanpa React.
- Jangan memakai tldraw: SDK-nya memerlukan license key untuk produksi.
- Jangan memakai paket Excalidraw: fiturnya jauh melebihi kebutuhan ini dan bundle-nya besar.
- Dua lapisan canvas: `wet` untuk stroke yang sedang digambar, `dry` untuk stroke yang selesai. Saat menulis, hanya `wet` yang digambar ulang.
- Ukuran canvas mengikuti **viewport**, bukan ukuran dokumen, karena iOS membatasi luas canvas. Batasi `devicePixelRatio` ke 2.
- Gunakan spatial index sederhana (grid) agar hanya objek yang terlihat yang digambar.
- Core engine (`src/core/`) tidak boleh mengimpor `obsidian`, supaya bisa diuji unit.

### 3.3 Input stylus

- Pointer Events. `pointerType === "pen"` menggambar; `touch` untuk navigasi; `mouse` menggambar di desktop.
- Satu jari pan, dua jari pinch-zoom. Sediakan opsi "gambar dengan jari", default mati.
- Palm rejection: selama pen aktif dan 300 ms setelahnya, abaikan semua `touch`. Jika pen turun saat gestur sentuh berlangsung, batalkan gestur itu.
- Pakai `getCoalescedEvents()` dan `getPredictedEvents()` hanya jika tersedia (feature detection). Titik prediksi hanya untuk tampilan, tidak pernah disimpan.
- `touch-action: none` pada canvas, serta listener `touchmove` non-passive dengan `preventDefault()` untuk mengurangi event yang hilang akibat Scribble di iPadOS. Tampilkan sekali saran mematikan Scribble di Settings > Apple Pencil.
- Tekanan **opsional**: sebagian model Apple Pencil (USB-C) tidak mengirim tekanan. Jika nilainya konstan sepanjang stroke, simulasikan ketebalan dari kecepatan.
- Jangan pakai `desynchronized: true` secara default; ada laporan tinta rusak di sebagian versi WebKit.
- Double-tap dan squeeze Apple Pencil tidak tersedia bagi plugin. Jangan mencoba mengimplementasikannya. Sediakan tombol pen/eraser yang besar dan mudah dijangkau.

### 3.4 Integrasi Obsidian

- `isDesktopOnly: false`. Dilarang memakai API Node.js atau Electron di kode runtime.
- Editor adalah `ItemView` di tab. Di mobile, tampil penuh.
- Embed: biarkan Obsidian merender gambarnya. Plugin hanya memasang event delegation pada `.internal-embed` yang `src`-nya mengarah ke `.ink.svg`: tombol "Edit" (muncul saat hover di desktop, selalu terlihat tetapi samar di mobile) dan double-tap untuk membuka editor. Pasang juga di popout window. Resolve file dengan `metadataCache.getFirstLinkpathDest`.
- Setelah file disimpan, segarkan `src` semua embed terkait yang sedang terbuka.
- Lokasi file baru mengikuti pengaturan attachment Obsidian (`fileManager.getAvailablePathForAttachment`).
- Perubahan file memakai `vault.process` atau `vault.modify`, bukan `adapter`.

### 3.5 Keamanan data

- Autosave 1 detik setelah stroke terakhir, juga saat view ditutup dan saat `visibilitychange` menjadi `hidden` (iPadOS dapat menghentikan aplikasi di latar belakang).
- Vault di-sync ke beberapa perangkat dengan Remotely Save. Jika file berubah di disk:
  - tidak ada perubahan lokal: muat ulang;
  - ada perubahan lokal: simpan versi lokal sebagai `nama (conflict YYYY-MM-DD HHmmss).ink.svg`, muat versi disk, dan tampilkan Notice. Jangan menimpa diam-diam.
- Jika metadata rusak atau `schemaVersion` lebih baru dari yang didukung: buka read-only dan jangan menyimpan.
- Jangan menulis file jika scene tidak berubah.

## 4. Fase

### Fase 0: spike di iPad (gerbang utama)

Tujuan: membuktikan rasa menulis di WebView Obsidian cukup baik sebelum membangun hal lain.

- Scaffold dari pola `obsidian-sample-plugin` (esbuild, TypeScript strict, ESLint, Vitest).
- Satu view: canvas kosong, pen hitam, wet/dry layer, palm rejection, pan dan pinch. Tanpa simpan.
- Overlay debug yang bisa dimatikan: `pointerType`, tekanan, jumlah coalesced events, sampel per detik, waktu render per frame.
- Script `npm run deploy` yang menyalin `main.js`, `manifest.json`, `styles.css` ke folder plugin di vault uji. Path dibaca dari `.env.local`. Script harus menolak path yang mengandung `Second Brain`.
- README singkat: menyiapkan vault uji di iCloud dan memeriksa WebView iPad lewat Safari Web Inspector.

Lulus jika saya melaporkan: menulis satu paragraf cepat tanpa stroke hilang, telapak tangan tidak meninggalkan coretan, dan jeda tinta dapat diterima. **Jika tidak lulus setelah dua kali perbaikan, berhenti dan sarankan apakah proyek ini layak dilanjutkan.**

### Fase 1: mode `page` dari awal sampai akhir

- Format `.ink.svg`: simpan, muat, dan validasi.
- Mode `page` dengan tinggi yang bertambah otomatis.
- Pen, highlighter, eraser (per stroke), undo/redo, 4 warna, 3 ketebalan.
- Latar: polos, garis, grid, titik.
- Command "Sisipkan gambar baru di kursor", "Sisipkan gambar yang sudah ada", dan "Edit gambar di kursor".
- Tombol Edit dan double-tap pada embed di Reading view dan Live Preview.
- Seluruh bagian 3.5.

Lulus jika:
- buat, tulis, tutup, buka, edit lagi menghasilkan scene identik (uji unit round-trip);
- preview terbaca di Reading view tanpa zoom, di Mac dan iPad;
- preview tetap tampil saat plugin dimatikan dan saat ekspor PDF;
- file berisi 1.000 stroke berukuran di bawah 1,5 MB (ukur; jika meleset, laporkan angkanya dan opsinya);
- skenario konflik di 3.5 lulus uji.

### Fase 2: mode `infinite` dan frame

- Pan/zoom bebas (10% sampai 800%), tombol "fit isi" dan "fit frame".
- Frame yang bisa diubah, dipakai sebagai `viewBox` SVG.
- Pilihan mode saat membuat gambar dan konversi antarmode.

Lulus jika pan dan zoom pada 3.000 stroke tetap minimal 50 fps di Mac dan saya nyatakan nyaman di iPad, dan preview hanya menampilkan isi frame.

### Fase 3: objek ala Freeform

- Lasso select: pindah, skala, duplikat, hapus, ubah warna.
- Teks, persegi, elips, garis, panah, sticky note.
- Gambar dari vault dan clipboard.

Lulus jika semua objek lolos uji round-trip dan tampil benar di preview.

### Fase 4: penyempurnaan (tanyakan dulu mana yang saya mau)

- Mengedit langsung di dalam catatan, tanpa membuka tab. Ini sengaja ditunda: Live Preview dapat menghancurkan widget saat di-scroll, dan gestur pen berebut dengan scroll catatan.
- Latar transparan dan inversi di dark mode.
- Ekspor PNG.
- Link `[[catatan]]` di dalam kanvas.

## 5. Di luar cakupan

Kolaborasi real-time, OCR, anotasi PDF, layanan cloud, telemetri, konektor otomatis antarobjek, dan publikasi ke direktori komunitas.

## 6. Desain antarmuka

Minimalis, hitam-putih, kontras tinggi. Satu toolbar mengambang yang bisa dipindah ke kiri, kanan, atau bawah. Target sentuh minimal 44 px. Gunakan CSS variable Obsidian dan ikon Lucide lewat `setIcon`. Teks UI dalam Bahasa Indonesia, dikumpulkan di satu file.

## 7. Mulai

Sebelum menulis kode Fase 0:

1. Baca repo plugin **Blackboard** karya James Wolensky (lisensi MIT): input pen, palm rejection, dan embed. Nilai jujur: apakah fork plus mode `page` lebih murah daripada membangun dari nol?
2. Sampaikan rekomendasi "fork" atau "dari nol" dengan alasan, maksimal 15 baris. Jika ada kode yang dipakai, pertahankan copyright notice.
3. Sampaikan maksimal 3 risiko terbesar yang kamu lihat di spesifikasi ini.
4. Tanyakan path vault uji, model iPad, dan model Apple Pencil saya.
5. Tunggu jawaban saya.
