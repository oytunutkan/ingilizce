# Google tarafı

[Code.gs](Code.gs) iki cihazın birbirini görmesini sağlar ve akşam 20.00'de hatırlatma maili atar. Kullanıcının kendi Google hesabında, yalnızca onun için çalışır.

**Kurulum adımları uygulamanın içindedir:** bilgisayarda Ayarlar > Eşitlemeyi kur. Uygulama kodu, içine yeni üretilmiş bir anahtar yerleştirerek kopyalar; bu dosyadaki hâli anahtarsızdır ve çalışmaz.

## Ne saklar, kim görür?

- Cevaplar ve biten görevler, hesabın Drive'ındaki "İngilizce uygulaması verisi" tablosunda durur.
- Betik "Herkes" erişimiyle dağıtılır, çünkü uygulama ona Google oturumu olmadan istek gönderir. Anahtarı bilmeyen isteğe veri vermez. Adres ve anahtar kimseyle paylaşılmamalıdır.
- Mailler yalnızca hesabın kendi adresine gider.
- Gemini anahtarı verirseniz betiğin özelliklerinde (Script properties) durur, cihazlara gönderilmez. Betik, uygulamadan gelen istemi yalnızca Google'ın Gemini adresine iletir. Ücretsiz katmanda Google bu metinleri ürünlerini geliştirmek için kullanabilir.
- Tabloyu elle değiştirmeyin. Boşaltılan ya da silinen satırdaki cevap, onu henüz almamış cihaza ulaşmaz.

## Yeni sürüme geçmek

Betik kendiliğinden yenilenmez. Uygulama yeni bir özellik için gerekirse söyler; adımlar Ayarlar > Kurulum adımları içindeki "Kod değiştiyse" bölümündedir. Yeni kod Google'dan yeni bir izin isteyebilir, bu yüzden `kur` işlevi bir kez daha çalıştırılır.

## Kaldırmak

Betik projesini ve "İngilizce uygulaması verisi" tablosunu silin. Uygulama iki cihazda da kendi verisiyle çalışmaya devam eder.
