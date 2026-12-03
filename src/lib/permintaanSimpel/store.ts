"use client";
/**
 * Penyimpanan Permintaan Kapal (Simpel) — satu permintaan = satu baris
 * `projects` dengan payload.kind = "permintaan_simpel", seperti modul lain,
 * supaya semua yang login melihat daftar yang sama. Salinan lokal dipakai
 * saat Supabase tak terjangkau supaya isian tidak hilang.
 */
import { useCallback, useEffect, useState } from "react";
import { supabase, isSupabaseReady } from "@/lib/supabase";
import { catatBackup } from "@/lib/backup/local";
import { beritahu } from "@/components/Konfirmasi";
import { PermintaanSimpel } from "./types";

export const KIND = "permintaan_simpel";
const LS = "permintaan_simpel";

const lsBaca = (): PermintaanSimpel[] => {
  try { return JSON.parse(localStorage.getItem(LS) || "[]"); } catch { return []; }
};
const lsTulis = (x: PermintaanSimpel[]) => {
  try { localStorage.setItem(LS, JSON.stringify(x)); } catch { /* kuota penuh */ }
};

export function usePermintaanSimpel() {
  const [items, setItems] = useState<PermintaanSimpel[]>([]);
  const [loading, setLoading] = useState(false);
  const [galat, setGalat] = useState("");

  const refresh = useCallback(async () => {
    if (!supabase) { setItems(lsBaca()); return; }
    setLoading(true); setGalat("");
    try {
      const { data, error } = await supabase.from("projects")
        .select("id,payload,created_at")
        .filter("payload->>kind", "eq", KIND)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []).map((r: any) => ({ ...r.payload, id: r.id } as PermintaanSimpel));
      setItems(rows); lsTulis(rows);
    } catch (e: any) {
      console.error("[permintaan-simpel] gagal memuat", e);
      setGalat(e?.message || "gagal memuat permintaan");
      setItems(lsBaca());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const simpan = useCallback(async (it: PermintaanSimpel): Promise<boolean> => {
    const now = new Date().toISOString();
    const item: PermintaanSimpel = { ...it, createdAt: it.createdAt || now, updatedAt: now };
    if (!supabase) {
      const cur = lsBaca();
      const i = cur.findIndex((x) => x.id === item.id);
      if (i >= 0) cur[i] = item; else cur.unshift(item);
      lsTulis(cur); setItems([...cur]); return true;
    }
    const payload = { ...item, kind: KIND };
    const { error } = await supabase.from("projects").upsert({
      id: item.id,
      nama_kapal: item.kapal || null,
      tahun: parseInt((item.tglMasuk || "").slice(0, 4)) || null,
      payload,
    });
    if (error) { void beritahu("Gagal simpan: " + error.message); return false; }
    catatBackup(KIND, item.id, payload, `${item.kapal} - ${item.barang}`.slice(0, 120));
    await refresh();
    return true;
  }, [refresh]);

  const hapus = useCallback(async (id: string) => {
    if (!supabase) {
      const cur = lsBaca().filter((x) => x.id !== id);
      lsTulis(cur); setItems(cur); return;
    }
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) { void beritahu("Gagal hapus: " + error.message); return; }
    await refresh();
  }, [refresh]);

  return { items, loading, galat, refresh, simpan, hapus, supabaseReady: isSupabaseReady };
}
