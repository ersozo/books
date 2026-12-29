# Mimari

Kitaplık, bir hanenin ortak kitap koleksiyonunu tutan web uygulamasıdır. Kitaplar, raf bilgisi ve ödünç kayıtları herkes için ortaktır; okuma durumu, puan ve notlar kişiye özeldir.

Kurulum ve kullanım için [README.md](README.md) dosyasına bak.

## Genel bakış

```text
┌──────────────────────────────┐
│           Tarayıcı           │
│    React uygulaması (PWA)    │
└───────┬───────────────┬──────┘
        │ HTTPS         │ HTTP (yerel ağ)
        ▼               │
┌────────────────┐      │
│     Caddy      │      │
│ (isteğe bağlı) │      │
└───────┬────────┘      │
        │               │
        ▼               ▼
┌──────────────────────────────┐       ┌─────────────────────────┐
│          Bun + Hono          │       │  Dış kitap kaynakları   │
│    API ve statik dosyalar    ├──────►│  Open Library           │
│                              │       │  Google Books (anahtar  │
│                              │       │  tanımlıysa)            │
└───────────────┬──────────────┘       └─────────────────────────┘
                │
                ▼
┌──────────────────────────────┐
│            SQLite            │
│      /data/books.sqlite      │
└──────────────────────────────┘
```

Üretimde tek bir uygulama konteyneri vardır: API'yi çalıştıran süreç, derlenmiş web uygulamasını da sunar. Veritabanı aynı süreç içinde açılan bir SQLite dosyasıdır; ayrı bir veritabanı sunucusu yoktur.

## Depo yapısı

Proje bir Bun workspace'idir. Bun hem çalışma ortamı hem paket yöneticisi hem de test aracıdır.

| Yol | İçerik | Başlıca araçlar |
| --- | --- | --- |
| `apps/api` | HTTP API, veritabanı, ISBN sorgulama, yedekleme | Hono, Drizzle, `bun:sqlite` |
| `apps/web` | Kullanıcı arayüzü | React, Vite, TanStack Query, React Router, zxing-wasm |
| `packages/shared` | Zod şemaları, yanıt tipleri, ISBN ve metin yardımcıları | Zod |

`packages/shared` derlenmez; iki uygulama da onu TypeScript kaynağı olarak kullanır. `schemas.ts`, API ile web arasındaki sözleşmedir: API gelen veriyi bu şemalarla doğrular, web aynı şemalardan türeyen tipleri kullanır.

## API

`src/index.ts` veritabanını açar ve sunucuyu başlatır. Uygulamanın kendisi `src/app.ts` içindeki `createApp(db, options)` ile kurulur. Bağımlılıklar dışarıdan verildiği için testler bellek içi veritabanı ve sahte ISBN sorgusu kullanabilir.

Bir istek sırasıyla şuralardan geçer:

1. Güvenlik başlıkları eklenir.
2. `/api/health` ve `/api/auth/*` dışındaki `/api/*` isteklerinde oturum aranır (`requireUser`).
3. Gövde veya sorgu parametreleri ortak Zod şemasıyla doğrulanır (`validate.ts`).
4. Rota, Drizzle ile veritabanına erişir ve JSON döner.
5. Hatalar tek yerde `{ "error": "<Türkçe mesaj>" }` biçimine çevrilir.

`/api` dışındaki yollarda `WEB_DIR` altındaki dosyalar sunulur. Dosya yoksa `index.html` döner; böylece istemci tarafındaki rotalar doğrudan açılabilir. Adında içerik özeti bulunan `/assets/` dosyaları kalıcı olarak önbelleğe alınır, diğerleri her seferinde doğrulanır.

### Uç noktalar

| Yöntem ve yol | İş | Erişim |
| --- | --- | --- |
| `GET /api/health` | Sağlık kontrolü | Herkes |
| `GET /api/auth/status` | Kurulum gerekli mi, oturumdaki kullanıcı kim | Herkes |
| `POST /api/auth/setup` | İlk yöneticiyi oluşturur, bir kez çalışır | Herkes |
| `POST /api/auth/login`, `/logout` | Oturum açar, kapatır | Herkes |
| `PUT /api/users/me/password` | Kendi parolasını değiştirir | Üye |
| `GET`, `POST /api/users`, `DELETE /api/users/:id` | Üyeleri yönetir | Yönetici |
| `GET /api/books` | Arama, filtre, sıralama, sayfalama | Üye |
| `GET /api/books/facets` | Kullanımdaki değerler (öneri ve filtreler için) | Üye |
| `POST /api/books`, `GET`, `PUT`, `DELETE /api/books/:id` | Kitap işlemleri; `PUT` kitabın tamamını değiştirir | Üye |
| `POST /api/books/bulk` | Seçilen kitaplara tür ekler, oda, dolap veya raf yazar | Üye |
| `PUT /api/books/:id/reading` | Kendi okuma durumunu yazar | Üye |
| `POST /api/books/:id/loans`, `/return` | Ödünç verir, iade alır | Üye |
| `GET /api/lookup/:isbn` | Kitap bilgisini dış kaynaklardan getirir | Üye |

