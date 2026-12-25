# Kitaplık

Evdeki kitapları kaydetmek, aramak ve ödünç verilenleri takip etmek için web uygulaması. Telefonda ana ekrana eklenebilir (PWA).

## Çalıştırma

```sh
docker compose up -d --build      # http://localhost:3000
```

İlk açılışta oluşturulan hesap yönetici olur; diğer aile üyelerini "hesap" sayfasından ekler. Sunucuyu internete açmadan önce bu hesabı oluştur.

Ayarlar için `.env.example` dosyasını `.env` olarak kopyala. `GOOGLE_BOOKS_API_KEY` isteğe bağlıdır.

Barkod okutmak için telefonda HTTPS gerekir (tarayıcı kuralı).

## Sunucuya kurulum (HTTPS)

Gerekenler: Docker kurulu bir sunucu, sunucunun IP adresine yönlenen bir alan adı (A kaydı) ve dışarıya açık 80 ile 443 portları.

1. Projeyi sunucuya kopyala.
2. `.env.example` dosyasını `.env` olarak kopyala; `COMPOSE_FILE` ve `DOMAIN` satırlarını aç, kendi alan adını yaz.
3. `docker compose up -d --build` çalıştır. Caddy sertifikayı kendisi alır ve yeniler.
4. Hemen `https://<alan-adın>` adresini açıp ilk hesabı oluştur; siteye ilk giren kişi yönetici olur.

Güncellemek için yeni kodu kopyalayıp 3. adımı tekrarla. Veriler `data` volume'unda kalır; `docker compose down -v` onları siler.

## Geliştirme

```sh
docker compose -f compose.dev.yaml up --build   # http://localhost:5173
```

Docker olmadan: `bun install && bun run dev`

Kodun yapısı ve tasarım kararları için [ARCHITECTURE.md](ARCHITECTURE.md) dosyasına bak.

## Listeyi içe aktarma

Google Sheets veya Excel'deki bir kitap listesini ekler. İlk satırda `Eser`, `Yazar`, `Yayınevi` ve `Tür` başlıkları olmalı; yalnızca `Eser` zorunludur. Listeyi virgülle ayrılmış CSV (UTF-8) olarak indir, sonra:

```sh
docker compose cp liste.csv app:/data/liste.csv
docker compose exec app bun run import /data/liste.csv             # önizleme, hiçbir şey yazmaz
docker compose exec app bun run backup
docker compose exec app bun run import /data/liste.csv --kaydet    # kitapları ekler
```

Eser, yazar ve yayınevi aynı olan kitaplar bir kez eklenir; komutu tekrar çalıştırmak kitapları çoğaltmaz. Hata olursa hiçbir kitap eklenmez.

## Yedekleme

```sh
docker compose exec app bun run backup          # /data/backup-<tarih>.sqlite
docker compose cp app:/data/<dosya> .
```

### Yedekten geri yükleme

Uygulamadaki mevcut verilerin yerine yedektekiler geçer. Mevcut veriler lazımsa önce onların da yedeğini al ve dışarı kopyala.

```sh
docker compose stop app
docker compose cp <dosya> app:/data/yedek.sqlite
docker compose run --rm app sh -c 'cd /data && cp yedek.sqlite books.sqlite && rm -f books.sqlite-wal books.sqlite-shm yedek.sqlite'
docker compose up -d
```

`-wal` ve `-shm` dosyaları eski veritabanına aittir; kalırlarsa geri yüklenen veriyi bozabilirler. Hesaplar ve parolalar da yedeğin alındığı ana döner.

Sıfırlanmış ya da yeni kurulmuş bir uygulamaya yüklerken önce `docker compose up -d` çalıştır; ilk hesabı oluşturmana gerek yoktur.

## Sıfırlama

Yalnızca kitapları silmek için her kitabın sayfasındaki "Sil" düğmesi yeterlidir; hesaplar kalır.

Her şeyi (kitaplar, hesaplar, puanlar, notlar, ödünç kayıtları) silip baştan başlamak için:

1. Yukarıdaki gibi yedek al ve dosyayı `docker compose cp` ile dışarı kopyala. Kopyanın oluştuğunu kontrol et; `/data` içindeki yedekler de silinecek.
2. Verileri sil ve uygulamayı yeniden başlat:

   ```sh
   docker compose down -v      # geri alınamaz
   docker compose up -d
   ```

3. Uygulamayı açıp ilk hesabı hemen oluştur; ilk giren kişi yönetici olur.

HTTPS kurulumunda `-v`, Caddy'nin sertifikasını da siler; Caddy açılışta yenisini alır.

`-v` olmadan `docker compose down` yalnızca uygulamayı durdurur, veriler kalır.
