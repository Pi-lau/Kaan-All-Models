# KAAN – 3B modeller

Milli Muharip Uçak KAAN'ın üç boyutlu modelleri ve Three.js görüntüleyicisi.

## Hemen aç

**Tarayıcıda: https://pi-lau.github.io/Kaan-All-Models/**

İstersen HTML dosyalarını indirip de açabilirsin; kurulum gerekmez.

| Görüntüleyici | Model (GLB) | Sürüm |
|---|---|---|
| [KAAN.html](https://pi-lau.github.io/Kaan-All-Models/KAAN.html) | `modeller/KAAN.glb` | Siyah KAAN yazılı gri kaplama, güncel gövde |
| [KAAN_kaan1.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_kaan1.html) | `modeller/KAAN-1.glb` | KAAN-1 (TUS-A001) boyası, güncel gövde |
| [KAAN_kaan1_ilk.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_kaan1_ilk.html) | `modeller/KAAN-1_eski_govde.glb` | KAAN-1 boyası, özgün gövde |
| [KAAN_prototip.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_prototip.html) | `modeller/KAAN_prototip_2024.glb` | 2024 ilk uçuş prototipi |
| [KAAN_onceki.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_onceki.html) | `modeller/KAAN_ilk_boya.glb` | Özgün boya |

Görüntüleyicide pistten kalkış, seyir ve piste iniş yapılır; “Kontrolü al” ile uçak klavyeyle uçurulur (W/S gaz-fren, A/D dümen, Num 8/5 veya ↑/↓ burun, Num 4/6 veya ←/→ yatış, G takım, Boşluk ateş, Tab silah, V kamera, C geri bakış, F atlama); kanopi ve iniş takımı açılıp kapanır; motor ateşleme, art yakıcı, fren paraşütü, koltuk fırlatma ve ses hızını aşma canlandırmaları vardır.

Görüntü: zamansal kenar yumuşatma, HDR ışık, temas gölgesi, hacimli bulutlar. Yavaş bilgisayarda kalite kendiliğinden iner; “Grafik” menüsünden de seçilir.

## Teknik özellikler

| | |
|---|---|
| Kanat açıklığı | 13,4 m |
| Kanat alanı | 71,6 m² |
| Uzunluk | 20,3 m |
| Yükseklik | 5 m |
| Azami kalkış ağırlığı | 34.750 kg |
| İtki | 2 × 13.150 kgf |
| Azami hız | Mach 1,8 (40.000 ft) |
| Servis tavanı | 16.764 m |
| G sınırı | +9 / -3,5 G |

Kaynak: [TUSAŞ KAAN sayfası](https://www.tusas.com/urunler/ucak/ozgun-gelistirme/kaan). Elle uçuşta azami hız, tavan ve G sınırı bu değerlere göredir; alçaktaki hız sınırı (Mach 1,1) ve hızlanma tahminidir.

GLB dosyalarında 1 birim 1 metredir. Güncel gövdede kanat açıklığı ve uzunluk resmî ölçüdedir (uzunluğa burun probu dâhil değildir); özgün gövdede yalnızca kanat açıklığı tutturulmuştur.

GLB dosyalarındaki animasyonlar: `Kokpit_Ac`, `Inis_Takimi_Topla`.

## Kaynak dosyalar

`TUSAS_MMU_KAAN_V5_Nete.obj/.mtl/.stl` ve `MMU_DisKaplama_X31.png`

## Geliştirme

```
cd threejs
npm install
npm run dev                    # görüntüleyici
npm run convert                # OBJ -> GLB (KAAN yazılı gri)
npm run convert -- kaan1       # ya da: prototip, klasik
npm run standalone             # modeller/*.glb -> tek dosyalık KAAN*.html
```

Gövdenin ayrıntılı hatları video karelerinden çıkarılmıştır; yaklaşıktır, resmî değildir.
