# KAAN – 3B modeller

Milli Muharip Uçak KAAN'ın üç boyutlu modelleri ve Three.js görüntüleyicisi.

## Hemen aç

**Tarayıcıda: https://pi-lau.github.io/Kaan-All-Models/**

İstersen HTML dosyalarını indirip de açabilirsin; kurulum gerekmez.

| Görüntüleyici | Model (GLB) | Sürüm |
|---|---|---|
| [KAAN.html](https://pi-lau.github.io/Kaan-All-Models/KAAN.html) | `modeller/KAAN-1.glb` | KAAN-1 (TUS-A001): güncel boya ve gövde |
| [KAAN_kaan1_ilk.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_kaan1_ilk.html) | `modeller/KAAN-1_eski_govde.glb` | KAAN-1 boyası, özgün gövde |
| [KAAN_prototip.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_prototip.html) | `modeller/KAAN_prototip_2024.glb` | 2024 ilk uçuş prototipi |
| [KAAN_onceki.html](https://pi-lau.github.io/Kaan-All-Models/KAAN_onceki.html) | `modeller/KAAN_ilk_boya.glb` | Özgün boya |

Görüntüleyicide kanopi ve iniş takımı açılıp kapanır; motor ateşleme, art yakıcı, fren paraşütü, koltuk fırlatma ve ses hızını aşma canlandırmaları vardır.

GLB dosyalarındaki animasyonlar: `Kokpit_Ac`, `Inis_Takimi_Topla`.

## Kaynak dosyalar

`TUSAS_MMU_KAAN_V5_Nete.obj/.mtl/.stl` ve `MMU_DisKaplama_X31.png`

## Geliştirme

```
cd threejs
npm install
npm run dev                    # görüntüleyici
npm run convert                # OBJ -> GLB (KAAN-1)
npm run convert -- prototip    # ya da: klasik
npm run standalone             # tek dosyalık KAAN.html
```

KAAN-1 gövde ölçüleri video karelerinden çıkarılmıştır; yaklaşıktır, resmî değildir.
