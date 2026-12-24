# Google tarafının kurulumu

Bu betik iki cihazın birbirini görmesini sağlar ve akşam 20.00'de hatırlatma maili atar. Sizin Google hesabınızda, yalnızca sizin için çalışır. Bir kez kurulur, yaklaşık on dakika sürer.

**Kişisel Google hesabınızı kullanın.** Okul hesabı "Herkes" seçeneğini kapatmış olabilir ve mezuniyetten sonra kapanabilir.

Kodu uygulama verir: bilgisayarda **Ayarlar > Eşitlemeyi kur > Kodu kopyala**. Uygulama, kodun içine yalnızca sizin bildiğiniz bir anahtar yerleştirir. Ekranınız İngilizceyse parantez içindeki adlara bakın.

## Kurulum

1. Bilgisayarda [script.google.com](https://script.google.com) adresini açın ve **Yeni proje**ye (New project) basın.
2. Açılan sayfadaki bütün kodu silin, uygulamadan kopyaladığınız kodu yapıştırın.
3. Kaydedin (disket simgesi ya da Ctrl+S).
4. Üstteki işlev listesinden **kur**u seçin ve **Çalıştır**a (Run) basın.
5. Google izin ister:
   - **İzinleri incele**ye (Review permissions) basın ve hesabınızı seçin.
   - "Google bu uygulamayı doğrulamadı" (Google hasn't verified this app) uyarısı çıkar. Betiği siz kurduğunuz için bu beklenen bir uyarıdır: **Gelişmiş > … projesine git** (Advanced > Go to …).
   - İzin kutuları çıkarsa hepsini işaretleyin ve onaylayın. Betik bu izinlerle Drive'ınıza "İngilizce uygulaması verisi" tablosunu açar, size mail atar ve her akşam çalışır.
6. Mail kutunuza **"İngilizce: kurulum tamam"** maili gelir. Birkaç dakikada gelmezse istenmeyen postaya bakın.
7. Betik sayfasında sağ üstte **Dağıt > Yeni dağıtım** (Deploy > New deployment). "Tür seçin" (Select type) yanındaki çarktan **Web uygulaması**nı (Web app) seçin.
8. **Yürüten** (Execute as): **Ben** (Me). **Erişimi olanlar** (Who has access): **Herkes** (Anyone). "Google hesabı olan herkes" değil.
9. **Dağıt**a (Deploy) basın ve `https://script.google.com/macros/s/…/exec` biçimindeki adresi kopyalayıp uygulamaya yapıştırın.

"Herkes" seçeneği verilerinizi açmaz: betik, içindeki anahtarı bilmeyen isteklere veri vermez. Yine de adresi ve anahtarı kimseyle paylaşmayın.

## Kod değişirse

Uygulama "Google tarafını yenileyin" derse:

1. Uygulamadan kodu yeniden kopyalayın (anahtar aynı kalır), betik sayfasındakinin yerine yapıştırıp kaydedin.
2. **Dağıt > Dağıtımları yönet** (Deploy > Manage deployments) sayfasında kalem simgesine basın.
3. **Sürüm** (Version) için **Yeni sürüm**ü (New version) seçin ve **Dağıt**a basın. Adres değişmez.

## Kaldırmak isterseniz

Betik projesini ve Drive'daki "İngilizce uygulaması verisi" tablosunu silin. Uygulama iki cihazda da kendi verisiyle çalışmaya devam eder.
