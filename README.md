# InkFrame

Plugin kanvas stylus untuk Obsidian. Tulisan tangan disimpan sebagai `nama.ink.svg`: gambar SVG biasa yang tetap tampil tanpa plugin, dan bisa diedit lagi dengan plugin. Status: **Fase 4** (latar transparan, ekspor PNG dan PDF, dan tautan catatan; mengedit langsung di dalam catatan belum ada). Spesifikasi lengkap ada di [SPEC-inkframe.md](SPEC-inkframe.md).

![Editor InkFrame dengan toolbar di kiri: tulisan tangan, stabilo, bentuk, dan catatan tempel](docs/editor.png)

Gambar yang sama di dalam catatan:

![Catatan Obsidian dengan gambar InkFrame di antara dua paragraf](docs/catatan.png)

Tangkapan layar dari Obsidian di Mac. Tulisan pada contoh ini dibuat dengan skrip.

## Pemasangan lewat BRAT

1. Di Obsidian, pasang dan aktifkan plugin komunitas **BRAT**.
2. Jalankan perintah "BRAT: Plugins: Add a beta plugin for testing", lalu isi `Shidiq/inkframe`.
3. Aktifkan **InkFrame** di Settings > Community plugins.

InkFrame memerlukan Obsidian 1.13 ke atas. BRAT memasang versi terbaru dari halaman Releases dan bisa memperbaruinya nanti.

## Pemakaian

- **Buat:** jalankan perintah "Sisipkan gambar baru di kursor". Gambar disisipkan ke catatan dan langsung terbuka.
- **Ribbon:** tombol "Sisipkan gambar InkFrame" menyisipkan gambar baru di kursor. Catatannya harus terbuka dalam mode edit.
- **Pengaturan:** di Settings > InkFrame, pilih lokasi gambar baru (mengikuti lampiran Obsidian, satu folder di vault, atau di dekat catatannya), jenis gambar dari ribbon, latar transparan untuk gambar baru, dan posisi toolbar. Gambar lama tidak dipindahkan.
- **Edit:** ketuk ikon pensil di kanan atas gambar, ketuk dua kali gambarnya, atau jalankan "Edit gambar di kursor". Menu file juga punya "Edit gambar".
- **Navigasi:** satu jari untuk geser, dua jari untuk zoom. Di Mac, scroll untuk geser dan Cmd+scroll atau pinch untuk zoom.
- **Bentuk:** ketuk tombol Objek, pilih persegi, elips, garis, atau panah, lalu tarik dari satu ujung ke ujung lain. Warna dan tebalnya mengikuti pena.
- **Teks dan catatan tempel:** ketuk tombol Objek, pilih Teks atau Catatan tempel, lalu ketuk tempatnya dan ketik. Ketuk di luar teks untuk selesai. Untuk mengubah isinya, ketuk teks itu lagi dengan alat yang sama, atau ketuk dua kali dengan laso. Penghapus tidak mengenai teks dan catatan tempel; hapus lewat laso.
- **Gambar:** ketuk tombol Objek, lalu pilih Gambar dari vault atau Tempel gambar. Di Mac, Cmd+V juga bisa. Untuk sebagian gambar dari Safari di iPad, yang tersalin hanya alamatnya; plugin lalu mengunduh gambar itu dari situsnya. Gambar disalin ke dalam file InkFrame dengan sisi terpanjang maksimal 1600 piksel, jadi file aslinya boleh dipindah atau dihapus. Tinta dan stabilo selalu tampil di atasnya. Seperti teks, gambar dihapus lewat laso.
- **Tautan catatan:** ketuk tombol Objek, pilih Tautan catatan, lalu pilih catatannya. Hasilnya teks `[[nama catatan]]`; mengetiknya sendiri dengan alat Teks atau Catatan tempel juga bisa. Ketuk tautan dengan jari untuk membukanya, atau pilih dengan laso lalu tekan "Buka catatan". Tautan ini hanya berfungsi di editor, tidak muncul di backlink dan graph, dan tidak ikut berubah saat catatannya diganti nama.
- **Latar transparan:** ada di tombol titik tiga pada toolbar. Kertasnya hilang, dan di tema gelap tinta, bentuk, dan teks menjadi terang. Stabilo, catatan tempel, dan gambar tidak berubah. Jika plugin dimatikan, di iPad warnanya mengikuti tema sistem, bukan tema Obsidian.
- **Ekspor PNG dan PDF:** ada di tombol titik tiga yang sama dan di menu file. Hasilnya berisi halaman atau frame di atas kertas putih, dan disimpan di luar vault: di Mac lewat dialog simpan, di iPad lewat menu Bagikan (Simpan ke File, Simpan Gambar untuk PNG, AirDrop). Di Android, hasilnya masih disimpan di sebelah file gambarnya.
- **Isi PDF:** tinta berupa vektor, jadi tetap tajam saat diperbesar atau dicetak, dan teks ketik bisa dicari. Teks dengan karakter di luar huruf Latin, misalnya emoji atau huruf Yunani, menjadi gambar. Halaman yang lebih panjang dari A4 dibagi ke beberapa lembar A4, sebisa mungkin di celah antar tulisan. Halaman pendek dan kanvas tak terbatas menjadi satu lembar seukuran gambarnya.
- **Versi lama:** isi berikut hanya bisa diedit dengan versi ini ke atas: bentuk 0.4, teks dan catatan tempel 0.5, gambar 0.6, latar transparan 0.7.
- **Laso:** lingkari coretan, atau ketuk satu coretan. Tarik pilihannya untuk memindahkan, tarik sudutnya untuk mengubah ukuran, ketuk warna atau tebal untuk menggantinya. Duplikat dan Hapus ada di kiri atas.
- **Lebar halaman:** menu tiga titik di kanan atas editor.
- **Kanvas tak terbatas:** jalankan "Sisipkan kanvas tak terbatas baru di kursor", atau ubah gambar yang ada lewat menu tiga titik ("Ubah ke kanvas tak terbatas" / "Ubah ke halaman").
- **Frame:** hanya isi frame yang tampil di catatan. Awalnya frame mengikuti isi. Tekan tombol "Atur frame", lalu tarik tepi atau sudutnya untuk mengubah ukuran, atau bagian dalamnya untuk menggeser. "Frame mengikuti isi" di menu tiga titik mengembalikannya.
- **Simpan:** otomatis 1 detik setelah coretan terakhir, saat tab ditutup, dan saat aplikasi pindah ke latar belakang.