## Veri modeli

```text
┌──────────┐     ┌──────────┐     ┌─────────────────────────────┐     ┌───────┐
│  users   │1───N│ readings │N───1│            books            │1───N│ loans │
└────┬─────┘     └──────────┘     └──────┬───────────────┬──────┘     └───────┘
     │1                                  │1              │1
     │N                                  │N              │N
┌────┴─────┐                      ┌──────┴─────┐  ┌──────┴─────┐
│ sessions │                      │book_authors│  │book_genres │
└──────────┘                      └──────┬─────┘  └──────┬─────┘
                                         │N              │N
                                         │1              │1
                                  ┌──────┴─────┐  ┌──────┴─────┐
                                  │  authors   │  │   genres   │
                                  └────────────┘  └────────────┘
```

`1` ve `N` bire çok ilişkinin uçlarını gösterir: örneğin bir kitabın birden çok ödünç kaydı olabilir.

Şema `apps/api/src/db/schema.ts` dosyasındadır. Tablolardan anlaşılmayan kurallar:

- **Okuma durumu** kullanıcı ve kitap çiftine bağlıdır. Satır yoksa kitap okunmamış sayılır. API yalnızca istek sahibinin satırını döner.
- **Ödünç:** Kısmi benzersiz indeks, bir kitabın aynı anda en fazla bir açık ödünç kaydı olmasını sağlar. İade edilenler geçmiş olarak kalır.
- **ISBN**, ISBN-13 rakamları olarak saklanır. Zorunlu veya benzersiz değildir, çünkü evde aynı kitaptan birkaç tane olabilir.
- **Yazar ve türler** ayrı tablolardadır; yazar sırası korunur. Hiçbir kitabın kullanmadığı adlar, kitap yazma ve silme işlemlerinde temizlenir.
- **Silme:** Kitap silinince okuma ve ödünç kayıtları, kullanıcı silinince oturumları ve okuma kayıtları da silinir.

### Türkçe arama ve sıralama

SQLite büyük-küçük harf eşlemesini yalnızca ASCII için yapar. Bu yüzden `books` tablosu üç türetilmiş sütun taşır: `searchText`, `sortTitle` ve `sortAuthor`. Değerleri `fold()` üretir; "IŞIK", "ışık" ve "isik" aynı metne dönüşür. Arama metni de aynı fonksiyondan geçer ve her kelime ayrı ayrı aranır.

Kitap yazan her kod bu sütunları doldurmalıdır (`derivedColumns()`). `fold()` veya aranan alanlar değişirse mevcut satırlar yeniden hesaplanmalıdır.

### Migration'lar

Migration dosyaları `apps/api/drizzle` altındadır ve uygulama açılırken otomatik çalışır. Bu sırada yabancı anahtarlar kapalıdır; açık olsalardı SQLite'ın tabloyu yeniden oluşturması bağlı satırları silerdi.

## Kimlik doğrulama

- İlk oluşturulan hesap yönetici olur, sonraki üyeleri yönetici ekler.
- Oturum, 90 gün geçerli rastgele bir anahtardır. Tarayıcıda `HttpOnly` ve `SameSite=Lax` çerezde durur; veritabanında yalnızca SHA-256 özeti saklanır.
- Çerez yalnızca bağlantı HTTPS ise `Secure` işaretlenir. Böylece yerel ağda düz HTTP ile de giriş yapılabilir.
- Aynı kullanıcı adıyla 15 dakika içinde 10 hatalı deneme girişi engeller. Sayaç bellekte tutulur, yeniden başlatınca sıfırlanır.
- Parola değişince kullanıcının diğer oturumları kapanır.

## Web uygulaması

`App.tsx` önce oturum durumunu sorar; kurulum veya giriş ekranını ya da asıl sayfaları gösterir. Sayfalar `src/pages`, ortak bileşenler `src/components` altındadır.

- **Sunucu verisi** TanStack Query ile yönetilir. Kitaplıkla ilgili bütün sorgular `"books"` anahtarı altındadır; değişiklikten sonra `refreshBooks()` hepsini yeniler.
- **Arama ve filtreler** URL'de durur; geri tuşu aynı listeye döner.
- **Süresi dolan oturum:** Bir sorgu 401 alırsa oturum durumu yeniden sorulur ve giriş ekranı açılır.
- **PWA** yalnızca uygulama kabuğunu önbelleğe alır. Kitap verisi her zaman API'den gelir, yani çevrimdışı kullanılamaz.

### Barkodla kitap ekleme

