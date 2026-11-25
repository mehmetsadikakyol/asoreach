# Phase 0 — Veri kaynağı bulguları (2026-11-25)

## Çalışanlar (yerel / residential IP)

| Kaynak | Endpoint | Sonuç |
|---|---|---|
| Arama sırası (rank) | `search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?clientApplication=Software&media=software&term=…` + header `X-Apple-Store-Front: {storefrontId},29` | ✅ Sıralı ~240–250 app ID (rank derinliği ~250). İlk 8 sonuç için tam metadata. |
| Autocomplete | `…/MZSearchHints.woa/wa/hints?clientApplication=Software&term=…` | ✅ 10 öneri, sıralı. Priority alanı yok. |
| Metadata | `itunes.apple.com/lookup?id=…&country=…` | ✅ rating sayısı, ortalama, fiyat, genre, versiyon |
| Top Free/Paid/Grossing | `itunes.apple.com/{cc}/rss/top{free,paid,grossing}applications/limit=200[/genre=…]/json` | ✅ Ülke + kategori bazında, max 100 kayıt |

Notlar:
- Storefront header'ında `-1` dil eki sadece US'de geçerli; `{id},29` her ülkede çalışıyor.
- 40 ardışık arama isteği (~1/sn) → 40/40 200, throttle yok.
- ClipIt (1562464714) US: "clip it" #4, "clip edit" #4, "clip editor" #13, "video clip" #49, "alight motion" #121. TR: "clip it" #1. → upup/asomobile ile karşılaştırılıp doğrulanmalı.

## Popülarite skoru
Hints endpoint'i skor vermiyor, ama **prefix pozisyonu** güçlü bir sinyal: bir terimin kaç harflik prefix'te ve kaçıncı sırada çıktığı popülariteyi gösteriyor (örn. "c" → chatgpt, capcut… ; "clip e" → video clip editor #1). Skor = f(min prefix uzunluğu, o prefix'teki sıra). Kalibrasyon için Apple Ads popülaritesi bilinen birkaç keyword ile karşılaştırılacak.

## Search Ads (reklam veren app'ler)
MZStore search yanıtında reklam slotu **yok**. Sponsorlu sonuç cihazda ayrı, kimlik doğrulamalı bir istekle geliyor. Seçenekler:
1. Gerçek cihaz (coreappsaso Appium altyapısı) ile arama + ilk "Ad" kartını okuma.
2. Kullanıcının kendi Apple Ads hesabı → resmi Campaign Management API (kendi kampanyaları, impression share).

## ❗ Kritik: Cloudflare Worker IP'leri bloklanıyor
Worker'dan aynı istekler: search ~%70 **403**, lookup 403, RSS 403; sadece hints 200. User-Agent eklemek çözmedi.
→ Apple'a giden tüm çekimler Worker dışında, ayrı bir **crawler**'dan yapılmalı.

## ✅ AWS Lambda testi (us-east-1 + eu-central-1)
Aynı istekler Lambda'dan (Node 22): search 60/60 200 (US + TR), hints / lookup / RSS hepsi 200.
→ Crawler: **AWS Lambda + EventBridge Scheduler**, sonuçları Cloudflare API'ye push eder. Test kaynakları silindi.