Jika file berubah dari perangkat lain saat Anda punya coretan yang belum tersimpan, versi Anda disimpan sebagai `nama (conflict YYYY-MM-DD HHmmss).ink.svg`. Ini hanya berlaku untuk gambar yang sedang terbuka. Untuk file yang tertutup, plugin sync yang menentukan versi mana yang dipakai, jadi sync dulu sebelum pindah perangkat.

## Perintah pengembangan

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang dependensi |
| `npm run dev` | Build ulang otomatis saat kode berubah |
| `npm test` / `npm run lint` | Uji unit / lint |
| `npm run deploy` | Build, lalu salin plugin ke vault uji |

Untuk rilis baru, naikkan `version` di `manifest.json` dan `package.json`, lalu buat rilis GitHub dengan tag yang sama persis (tanpa `v`) dan lampirkan `main.js`, `manifest.json`, dan `styles.css`.

`npm run deploy` membaca path dari `.env.local`:

```
VAULT_PATH="/path/ke/vault uji di Mac"
VAULT_PATH_IPAD="/path/ke/vault uji di iCloud"
```

`VAULT_PATH_IPAD` boleh dikosongkan. Script menolak path yang mengandung `Second Brain`, termasuk lewat symlink.

## Menyiapkan vault uji di iCloud

Obsidian di iPad hanya bisa membuka vault di iCloud atau di penyimpanan lokal iPad, jadi perlu satu vault uji di iCloud.

1. Di iPad, buka Obsidian, pilih **Create new vault**, beri nama `InkFrame Test`, dan aktifkan **Store in iCloud**.
2. Di Mac, tunggu sampai folder ini muncul:
   `~/Library/Mobile Documents/iCloud~md~obsidian/Documents/InkFrame Test`
3. Isi `VAULT_PATH_IPAD` di `.env.local` dengan path lengkapnya, lalu jalankan `npm run deploy`.
4. Salin isi folder `samples/` ke vault itu untuk uji preview.
5. Di iPad, tunggu sinkronisasi iCloud, tutup paksa Obsidian, lalu buka lagi.
6. Buka **Settings > Community plugins**, aktifkan community plugins, lalu aktifkan **InkFrame**.

Setelah deploy ulang, tutup paksa dan buka lagi Obsidian di iPad agar versi baru dimuat.

## Memeriksa WebView iPad dari Mac

1. iPad: **Settings > Apps > Safari > Advanced**, aktifkan **Web Inspector**.
2. Mac: **Safari > Settings > Advanced**, aktifkan **Show features for web developers**.
3. Sambungkan iPad dengan kabel dan pilih **Trust**.
4. Buka Obsidian di iPad. Di Safari Mac, buka menu **Develop > (nama iPad)** dan pilih halaman Obsidian.

Jika Obsidian tidak muncul di menu itu, versi App Store-nya tidak mengizinkan inspeksi.

## Lisensi

[MIT](LICENSE). Bentuk goresan memakai [perfect-freehand](https://github.com/steveruizok/perfect-freehand), juga berlisensi MIT; teks lisensinya disertakan di `main.js`.