```text
┌───────────┐             ┌─────┐                    ┌─────┐          ┌───────────────┐
│ Kullanıcı │             │ Web │                    │ API │          │ Dış kaynaklar │
└─────┬─────┘             └──┬──┘                    └──┬──┘          └───────┬───────┘
      │                      │                          │                     │
      │ Barkodu okutur       │                          │                     │
      │─────────────────────►│                          │                     │
      │                      │                          │                     │
      │                      │ • Barkodu çözer,         │                     │
      │                      │   ISBN'i doğrular        │                     │
      │                      │                          │                     │
      │                      │ GET /api/lookup/:isbn    │                     │
      │                      │─────────────────────────►│                     │
      │                      │                          │                     │
      │                      │                          │ • Evdeki            │
      │                      │                          │   kopyaları bulur   │
      │                      │                          │                     │
      │                      │                          │ Paralel sorgular    │
      │                      │                          │────────────────────►│
      │                      │                          │                     │
      │                      │                          │ Kitap bilgileri     │
      │                      │                          │◄────────────────────│
      │                      │                          │                     │
      │                      │ Bilgiler ve kopyalar     │                     │
      │                      │◄─────────────────────────│                     │
      │                      │                          │                     │
      │                      │ • Yalnızca boş           │                     │
      │                      │   alanları doldurur      │                     │
      │                      │                          │                     │
      │ Onaylayıp kaydeder   │                          │                     │
      │─────────────────────►│                          │                     │
      │                      │                          │                     │
      │                      │ POST /api/books          │                     │
      │                      │─────────────────────────►│                     │
      │                      │                          │                     │
┌─────┴─────┐             ┌──┴──┐                    ┌──┴──┐          ┌───────┴───────┐
│ Kullanıcı │             │ Web │                    │ API │          │ Dış kaynaklar │
└───────────┘             └─────┘                    └─────┘          └───────────────┘
```

Google Books yalnızca `GOOGLE_BOOKS_API_KEY` tanımlıysa kullanılır. İki kaynak da sonuç verirse Open Library'nin değerleri önceliklidir, Google Books eksikleri tamamlar. Kamera HTTPS veya localhost ister; kullanılamadığında ISBN elle yazılabilir.

### Mağaza sayfasından kitap ekleme

Kitap ekle sayfasındaki yer imi (`apps/web/src/bookmarklet.ts`), kullanıcının açtığı Amazon, Kitapyurdu veya idefix sayfasından ham metni toplar ve `/books/new#book=…` adresini açar. `parseStorePage()` (`packages/shared/src/bookstore.ts`) bu metni form değerlerine çevirir. Sunucu bu sitelere istek göndermez; `#` sonrasındaki veri de sunucuya gitmez. Bir site sayfa yapısını değiştirirse bu iki dosya güncellenir; toplama kodu değiştiyse yer imi yeniden eklenmelidir.

## Dağıtım

| Dosya | Amaç |
| --- | --- |
| `Dockerfile` | Web uygulamasını derler; üretim imajına yalnızca API bağımlılıklarını ve derlenmiş dosyaları koyar |
| `compose.yaml` | Tek konteyner, port 3000, veriler `data` volume'unda |
| `compose.https.yaml` | Öne Caddy koyar, uygulamanın kendi portunu dışarıya kapatır |
| `compose.dev.yaml` | API ve Vite ayrı konteynerlerde, canlı yenilemeli; adres `:5173` |

Çalışma ayarları:

| Değişken | Anlamı |
| --- | --- |
| `PORT` | Compose'da sunucudaki port; Docker'sız çalışmada API portu (varsayılan 3000) |
| `DATABASE_PATH` | SQLite dosyasının yolu |
| `WEB_DIR` | Derlenmiş web uygulaması; tanımsızsa yalnızca API çalışır |
| `GOOGLE_BOOKS_API_KEY` | İsteğe bağlı ikinci ISBN kaynağı |
| `COMPOSE_FILE`, `DOMAIN` | HTTPS kurulumu |

Yedekleme `VACUUM INTO` ile yapılır ve uygulama çalışırken tutarlı bir kopya üretir. Kopya varsayılan olarak aynı volume'a yazılır; ayrıca dışarı alınmalıdır.

## Testler

`bun test` bütün testleri çalıştırır. API testleri (`apps/api/src/app.test.ts`) ağ portu açmadan, `app.request()` ile gerçek rotaları ve bellek içi SQLite'ı kullanır. Ortak yardımcıların testleri `packages/shared/src/shared.test.ts` dosyasındadır. Web arayüzü için otomatik test yoktur.

## Tasarımın sınırları

- SQLite dosyası ve bellekteki giriş sayacı nedeniyle uygulama tek kopya çalışacak şekilde tasarlanmıştır; yatay ölçekleme hedeflenmez.
- Bir kurulum tek bir haneye aittir. Bütün üyeler kitapları ekleyebilir, düzenleyebilir ve silebilir; yönetici rolü yalnızca üye yönetimini kapsar.
