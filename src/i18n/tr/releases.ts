import type { Messages } from '../en'

/** "Yenilikler" (DESIGN.md §14): ekrandaki sürümün ve her sürümün sözleri. Denetimler ekrandaki Türkçe adlarıyla anılır. */
export const releases: Messages['releases'] = {
  title: 'Yenilikler',
  lead: 'Casa Papel\'in her sürümünün ne eklediği; en yenisi en üstte.',
  open: (version) => `Sürüm ${version}: yenilikler`,
  updated: 'Son baktığından beri güncellendi',
  thisVersion: 'bu sürüm',
  notes: {
    '1.16.0': {
      title: 'Tek seferlik satırlar',
      items: [
        'Bir kez ödediğin bir şeyin satırı yalnızca kendi ayında durabilir: tutarını aç, "Yalnızca bu ay" seç ve "Bu satırı diğer aylarda da göster" kutusunun işaretini kaldır.',
        'Geri getirmek için kutuyu yeniden işaretle ya da Hane → "Arşivlenen satırlar" altında "Geri getir"e bas.',
        'Bilanço\'daki "Arşivle veya sil…" artık bugünün ayından değil, ekrandaki aydan başlar. Satır menüsündeki "Nereden çıkar…" da öyle.',
        'Arşivlenen bir satır, ilk tutarından önceki aylarda artık boş bir satır bırakmaz.',
      ],
    },
    '1.15.0': {
      title: 'Satırları sürükleyerek sırala',
      items: [
        'Satırlar, kategoriler, hesaplar ve sanal hesaplar sürüklenerek sıralanır. Satırın üzerine gel ve solundaki noktalardan tut; telefonda satıra kısa bir süre basılı tut, sonra sürükle.',
        'Başka bir kategoriye bırakılan satır artık her ayda o kategoridedir. "Geri al" eski yerine döndürür.',
        'Satırlar Tablo\'da da, kategoriler Hane → "Kategoriler" altında da sürüklenir.',
        'Harçlık "Geriye kalandan" içinde istediğin yerde durabilir; şimdiye kadar hep en üstteydi.',
        '"…" menülerindeki yukarı ve aşağı taşıma seçeneklerinin yerini bu aldı. Klavyede yukarı ve aşağı okları, noktaları seçili olan satırı taşır.',
      ],
    },
    '1.14.0': {
      title: 'Kim neyi öder',
      items: [
        '"Çıkan para" altındaki bir satır onu kimin ödediğini söyleyebilir: satır menüsü → "Ödeyen…" ya da satırın penceresinde "Ödeyen". Bir ayın tek bir tutarı başka birini gösterebilir.',
        'Bu bir işarettir: hiçbir rakam değişmez. Bir şey söylenmemişse ödeme yönteminin sahibi sayılır.',
        'Bilanço satırı o zaman "Sam öder" der ve "Kişi başına" bölümüne "Öder" ile "Ödedikten sonra kalan" eklenir.',
        'Takvim\'deki "Kişiye göre" toplamları da aynı cevabı izler.',
      ],
    },
    '1.13.0': {
      title: 'Taksitler',
      items: [
        'Taksitle ödenen bir şey tek adımda eklenir: Bilanço → "Borçlar ve net varlık" → "Taksit ekle".',
        'Taksit tutarı, taksit sayısı ve toplamdan herhangi ikisini ve ilk taksitin ayını yaz. Taksitler son taksite kadar her ay için doldurulur.',
        'Planlar "Borçlar" içinde "Taksitler" altında, her biri kalan taksit sayısıyla durur.',
        'Ödenip biten bir kredi ya da plan kendi satırında sorar: "Listeden çıkar" ya da "Kalsın".',
      ],
    },
    '1.12.0': {
      title: 'Gelirlerle birlikte Takvim',
      items: [
        'Ödemeler artık "Takvim": ayın gün gün tek listesi; çıkanların yanında gelenler de var.',
        'Bir gelir geldiği günü söyleyebilir: penceresinde "Geliş günü" ya da satır menüsünde "Olağan geliş…".',
        'Gelir listede artı işaretiyle ve kendi işaretiyle durur. Günü geçmiş ve işaretlenmemişse "Henüz gelmedi" altındadır.',
        'Ayın altındaki satır gelecek olanı da sayar. Seçeneğin adı artık "Güne ve yönteme göre planla".',
      ],
    },
    '1.11.0': {
      title: 'Başlamanın üç yolu',
      items: [
        'Karşılama ekranı üç yolu yan yana sunar; hiçbiri öne çıkmaz: "Biri beni davet etti", "Casa Papel\'i zaten kullanıyoruz" ve "Yalnızca bu cihazda".',
        'Ödemeler\'de gün önce sayıyla, sonra haftanın günüyle yazılır; böylece günler tek sütunda durur: "05 Cmt", "14 Pzt".',
      ],
    },
    '1.10.1': {
      title: 'Sürüm sağ üstte',
      items: [
        'Sürüm her ekranın sağ üst köşesinde durur; bilgisayarda da telefonda da.',
        'Artık kenar çubuğunun altında ya da Ayarlar sayfalarının altında değildir.',
      ],
    },
    '1.10.0': {
      title: 'Sürüm ve yenilikler',
      items: [
        'Uygulama hangi sürüm olduğunu söyler: bilgisayarda kenar çubuğunun altında, telefonda Ayarlar sayfalarının altında.',
        'Bu liste için sürüme bas: her sürümün ne eklediği, en yenisi en üstte.',
        'Sürümün yanındaki nokta, uygulamanın son baktığından beri kendini güncellediğini söyler.',
      ],
    },
    '1.9.0': {
      title: 'Tahmin demedikçe kesin',
      items: [
        'Her yeni satır kesindir. Yalnızca tahmin ettiklerini işaretle: "Ne kadar kesin" altında "Tahmin" ya da satır menüsünde "Yeni değerleri tahmin say".',
        'Tekrarlayan bir kalemde yeni bir "Ne kadar kesin" seçimi "Yalnızca bu ay" ya da "Bu ay ve sonrası" diye sorar ve sonraki aylar onu korur.',
        'İşaret, tutarın ne kadar kesin olduğunu hatırlar: kaldırınca tutar eskisi gibi olur.',
        'Yalnızca varsayılan öyle olduğu için tahmin sayılan satırlar, içinde bulunulan aydan itibaren kesin oldu.',
      ],
    },
    '1.8.1': {
      title: 'Ekranlar arasında tek ay',
      items: [
        'Bilanço ve Ödemeler arasında geçerken seçtiğin ay yerinde kalır.',
        'Tablo\'daki "Bilanço\'da aç" da o ayı belirler.',
      ],
    },
    '1.8.0': {
      title: 'Türkçe',
      items: [
        'Uygulamanın tamamı İngilizcenin yanında Türkçe de konuşur: her ekran, Kılavuz ve demo hane.',
        'Dil her cihaz için ayrı seçilir: karşılama ekranında ve Veriler altında.',
      ],
    },
    '1.7.0': {
      title: 'Kredi kartları birer borçtur',
      items: [
        'Kredi kartı, kredi gibi bir borçtur: ödemesi borcu azaltır.',
        'Kartla aldığın şey diğerleri gibi bir giderdir; kartla ödendiğini "Ödeme yöntemi" söyler.',
        'Ayda bir, ekstrenin borç dediğini yaz; o zamana kadar kart "ekstreyle karşılaştırılmadı" der.',
      ],
    },
    '1.6.0': {
      title: 'Ödemeler',
      items: [
        'Hane altında "Ödemeleri güne ve yönteme göre planla" ile açılan yeni bir sayfa: bir ayda çıkan her şey, gün gün.',
        'Ödeme yöntemleri, her tutarda "Ödeme günü" ve "Ödeme yöntemi"; bütün bir satır için "Olağan ödeme…".',
        'İçinde bulunulan ayda önce gecikenler, sonra bugün, sonra gelecek olanlar durur; oradaki işaret Bilanço\'nun işaretidir.',
        'Gün ve yöntem birer etikettir: hiçbir rakamı oynatmaz.',
      ],
    },
    '1.5.0': {
      title: 'Grafikler',
      items: [
        'Grafiklerden oluşan bir sayfa: aylar boyunca net varlık, gelir, giderler, hesaplar ve borçlar.',
        'Plan, olanın yanında noktalı çizgiyle durur; hedefler de grafiğin üstündedir.',
        'Grafikler planın 3, 5 ya da 10 yıl ötesine bakabilir.',
      ],
    },
    '1.4.0': {
      title: 'Tek ana hesap',
      items: [
        'Ayı tek bir ana hesap öder; diğer vadesiz hesapların kendi bakiyesi vardır.',
        'Geçmiş bir aya uzanan değişiklik önce sorar ve ayları adıyla söyler.',
        'Bir yatırımın büyümesi bir aydan itibaren değişebilir.',
      ],
    },
    '1.3.0': {
      title: 'Para birimleri',
      items: [
        'On beş para birimi; resmî kurlar güncel tutulur ve gelecek aylar için bir öngörü vardır.',
        'Kaydettiğin bir dönüşüm olduğu gibi saklanır: iki para birimindeki tutar ve kur.',
        'Bir sanal hesap, bağlı olduğu birikim hesabının para biriminde tutulur.',
      ],
    },
    '1.2.0': {
      title: 'Hiçbir ay kapatılmaz',
      items: [
        'Aylar artık kapatılmaz: geçmiş bir ay "geçmiş" der ve yine de değiştirilebilir.',
        '"Bakiyeler…" her hesabın gerçekte ne tuttuğunu sorar ve bütün ayı tamam sayabilir.',
        'Bilanço\'nun üstündeki ay şeridi, ayın değiştirildiği yerdir.',
        'Bir tutarın bir aydan itibaren geçerli olduğu her yerde "Bu ay ve sonrası"; sonraki ayların tuttuğunun yerini alır.',
      ],
    },
    '1.1.0': {
      title: 'Hesaplar düzenli',
      items: [
        'Varlıklar türlerine göre başlıklar altında durur; nakit de kendi başına bir varlıktır.',
        'Bir gider herhangi bir hesaptan çıkabilir: "Nereden çıkar".',
        'Tutar alanları toplam alır: "1200+150-30" yaz.',
        'Bir hesap için "Net varlığın dışında tut", harçlık için "Nereye yatar".',
      ],
    },
    '1.0.0': {
      title: 'Bilanço',
      items: [
        'Bilanço ilk ekrandır: bir ayda giren paranın yanında çıkan para, sahip olduklarının yanında borçların.',
        'Yeni bir hane sayfanın üstünde adım adım kurulur; olağan satırlar için öneriler vardır.',
        'Her satırın tek bir penceresi vardır: tutarı, ne kadar kesin olduğu ve nasıl tekrarladığı.',
      ],
    },
  },
}
