# Kaynaklar ve lisanslar

## Kelime listeleri

Kelimelerin seçimi ve sırası şu iki listeden gelir:

- Browne, C., Culligan, B. ve Phillips, J. *New General Service List* 1.2 (NGSL)
- Browne, C., Culligan, B. ve Phillips, J. *New Academic Word List* 1.2 (NAWL)

Kaynak: <https://www.newgeneralservicelist.com>
Lisans: [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.tr) (CC BY-SA 4.0)

Listelerin değiştirilmemiş hâli `tools/lists/` klasöründedir.

Yapılan değişiklikler: kelimeler dört gruba bölündü (NGSL'nin ilk bini, ikinci bini, kalanı ve NAWL) ve her
kelimeye Türkçe karşılık, örnek cümle ve sık eş eklendi. Karşılıklar, örnekler ve sık eşler bu uygulama için
yapay zekâyla (Claude) yazıldı ve ikinci bir geçişte denetlendi. Listelerin yazarları bu çalışmayı incelemedi
ya da onaylamadı.

**`content/words/` klasörü aynı lisansla (CC BY-SA 4.0) paylaşılır.**

## Yazı tipi

Familjen Grotesk, © 2021 The Familjen Grotesk Project Authors. Lisans: SIL Open Font License 1.1
(`fonts/OFL.txt`). Dosyalar Google Fonts'un değiştirilmemiş woff2 dosyalarıdır.

## Dinleme kayıtları

`content/audio/` klasöründeki kayıtları yapay bir ses okur. Metinler bu uygulama için yazıldı; sesler
`tools/make-audio.mjs` ile şu modelden üretildi:

Kokoro-82M (hexgrad), ONNX biçimi: <https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX>
Lisans: Apache License 2.0

## Öbür içerik

Çeviri cümleleri (`content/say.json`), dinleme parçaları (`content/listen/`), konuşma ve yazma konuları
(`content/topics.json`, `content/write.json`, `content/practice/oral.json`), seviye sınavı (`content/level/`) ve
YÖKDİL biçimindeki sorular (`content/practice/yokdil-*.json`) bu uygulama için yapay zekâyla (Claude) yazıldı.
İçlerinde başka bir sınavdan, kitaptan ya da programdan alınmış metin veya soru yoktur. Parçalardaki kişiler,
yerler, kurumlar ve deney sonuçları uydurmadır: dil örneğidirler, bilgi kaynağı değil. Kelime sınavındaki kelimeler
yukarıdaki listelerden seçildi.

ODTÜ oturumları (`content/practice/iys.json`) yalnızca ne yapılacağını anlatır ve ODTÜ'nün kendi sayfalarındaki
resmî örneklere bağlantı verir; o örneklerin soruları burada yoktur.
