/**
 * Salin teks ke papan klip, dan laporkan jujur berhasil atau tidak.
 *
 * Jalur cadangan diperlukan karena navigator.clipboard tidak ada di alamat http
 * biasa (membuka aplikasi lewat alamat LAN kantor), dan bisa ditolak izinnya.
 * Nilai kembaliannya wajib diperiksa pemanggil: menulis "tersalin" padahal papan
 * klip masih berisi data lama membuat orang menempel kode barang yang salah.
 */
export async function salinTeks(teks: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(teks);
      return true;
    }
  } catch { /* ditolak: coba jalur cadangan */ }
  const ta = document.createElement("textarea");
  ta.value = teks;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, teks.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  document.body.removeChild(ta);
  return ok;
}
