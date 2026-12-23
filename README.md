# Web-rumahrapaa

Portofolio personal statis dengan ruang arsip privat untuk cerita dan foto. Arsip menggunakan Supabase Edge Function dan bucket privat; PIN dan service-role key tidak dimasukkan ke kode frontend.

## Menghubungkan GitHub Actions ke Supabase

Repo ini memiliki workflow untuk deploy otomatis fungsi `archive` ke project Supabase setiap ada perubahan pada `supabase/functions/archive/` atau `supabase/config.toml`.

1. Buat token di [Supabase Account → Access Tokens](https://supabase.com/dashboard/account/tokens). Jangan kirim atau commit token tersebut.
2. Buka **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**.
3. Isi nama secret `SUPABASE_ACCESS_TOKEN`, tempel token sebagai nilainya, lalu simpan.
4. Jalankan workflow **Actions → Deploy Supabase archive → Run workflow** untuk deploy pertama. Deploy berikutnya berjalan otomatis saat file fungsi/config diubah pada `main`.

## Menyiapkan arsip privat

1. Project Supabase sudah diarahkan dari frontend melalui `supabase-config.js`.
2. Di Supabase Dashboard > **SQL Editor**, jalankan isi `supabase/schema.sql`. Jalankan ulang setelah perubahan skema agar tabel video dan batas penyimpanan diperbarui; foto lama akan tetap tersedia.
3. Di **Edge Functions → Secrets**, isi `ARCHIVE_PIN` dengan PIN baru yang tidak pernah dipublikasikan, `ARCHIVE_SESSION_SECRET` dengan string acak rahasia minimal 32 karakter, dan `VIDEO_COMPRESS_SECRET` dengan string acak rahasia minimal 32 karakter yang berbeda dari `ARCHIVE_SESSION_SECRET`. Simpan nilai `VIDEO_COMPRESS_SECRET` untuk dipakai juga di Railway. Jangan commit atau bagikan secrets ini.
4. Pastikan secrets bawaan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` tersedia untuk fungsi. Jangan pernah masukkan service-role key ke frontend atau GitHub repo.
5. Setelah workflow pertama berhasil, buka situs dan gunakan PIN. Unggah JPG, PNG, atau WebP hingga 20 MB; browser mengecilkan foto dan mengubahnya ke JPEG sebelum diunggah ke bucket `kenangan` yang privat. Format yang tidak didukung browser (misalnya HEIC di beberapa perangkat) perlu dikonversi ke JPG terlebih dahulu.

### Kompresi video lewat Railway

1. Di Railway, buat project baru lalu pilih **Deploy from GitHub repo** dan hubungkan repo situs ini.
2. Pada service, buka **Settings** dan atur **Root Directory** menjadi `/video-compressor`. Railway akan menggunakan `railway.json` dan Dockerfile di folder tersebut untuk memasang FFmpeg dan menjalankan server.
3. Di pengaturan service > **Variables**, tambahkan `VIDEO_COMPRESS_SECRET` dengan nilai acak minimal 32 karakter yang sama dengan secret Supabase, serta `ALLOWED_ORIGIN` dengan origin situs, misalnya `https://raparaja43-star.github.io`. Jangan memasukkan path halaman setelah `.io`.
4. Deploy service. Pada **Settings > Networking**, pilih **Generate Domain** untuk membuat domain publik Railway.
5. Ganti nilai `videoCompressorUrl` pada `supabase-config.js` dengan domain publik itu, tanpa garis miring di akhir. Contohnya `https://nama-service.up.railway.app`. Jangan biarkan nilai contoh `YOUR_RAILWAY_DOMAIN`.
6. Di Supabase Dashboard > **Edge Functions → Secrets**, pastikan `VIDEO_COMPRESS_SECRET` memiliki nilai yang sama. Deploy ulang fungsi `archive` setelah perubahan kodenya masuk ke `main`.

Video di atas batas unggah dikirim lewat HTTPS ke Railway, dikompres dengan FFmpeg (target sekitar 49 MiB untuk arsip atau 19 MiB untuk Ruang Rahasia, maksimal 540p/20 fps), lalu dikirim kembali ke browser untuk diunggah ke Supabase Storage privat. Token kompresi berdurasi singkat hanya diterbitkan oleh Edge Function setelah sesi arsip/ruang tervalidasi. Server membatasi input 150 MiB dan durasi 10 menit; file sementara dihapus setelah selesai. Video privat diproses sementara oleh service Railway. Pantau pemakaian dan kredit Railway; kompresi video menggunakan CPU dan memori, sehingga video resolusi tinggi atau proses bersamaan dapat menghabiskan sumber daya lebih cepat. Arsip mendukung maksimal 2 video, masing-masing maksimal 50 MB; Ruang Rahasia mendukung maksimal 5 video, masing-masing maksimal 20 MB.

Fitur **Ruang Rahasia** memungkinkan pengunjung membuat ruang terpisah untuk cerita, maksimal 20 foto, dan maksimal 5 video (maksimal 20 MB per video). Sandi minimal 12 karakter, disimpan dalam bentuk hash, dan dipakai sebagai satu-satunya cara menemukan ruang. Sandi yang sama membuka ruang yang sama; bagikan hanya kepada orang tepercaya. Setelah menjalankan ulang `supabase/schema.sql`, deploy fungsi `archive`.

**Penting:** PIN enam digit mudah ditebak. Fungsi membatasi 5 kegagalan per IP setiap 15 menit; untuk privasi lebih kuat gunakan PIN/frasa panjang. Siapa pun yang mengetahui PIN dapat melihat, menambah, dan menghapus foto serta cerita. Jangan simpan informasi sangat sensitif.

## Portofolio pribadi

Fitur **Kenali saya** membuka profil dan ruang cerita/video terbatas. Jalankan ulang `supabase/schema.sql` untuk menyiapkan ruang khusus portofolio, lalu deploy ulang Edge Function `archive` setelah perubahan masuk. Verifikasi memerlukan nama dan tanggal lahir yang cocok dengan daftar Edge Function. Daftar rahasia tidak perlu lagi disimpan sebagai `PORTFOLIO_ALLOWED_NAMES`.

Verifikasi nama dan tanggal lahir membatasi akses, tetapi keduanya bukan bukti identitas formal—orang lain dapat mengetik data yang diketahui. Untuk menjaga data lebih privat, bagikan fitur ini hanya pada situs yang dipercaya atau tambahkan faktor rahasia (PIN) di masa mendatang. Portofolio membatasi maksimal 2 cerita dan 1 video. Cerita di semua ruang dapat memiliki gambar latar opsional; gambar diproses menjadi JPEG maksimal 3,5 MB dan disimpan privat di bucket `kenangan`. Jalankan `supabase/schema.sql` setelah perubahan skema cerita agar gambar latar dapat disimpan. Foto profil dimuat dari `rapa-profile.png` di root situs; letakkan foto yang ingin dipakai dengan nama tersebut.

Foto yang sebelumnya pernah masuk ke repo publik masih dapat tersimpan di riwayat commit lama. Menghapusnya sepenuhnya memerlukan penulisan ulang riwayat Git.

## Menjalankan

Buka `index.html` atau gunakan server lokal. Arsip baru aktif setelah skema SQL dijalankan, secrets diatur, dan workflow deploy sukses.

### Berbagi lokasi secara sukarela

Saat situs dibuka, browser otomatis diminta izin lokasi dan tombol tidak diperlukan untuk memulai permintaan. Browser tetap menampilkan dialog izin bawaan dan pengguna harus menyetujuinya. Pada browser mobile yang mensyaratkan gestur pengguna, permintaan akan dicoba kembali saat ada interaksi pertama. Jika disetujui, koordinat tepat dan akurasi dikirim ke Edge Function dan disimpan privat di tabel `location_shares`; tabel tidak dapat dibaca oleh pengunjung. Data dihapus otomatis setiap jam setelah melewati 30 hari. Pemilik situs dapat melihatnya di Supabase Dashboard > **Table Editor → location_shares**. Untuk mengaktifkan fitur, jalankan ulang `supabase/schema.sql` di SQL Editor, lalu deploy fungsi `archive`.

### Panel admin

Panel **Masuk sebagai admin** ada di menu **Opsi**. Autentikasi diverifikasi oleh Edge Function, bukan oleh JavaScript publik. Atur secret `ADMIN_PASSWORD` di Supabase Dashboard > **Edge Functions → Secrets** dengan kata sandi acak minimal 16 karakter; kata sandi yang pendek seperti PIN enam digit tidak diterima. Jangan taruh kata sandi admin di repo atau frontend. Login dibatasi setelah lima percobaan gagal per IP selama 15 menit dan sesi admin berlaku satu jam. Setelah mengubah skema, jalankan ulang `supabase/schema.sql` dan deploy fungsi `archive`. Panel menampilkan lokasi yang dibagikan secara sukarela dan foto depan; foto yang diunggah menjadi publik.
