/* EgeDersbank üye sitesi. Kurallar sunucudadır: burada gizlenen bir düğme koruma sayılmaz.
   Sunucudan gelen her değer yalnız metin olarak yazılır; HTML dizesi hiçbir yerde kurulmaz. */
"use strict";
{
  const SERVIS = document.querySelector('meta[name="servis"]').content.replace(/\/$/, "");
  const icerik = document.getElementById("icerik");
  const YUKLEME_EN_COK = 20 * 1024 * 1024;
  let ben = null;
  let benZamani = Date.now();
  let sira = 0;
  let sonDers = null;

  // --- belirteç: yalnız bu sekmede durur
  let bellekte = null;
  let dersBellegi = null;
  const belirtec = {
    al() { try { return sessionStorage.getItem("ege-uye") || bellekte; } catch { return bellekte; } },
    yaz(d) { bellekte = d; dersBellegi = null; try { d ? sessionStorage.setItem("ege-uye", d) : sessionStorage.removeItem("ege-uye"); } catch { /* bellekte kalır */ } },
  };

  // Girilen tarayıcının anahtarı: oturum açmaz, yalnız başkasının yanlış denemeleri bu tarayıcıyı kilitlemesin diye durur.
  const cihaz = {
    al() { try { return localStorage.getItem("ege-cihaz") || undefined; } catch { return undefined; } },
    yaz(d) { try { if (d) localStorage.setItem("ege-cihaz", d); } catch { /* saklanamazsa giriş yine çalışır */ } },
  };

  // --- yardımcılar
  function el(ad, ozellik, ...cocuk) {
    const [etiket, ...sinif] = ad.split(".");
    const d = document.createElement(etiket || "div");
    if (sinif.length) d.className = sinif.join(" ");
    for (const [k, v] of Object.entries(ozellik || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k.startsWith("on")) d.addEventListener(k.slice(2), v);
      else d.setAttribute(k, v === true ? "" : String(v));
    }
    d.append(...cocuk.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
    return d;
  }
  function cizim(ad, sinif) {
    const kaynak = [...document.getElementById("cizimler").content.querySelectorAll("svg")].find((s) => s.dataset.ad === ad);
    if (!kaynak) return null;
    const kopya = kaynak.cloneNode(true);
    if (sinif) kopya.setAttribute("class", sinif);
    return kopya;
  }
  const baslik = (metin) => el("h1", { tabindex: "-1" }, metin);
  const git = (yer) => { if (location.hash === `#${yer}`) goster(); else location.hash = yer; };

  let duyuruSayaci;
  function duyur(metin) {
    const d = document.getElementById("duyuru");
    d.textContent = metin;
    d.hidden = false;
    clearTimeout(duyuruSayaci);
    duyuruSayaci = setTimeout(() => { d.hidden = true; }, 6000);
  }

  async function istek(yontem, yol, veri, ham) {
    const basliklar = {};
    const b = belirtec.al();
    if (b) basliklar.Authorization = `Bearer ${b}`;
    if (veri !== undefined) basliklar["Content-Type"] = "application/json";
    let yanit;
    try {
      yanit = await fetch(SERVIS + yol, {
        method: yontem, headers: basliklar, body: ham || (veri !== undefined ? JSON.stringify(veri) : undefined),
        credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      });
    } catch {
      throw new Error("Sunucuya ulaşılamadı. Bağlantını denetle, biraz sonra yeniden dene.");
    }
    if ((yanit.headers.get("Content-Type") || "").startsWith("application/pdf")) return yanit;
    const govde = await yanit.json().catch(() => ({}));
    if (yanit.ok) return govde;
    if (yanit.status === 401 && b) { belirtec.yaz(null); ben = null; menuCiz(); }
    const hata = new Error(typeof govde.hata === "string" ? govde.hata : "İşlem yapılamadı.");
    hata.durum = yanit.status;
    throw hata;
  }

  /** Gönderirken düğmeyi kilitler, hatayı formun içinde söyler. */
  function form(alanlar, dugme, gonder, renk = "") {
    const hata = el("p.hata", { role: "alert", hidden: true });
    const d = el(`button.dugme${renk}`, { type: "submit" }, dugme);
    return el("form", {
      novalidate: true,
      onsubmit: async (o) => {
        o.preventDefault();
        hata.hidden = true;
        d.disabled = true;
        try { await gonder(o.target.elements, o.target); } catch (h) { hata.textContent = h.message; hata.hidden = false; }
        d.disabled = false;
      },
    }, alanlar, hata, el("div", null, d));
  }
  function alan(ad, etiket, ozellik = {}, ipucu, tur = "input", ...cocuk) {
    return el("div.alan", null, el("label", { for: `a-${ad}` }, etiket),
      el(tur, { id: `a-${ad}`, name: ad, "aria-describedby": ipucu ? `i-${ad}` : null, ...ozellik }, ...cocuk),
      ipucu && el("small", { id: `i-${ad}` }, ipucu));
  }
  const secenek = (deger, metin, secili) => el("option", { value: deger, selected: secili }, metin);
  const yalin = (m) => m.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const sayi = (n) => Number(n).toLocaleString("tr-TR", { maximumFractionDigits: 1 });

  // --- üst menü (telefonda altta)
  function menuCiz() {
    const yer = location.hash.slice(1) || "ana";
    const ekipten = ben && typeof ben.ekip === "number"; // moderatörün menüsü gelen kutusuna gider
    const bag = (h, ad, simge, sayi_ = 0) => el("a", { href: `#${h}`, "aria-current": yer === h ? "page" : null }, cizim(`i-${simge}`), ad, sayi_ > 0 && el("b.yeni", null, String(sayi_), el("span.gizli", null, " yeni mesaj")));
    document.getElementById("menu").replaceChildren(
      bag("ana", "Dersler", "ana"), bag("yukle", "Yükle", "yukle"), bag("kesfet", "Keşfet", "kesfet"),
      ...(ben ? [bag(ekipten ? "kutu" : "moderasyon", "Moderasyon", "sohbet", (ben.yeni_yanit || 0) + (ben.ekip || 0)), bag("hesap", "Hesabım", "hesap", ben.sah || 0)] : [bag("giris", "Giriş yap", "giris"), bag("kayit", "Hesap iste", "hesap")]));
  }

  async function dersleriAl() {
    if (dersBellegi && Date.now() - dersBellegi.zaman < 60000) return dersBellegi.dersler;
    const { dersler } = await istek("GET", "/dersler");
    dersBellegi = { zaman: Date.now(), dersler };
    return dersler;
  }

  // --- ders konusu: adındaki ilk eşleşen söz çizimi ve rengi seçer
  const KONULAR = [
    [/physic|fizik/, "fizik", "turuncu"], [/circuit anal|devre/, "devre", "mavi"], [/logic|digital|microproc/, "sayisal", "sari"],
    [/program|object|computer|network/, "kod", "pembe"], [/calculus|differential/, "analiz", "yesil"], [/algebra/, "cebir", "cimen"],
    [/probab/, "olasilik", "cimen"], [/control|automation/, "kontrol", "gri"], [/electromagnetic|field/, "alan", "turkuaz"],
    [/power|electromech|motor|voltage|facilit/, "enerji", "turuncu"], [/signal|commun|wireless|antenna|rf |microwave/, "sinyal", "turkuaz"],
    [/introduction to e|giris/, "giris", "acik"], [/electronic|vlsi|photonic|laser|device/, "elektronik", "cimen"], [/./, "kagit", "gri"],
  ];
  const konu = (ad) => { const k = KONULAR.find(([d]) => d.test(yalin(ad))) || KONULAR.at(-1); return { cizim: k[1], renk: k[2] }; };
  const resim = (ad) => el("div.resim", { "aria-hidden": "true" }, cizim(ad));
  const bant = (...cocuk) => el("section.bant", null, el("div.ic", null, ...cocuk));

  // --- ana sayfa
  const RUTBELER = [
    ["Herkese açık", "acik", "Temel dosyalar. Hesap gerekmez."],
    ["Piyon", "cimen", "Daha önemli benzer sınavlar."],
    ["Kale", "turuncu", "Benzer sınavların çoğu."],
    ["Vezir", "pembe", "Her şey."],
  ];
  const RUTBE_RENGI = { ...Object.fromEntries(RUTBELER.map(([ad, renk]) => [ad, renk])), "Şah": "sari" };
  let bilgiler = null;
  const bilgiAl = async () => { try { bilgiler ||= await istek("GET", "/bilgi"); } catch { /* süreler olmadan da anlaşılır */ } return bilgiler || { rutbeler: [] }; };
  async function rutbeBandi() {
    const { rutbeler } = await bilgiAl();
    const kosul = (ad) => { const r = rutbeler.find((x) => x.ad === ad); return (r && r.satirlar) || []; }; // panelin Rütbeler ayarı
    return bant(el("h2", null, "Katkın arttıkça daha çok dosya açılır"),
      el("p.alt", null, "Yüklediğin dosya onaylanınca puan kazanırsın, puanın rütbeni yükseltir."),
      el("ul.rutbeler", null, RUTBELER.map(([ad, renk, m]) => el(`li.${renk}`, null, resim(ad), el("h3", null, ad), el("p", null, m), kosul(ad).map((s) => el("p.kosul", null, s))))));
  }
  const blok = (renk, ad, b, m, ...dugmeler) => el(`div.blok.${renk}`, null, el("div", null, el("h2", null, b), el("p", null, m), el("div.sira", null, ...dugmeler)), resim(ad));
  function dersKarti(d) {
    const k = konu(d.ad);
    const alt = d.acik ? [el("b", null, String(d.acik)), ben && d.kilitli ? `açık, ${d.kilitli} kilitli` : "dosya"]
      : [d.ust || d.kilitli ? "Üst rütbelerde var" : "Henüz dosya yok"];
    return el("li", null, el(`a.kart.${k.renk}`, { href: `#ders-${d.kod}` }, resim(k.cizim),
      el("div.bilgi", null, el("span.kisa", null, d.kisa || d.kod), el("h3", null, d.ad), el("p.sayi", null, ...alt))));
  }
  // Aramada geçen sınav türü: ders açılınca o bölüm seçili gelir.
  const ARANAN = { "Vize": /\b(vize|midterm|ara ?sinav)\w*/, "Final": /\bfinal\w*/, "Bütünleme": /\b(but|butunleme|makeup)\b/, "Kısa sınav": /\b(quiz|kisa ?sinav)\w*/, "Çözümlü": /\b(cozum|cevap)\w*/ };
  let aranan = "";
  async function ana() {
    aranan = "";
    const dersler = await dersleriAl();
    const dolu = dersler.filter((d) => d.acik || d.ust || d.kilitli).sort((a, b) => (b.takipte || 0) - (a.takipte || 0) || b.acik - a.acik || b.kilitli - a.kilitli);
    const takip = dersler.filter((d) => d.takipte);
    const donemler = [...new Set(dersler.map((d) => d.yariyil).filter(Boolean))].sort((a, b) => a - b);
    const mozaik = el("ul.mozaik", { "aria-label": "Dersler" });
    const bos = el("div.bos", { hidden: true, role: "status" });
    const dugmeler = el("div.donemler", { role: "group", "aria-label": "Dönem" });
    let secili = dolu.length ? "dolu" : donemler[0];
    let bekle, no = 0;
    const goruntule = (l) => { mozaik.replaceChildren(...l.map(dersKarti)); bos.hidden = l.length > 0; };
    const sec = (n) => {
      secili = n;
      ara.value = "";
      oneri.hidden = true;
      for (const b of dugmeler.children) b.setAttribute("aria-pressed", String(b.dataset.n === String(n)));
      goruntule(n === "dolu" ? dolu : n === "takip" ? takip : dersler.filter((d) => d.yariyil === n));
    };
    const oneri = el("p.oneri", { hidden: true, role: "status" });
    // Eski sözle arayan doğru ada yönlendirilir; ders adı da yazdıysa korunur. Genel sözler ders aramasını bozmaz.
    const ESKI_SOZ = /(?<!\p{L})[cç][iı]km[iı][sş]\S*(\s+(s[iı]nav|soru)\S*)?/giu, GENEL_SOZ = /\b(benzer|sinav|soru|ders|not)(lar|ler|lari|leri|i|u)?\b/g;
    const toplu = (m) => yalin(m).replace(/\biii\b/g, "3").replace(/\bii\b/g, "2").replace(/\bi\b/g, "1").replace(/[^a-z0-9]/g, "");
    const oner = () => {
      const ham = ara.value.normalize("NFC");
      const dogru = ham.replace(ESKI_SOZ, "benzer sınavlar").replace(/\s+/g, " ").trim();
      oneri.hidden = dogru === ham.replace(/\s+/g, " ").trim();
      if (!oneri.hidden) oneri.replaceChildren("Şunu mu demek istedin: ", el("button", { type: "button", onclick: () => { ara.value = dogru; suz(); ara.focus(); } }, dogru));
    };
    // Yazdıkça mozaik süzülür; burada bulunmayan takma adı sunucu tanır (/ara).
    const suz = () => {
      clearTimeout(bekle);
      oner();
      const sozcuk = yalin(ara.value.normalize("NFC").replace(ESKI_SOZ, "benzer sınavlar"));
      const benim = ++no;
      aranan = Object.keys(ARANAN).find((t) => ARANAN[t].test(sozcuk)) || "";
      const s = Object.values(ARANAN).reduce((m, r) => m.replace(new RegExp(r, "g"), " "), sozcuk).replace(GENEL_SOZ, " ").replace(/\s+/g, " ").trim();
      if (!sozcuk) return sec(secili);
      if (!s) return goruntule(dolu.length ? dolu : dersler); // yalnız "benzer sınavlar" yazan bütün dersleri görür
      for (const b of dugmeler.children) b.setAttribute("aria-pressed", "false");
      const uyan = dersler.filter((d) => [d.kisa, d.kod, d.ad].some((a) => a && (yalin(a).includes(s) || toplu(s) && toplu(a).includes(toplu(s))))).sort((a, b) => b.acik - a.acik);
      bos.replaceChildren(el("h3", null, "Bu adla ders bulamadık."), el("p", null, "Kısa adını (fizik1, devre1) ya da ders kodunu dene."));
      goruntule(uyan);
      if (!uyan.length) bekle = setTimeout(async () => {
        try {
          const bulunan = new Set((await istek("GET", `/ara?q=${encodeURIComponent(s)}`)).dersler.map((d) => d.kod));
          if (benim === no) goruntule(dersler.filter((d) => bulunan.has(d.kod)));
        } catch { /* yerel sonuç kalır */ }
      }, 200);
    };
    const ara = el("input", {
      id: "ara", type: "search", autocomplete: "off", autocapitalize: "none", spellcheck: "false", maxlength: "60", enterkeyhint: "search",
      placeholder: "fizik1, devre1, oop", oninput: suz,
      onkeydown: (o) => {
        const ilk = mozaik.querySelector("a");
        if (o.key === "Enter" && ara.value.trim() && ilk) { o.preventDefault(); location.hash = ilk.getAttribute("href"); }
      },
    });
    dugmeler.append(...[...(dolu.length ? ["dolu"] : []), ...(takip.length ? ["takip"] : []), ...donemler].map((n) => el("button", { type: "button", "data-n": n, onclick: () => sec(n) }, n === "dolu" ? "Dosyası olanlar" : n === "takip" ? "Takip ettiklerim" : `${n}. dönem`)));
    sec(secili);
    const s = ben && ben.siradaki;
    return [
      bant(
        ben && el(`div.durum.${RUTBE_RENGI[ben.rutbe] || "acik"}`, null, resim(RUTBE_RENGI[ben.rutbe] ? ben.rutbe : "Herkese açık"), el("strong", null, ben.rutbe),
          el("span.sirada", null, s && `Sırada ${s.rutbe} var`), el("span", null, `${sayi(ben.puan)} puan`)),
        el("div.soru", null, baslik("Hangi ders?"), el("div.ara", null, el("label", { for: "ara" }, "Benzer sınavlar ve notlar. Dersi yaz ya da seç."), ara, oneri)),
        dugmeler, mozaik, bos),
      bant(el("div.bloklar", null,
        blok("turkuaz", "yukle", "Elindeki notu yükle", "Fotoğrafı ya da PDF'i seç. Dersi ve yılı biz buluruz.", el("a.dugme", { href: "#yukle" }, "Yükle")),
        blok("sari", "kesfet", "Dosyadan fazlası var", "Projeler, istekler, ek kaynaklar ve sırada bekleyen fikirler.", el("a.dugme", { href: "#kesfet" }, "Keşfet")))),
      await rutbeBandi(),
    ];
  }

  // --- önizleme: sayfalar görüntü olarak gelir, telefonda da eklentisiz açılır
  async function onizle(d, indir, yol = `/dosya/${d.id}/onizle`) {
    const { toplam, sayfalar } = await istek("GET", yol);
    const ad = [d.ders, d.sinav || d.tur, d.donem].filter(Boolean).join(", ");
    const adresler = sayfalar.map((s) => URL.createObjectURL(new Blob([Uint8Array.from(atob(s), (h) => h.charCodeAt(0))], { type: "image/jpeg" })));
    // Telefonda geri tuşu sayfadan çıkmasın, yalnız önizlemeyi kapatsın.
    let geriden = false;
    const geri = () => { geriden = true; pencere.close(); };
    const kapat = () => pencere.close();
    const pencere = el("dialog.onizle", {
      "aria-label": `${ad} önizleme`,
      onclose: () => { removeEventListener("popstate", geri); if (!geriden) history.back(); adresler.forEach((a) => URL.revokeObjectURL(a)); pencere.remove(); },
    },
    el("div.onizle-ust", null, el("div", null, el("strong", null, ad), el("span", null, `${toplam} sayfa`)),
      el("button.dugme", { type: "button", onclick: () => { kapat(); indir.click(); } }, "İndir"), el("button.dugme.ikinci", { type: "button", onclick: kapat }, "Kapat")),
    el("div.sayfalar", { tabindex: "0", role: "group", "aria-label": "Sayfalar" }, adresler.map((a, i) => el("img", { src: a, alt: `Sayfa ${i + 1}` })),
      toplam > sayfalar.length && el("p", null, `İlk ${sayfalar.length} sayfayı gördün. Kalanı için dosyayı indir.`)));
    document.body.append(pencere);
    history.pushState({ onizleme: true }, "");
    addEventListener("popstate", geri);
    pencere.showModal();
    pencere.querySelector(".sayfalar").focus();
  }

  // --- ders sayfası
  /** Adı, türü ve dönemi aynı olan dosyalar numara alır; hangisinin hangisi olduğu anlaşılsın. */
  function ayir(l) {
    const anahtar = (d) => [d.ders, d.sinav, d.tur, d.donem].join("|"), ayni = new Map();
    for (const d of l) ayni.set(anahtar(d), [...(ayni.get(anahtar(d)) || []), d]);
    for (const g of ayni.values()) if (g.length > 1) [...g].sort((a, b) => a.id - b.id).forEach((d, i) => { d.sira = i + 1; });
    return l;
  }
  async function kaydet(y) {
    const adres = URL.createObjectURL(await y.blob());
    const bag = el("a", { href: adres, download: decodeURIComponent(y.headers.get("X-Dosya-Adi") || "egedersbank.pdf") });
    document.body.append(bag);
    bag.click();
    bag.remove();
    setTimeout(() => URL.revokeObjectURL(adres), 60000);
  }
  function dosyaSatiri(d) {
    const etiket = `${d.sinav || d.tur} ${d.donem || ""}${d.sira ? ` ${d.sira}. dosya` : ""}`.trim();
    const bak = el("button.dugme.ikinci", {
      type: "button", "aria-label": `${etiket} önizle`,
      onclick: async () => {
        bak.disabled = true;
        bak.textContent = "Açılıyor";
        try { await onizle(d, dugme); } catch (h) { duyur(h.message); }
        bak.disabled = false;
        bak.textContent = "Önizle";
      },
    }, "Önizle");
    const dugme = el("button.dugme", {
      type: "button", "aria-label": `${etiket} indir`,
      onclick: async () => {
        dugme.disabled = true;
        dugme.textContent = "Hazırlanıyor";
        try {
          await kaydet(await istek("GET", `/dosya/${d.id}`));
          duyur(ben ? "Dosya indi. Üzerinde sana özel filigran var, dışarıda paylaşma." : "Dosya indi.");
          d.indirdim = true;
          return satir.replaceWith(dosyaSatiri(d));
        } catch (h) { duyur(h.message); }
        dugme.disabled = false;
        dugme.textContent = "İndir";
      },
    }, "İndir");
    const oy = ben && !d.benim && d.indirdim && el("label.oy", null, "Puanın", el("select", {
      onchange: async (o) => {
        const s = o.target;
        try { await istek("POST", `/dosya/${d.id}/puan`, { puan: s.value === "" ? null : Number(s.value) }); duyur("Puanın kaydedildi."); }
        catch (h) { s.value = d.oyum ?? ""; duyur(h.message); }
      },
    }, secenek("", "yok", d.oyum === null), Array.from({ length: 11 }, (_, i) => secenek(i, i, d.oyum === i))));
    const satir = el("li", null, el("div", null, el("strong", null, d.ders ? `${d.ders}, ${d.sinav || d.tur}` : d.donem || "Yılı belli değil"),
      el("span", null, [d.ders && d.donem, d.sinav && d.tur, d.sira && `${d.sira}. dosya`, d.sira && d.eklendi && `${gun(d.eklendi)} eklendi`, d.puan !== null && `ortalama ${sayi(d.puan)}`, d.benim && "sen yükledin"].filter(Boolean).join(", "))), el("div.islem", null, bak, dugme), oy);
    return satir;
  }
  async function ders(kod) {
    const d = await istek("GET", `/ders/${encodeURIComponent(kod)}`);
    const k = konu(d.ad);
    const gruplar = new Map();
    for (const x of ayir(d.dosyalar)) { const t = x.sinav || x.tur; gruplar.set(t, [...(gruplar.get(t) || []), x]); }
    const n = d.dosyalar.length;
    // Süzgeç: yalnız birden çok tür varsa. Aramada "vize" yazan vizeyle, "çözümlü" yazan çözümlülerle başlar.
    const cozumlu = (x) => x.tur.startsWith("Çözümlü"), turler = [...gruplar.keys()];
    const suzgecler = [...(turler.length > 1 ? turler : []), ...(d.dosyalar.some(cozumlu) && !d.dosyalar.every(cozumlu) ? ["Çözümlü"] : [])];
    const kutular = el("div.gruplar"), suzgec = el("div.donemler", { role: "group", "aria-label": "Dosyaları süz" });
    const suz = (secili) => {
      kutular.replaceChildren(...[...gruplar].map(([t, l]) => [t, secili === "Çözümlü" ? l.filter(cozumlu) : !secili || secili === t ? l : []]).filter(([, l]) => l.length)
        .map(([t, l]) => el("section.grup", null, el("h3", null, t, el("span", null, String(l.length))), el("ul", null, l.map(dosyaSatiri)))));
      suzgec.replaceChildren(...["", ...suzgecler].map((s) => el("button", { type: "button", "aria-pressed": String(s === secili), onclick: () => { suz(s); suzgec.querySelector("[aria-pressed=true]").focus(); } }, s || "Hepsi")));
    };
    suz((aranan && suzgecler.find((s) => s.startsWith(aranan))) || "");
    aranan = ""; // sonraki derse taşınmasın
    const bolum = (...c) => { const b = bant(...c); b.classList.add(k.renk); return b; };
    return [
      el(`section.bant.ders-ust.${k.renk}`, null, el("div.ic", null,
        el("div", null, el("a.geri", { href: "#ana" }, "← Bütün dersler"), baslik(d.ad),
          el("ul.rozetler", null, [d.kisa, d.kod, d.yariyil && `${d.yariyil}. dönem`].filter(Boolean).map((r) => el("li", null, r))),
          ben && el("div.sira", null, el("button.dugme", { type: "button", "aria-pressed": String(d.takipte), onclick: is(() => { dersBellegi = null; return istek("POST", "/takip", { ders: d.kod, acik: !d.takipte }); }, d.takipte ? "Takipten çıktın." : "Takip ediyorsun: bu dersin yenileri önce gelir.") }, d.takipte ? "Takip ediyorsun" : "Takip et"))),
        resim(k.cizim))),
      bolum(el("h2", null, n ? `${n} dosya ${ben ? "sana açık" : "herkese açık"}` : ben ? "Sana açık dosya yok" : "Herkese açık dosya yok"),
        suzgecler.length > 0 && suzgec, n ? kutular
          : el("p.alt", null, d.kilitli.length || d.ust ? "Bu dersin dosyaları üst rütbelerde açılıyor." : "İlk dosyayı sen yükleyebilirsin."),
        !n && !d.ust && !d.kilitli.length && el("div.sira", null, el("a.dugme", { href: "#yukle" }, "Dosya yükle"))),
      d.kilitli.length > 0 && bant(el("h2", null, "Üst rütbelerde"), el("ul.kilitli", null, d.kilitli.map((x) =>
        el(`li.${RUTBE_RENGI[x.rutbe] || "gri"}`, null, resim(RUTBE_RENGI[x.rutbe] ? x.rutbe : "Herkese açık"),
          el("div", null, el("strong", null, String(x.sayi)), RUTBE_RENGI[x.rutbe] ? `${x.rutbe} dosyası` : x.rutbe))))),
      ben && kaynaklar(d, k.renk),
      !ben && d.ust && bant(blok("turuncu", "hesap", "Bu dersin devamı var", "Hesap iste. Dosya yükleyip puan kazandıkça açılır.",
        el("a.dugme", { href: "#kayit" }, "Hesap iste"), el("a.dugme.ikinci", { href: "#giris" }, "Giriş yap"))),
    ];
  }

  /** Düğme işi: yapar, sonucu söyler, sayfayı yerinde yeniler. */
  const is = (yap, soz) => async (o) => {
    const d = o.currentTarget;
    d.disabled = true;
    try { await yap(); if (soz) duyur(soz); await goster("yerinde"); } catch (h) { duyur(h.message); d.disabled = false; }
  };
  const gun = (z) => new Date(z).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
  const disBag = (u, ad) => typeof u === "string" && u.startsWith("https://") && el("a.dugme.ikinci", { href: u, target: "_blank", rel: "noopener noreferrer nofollow" }, ad);
  const ekForm = (soz, ...c) => el("details", null, el("summary", null, soz), ...c);
  const baglantiAlani = () => alan("baglanti", "Bağlantı (varsa)", { type: "url", maxlength: "500", placeholder: "https://", inputmode: "url" });
  function kaynaklar(d, renk) {
    const b = bant(el("h2", null, "Ek kaynaklar"),
      d.kaynaklar === null ? el("p.alt", null, d.kaynak_sayisi ? `${d.kaynak_sayisi} kaynak var. İlk dosyan onaylanınca açılır.` : "Henüz kaynak yok.")
        : d.kaynaklar.length ? el("ul.liste", null, d.kaynaklar.map((k) => el("li.oge", null, el("small", null, `${k.tur}, ${k.benim ? "sen" : k.yazan}`), el("h3", null, k.baslik), el("p", null, k.metin),
          el("div.sira", null, disBag(k.baglanti, "Aç"), k.benim ? el("span", null, `${k.faydali} kişi faydalı buldu`)
            : el("button.dugme.ikinci", { type: "button", "aria-pressed": String(k.oyladim), onclick: is(() => istek("POST", `/kaynak/${k.id}/faydali`, {})) }, `Faydalı ${k.faydali}`)))))
          : el("p.alt", null, "Simülasyon, ipucu ya da rehber. İlkini sen ekleyebilirsin."),
      ekForm("Kaynak ekle", form([
        alan("tur", "Türü", {}, null, "select", secenek("simulasyon", "Simülasyon ya da araç"), secenek("ipucu", "Ders ipucu"), secenek("ek_bilgi", "Rehber, ek bilgi")),
        alan("baslik", "Başlık", { maxlength: "120" }), alan("metin", "Ne işe yarıyor?", { maxlength: "1000" }, "Hoca ya da kişi adı yazma.", "textarea"), baglantiAlani()], "Gönder",
      async (a, f) => { await istek("POST", "/kaynak", { ders: d.kod, tur: a.tur.value, baslik: a.baslik.value, metin: a.metin.value, baglanti: a.baglanti.value }); f.reset(); duyur("Kaynağın alındı, onaylanınca burada görünür."); })));
    b.classList.add(renk);
    return b;
  }

  // --- keşfet: her şeye tek yerden ulaşım ve sıradaki fikirler
  const YOLLAR = [
    ["ana", "kagit", "mavi", "Dersler", "Benzer sınavlar ve notlar.", false],
    ["yeniler", "yeni", "sari", "Yeniler", "Sana açılan son dosyalar, puanını bekleyenler.", true],
    ["yukle", "yukle", "turkuaz", "Dosya yükle", "Onaylanınca puan kazanırsın.", true],
    ["istekler", "istek", "pembe", "İstekler", "Aradığın dosyayı iste, bulan ödülü alır.", true],
    ["projeler", "proje", "turuncu", "Projeler", "Ekibe katıl ya da kendi projeni öner.", true],
    ["hesap", "sira", "cimen", "Puanım ve sıram", "Rütben, sıran, rozetin.", true],
    ["moderasyon", "sohbet", "turkuaz", "Moderasyon", "Soru sor, şikâyet et, itiraz et.", true],
    ["bildir", "bildir", "acik", "Bildir", "Hata, güvenlik açığı ya da fikir.", true],
  ];
  const FIKIR_RENGI = ["turuncu", "mavi", "cimen", "pembe", "turkuaz", "sari"];
  const fikirListesi = (l) => el("ul.fikirler", null, l.map((f, i) => el(`li.${FIKIR_RENGI[i % FIKIR_RENGI.length]}`, null, el("h3", null, f.baslik), f.metin && el("p", null, f.metin))));
  async function kesfet() {
    const { fikirler } = await istek("GET", "/gelecek");
    return [
      bant(baslik("Keşfet"), el("p.alt", null, "Sitedeki her şey burada."),
        el("ul.yollar", null, YOLLAR.map(([h, c, renk, ad, m, hesapli]) => el("li", null, el(`a.kart.${renk}`, { href: `#${h}` }, resim(c),
          el("div.bilgi", null, el("h3", null, ad), el("p", null, m), hesapli && !ben && el("p.ek", null, "Hesapla açılır"))))))),
      bant(el("h2", null, "Sırada ne var"), el("p.alt", null, "Bunlar henüz yok. Topluluk büyüdükçe yapmayı düşündüklerimiz."),
        fikirListesi(fikirler.slice(0, 3)), fikirler.length > 3 && ekForm(`${fikirler.length - 3} fikir daha`, fikirListesi(fikirler.slice(3))),
        blok("cimen", "giris", "Senin fikrin ne?", "Yaz, beğendiklerimizi bu listeye ekleyelim. Kendin yapmak istersen proje olarak öner.",
          el("a.dugme", { href: "#bildir" }, "Fikrini yaz"), el("a.dugme.ikinci", { href: "#projeler" }, "Proje öner"))),
    ];
  }
  async function yeniler() {
    const d = await istek("GET", "/yeniler");
    const grup = (renk, ad, l) => el(`section.grup.${renk}`, null, el("h3", null, ad, el("span", null, String(l.length))), el("ul", null, ayir(l).map(dosyaSatiri)));
    return [bant(baslik("Yeniler"), el("p.alt", null, d.takip.length ? "Takip ettiğin dersler önde." : "Bir dersi takip edersen onun yenileri önde gelir."),
      d.yeni.length || d.puan_bekleyen.length ? el("div.gruplar", null, d.yeni.length > 0 && grup("sari", "Sana açık son dosyalar", d.yeni), d.puan_bekleyen.length > 0 && grup("turkuaz", "Puanını bekleyenler", d.puan_bekleyen))
        : el("div.bos", null, el("h3", null, "Sana açık yeni dosya yok"), el("p", null, "Dosya yükledikçe daha çoğu açılır.")))];
  }

  // --- projeler
  const PROJE = { "Yazılım": ["kod", "pembe"], "Donanım": ["proje", "turuncu"], "Topluluk": ["ekip", "cimen"], "Eğitim": ["giris", "acik"] };
  const projeGor = (p) => PROJE[p.tur] || ["proje", "gri"];
  async function projeler() {
    const d = await istek("GET", "/projeler");
    return [
      bant(baslik("Projeler"), el("p.alt", null, "Bölümde birlikte yaptıklarımız. Destekle, ekibe katıl, görev al."),
        d.projeler.length ? el("ul.yollar", null, d.projeler.map((p) => { const [c, renk] = projeGor(p); return el("li", null, el(`a.kart.${renk}`, { href: `#proje-${p.id}` }, resim(c),
          el("div.bilgi", null, el("span.kisa", null, p.durum), el("h3", null, p.ad), el("p.ek", null, `${p.destek} destek, ${p.ekip} kişilik ekip`)))); }))
          : el("div.bos", null, el("h3", null, "Henüz proje yok"), el("p", null, "İlkini sen öner."))),
      ikili("turuncu", "proje", "Proje öner", "Yarışma takımı, araç, etkinlik ya da ders videosu. Onaylanınca burada görünür, ekibini buradan toplarsın.",
        form([alan("tur", "Türü", {}, null, "select", d.turler.map((t) => secenek(t.kod, t.ad))), alan("ad", "Adı", { maxlength: "100" }),
          alan("ozet", "Ne yapacaksınız, kime ihtiyaç var?", { maxlength: "1000" }, "Ad, telefon ya da numara yazma.", "textarea"), baglantiAlani()], "Öner",
        async (a) => { const s = await istek("POST", "/projeler", { tur: a.tur.value, ad: a.ad.value, ozet: a.ozet.value, baglanti: a.baglanti.value }); duyur("Önerin alındı, onaylanınca herkese açılır."); git(`proje-${s.id}`); }), "h2"),
    ];
  }
  async function proje(no) {
    const p = await istek("GET", `/proje/${no}`);
    const [c, renk] = projeGor(p);
    const yol = `/proje/${no}/`;
    const bekliyor = p.durum === "Onay bekliyor", acik = p.durum === "Yapılıyor" || p.durum === "Fikir";
    const bolum = (...x) => { const b = bant(...x); b.classList.add(renk); return b; };
    const gorevDugmesi = (g, ad, eylem) => el("button.dugme.ikinci", { type: "button", "aria-label": `${g.ad}: ${ad}`, onclick: is(() => istek("POST", `/gorev/${g.id}`, { eylem })) }, ad);
    const gorev = (g) => el(`li.${g.durum}`, null, el("div", null, el("strong", null, g.ad), el("span", null, g.durum === "tamam" ? "Bitti" : g.kimde === "sen" ? "Sende" : g.kimde ? `${g.kimde} yapıyor` : "Boşta")),
      acik && p.ekipteyim && (g.durum === "acik" ? gorevDugmesi(g, "Üstlen", "ustlen") : g.durum === "yapiliyor" && (g.kimde === "sen" || p.liderim) && gorevDugmesi(g, "Bitti", "tamam")));
    return [
      el(`section.bant.ders-ust.${renk}`, null, el("div.ic", null, el("div", null, el("a.geri", { href: "#projeler" }, "← Bütün projeler"), baslik(p.ad),
        el("ul.rozetler", null, [p.durum, p.tur, `${p.destek} destek`, `${p.ekip} kişi`].map((r) => el("li", null, r))),
        !bekliyor && el("div.sira", null,
          acik && !(p.liderim && p.ekip === 1) && el("button.dugme", { type: "button", onclick: is(() => istek("POST", `${yol}ekip`, {}), p.ekipteyim ? "Ekipten ayrıldın." : "Ekiptesin. Boşta bir görev seçebilirsin.") }, p.ekipteyim ? "Ekipten ayrıl" : "Ekibe katıl"),
          el("button.dugme.ikinci", { type: "button", "aria-pressed": String(p.destekledim), onclick: is(() => istek("POST", `${yol}destek`, {})) }, p.destekledim ? "Destekliyorsun" : "Destekle"))), resim(c))),
      bolum(el("p.metin", null, p.ozet), p.baglanti && el("div.sira", null, disBag(p.baglanti, "Projenin sayfası")),
        bekliyor && el("div.bos", null, el("h3", null, "Onay bekliyor"), el("p", null, "Onaylanınca herkes görür; görevleri ve ekibi o zaman kurarsın.")),
      !bekliyor && el("div.gruplar", null,
        el("div", null, el("section.grup", null, el("h3", null, "Görevler", el("span", null, String(p.acik_gorev))), p.gorevler.length ? el("ul.gorevler", null, p.gorevler.map(gorev)) : el("ul", null, el("li", null, "Henüz görev yok."))),
          p.liderim && acik && ekForm("Görev ekle", form([alan("gorev", "Görev", { maxlength: "200" })], "Ekle", async (a) => { await istek("POST", `${yol}gorev`, { ad: a.gorev.value }); await goster("yerinde"); })),
          p.liderim && ekForm("Projenin durumu", el("div.sira", null, [["oneri", "Fikir"], ["aktif", "Yapılıyor"], ["tamamlandi", "Bitti"], ["arsivlendi", "Yayından kaldır"]].filter(([, ad]) => ad !== p.durum).map(([k, ad]) =>
            el("button.dugme.ikinci", { type: "button", onclick: async (o) => { const d = o.currentTarget; d.disabled = true; try { await istek("POST", `${yol}durum`, { durum: k }); k === "arsivlendi" ? git("projeler") : await goster("yerinde"); } catch (h) { duyur(h.message); d.disabled = false; } } }, ad))), el("p", null, ""))),
        el("div", null, el("section.grup", null, el("h3", null, "Konuşma", el("span", null, String(p.akis.length))), p.akis.length ? el("ul.akis", null, p.akis.map((g) => el("li", null, el("div", null, el("span", null, `${g.tur}, ${g.yazan}, ${gun(g.zaman)}`), el("p", null, g.metin))))) : el("ul", null, el("li", null, "İlk soruyu sen sor."))),
          ekForm("Yaz", form([alan("tur", "Türü", {}, null, "select", secenek("soru", "Soru"), secenek("fikir", "Fikir"), p.liderim && secenek("duyuru", "Duyuru")), alan("metin", "Mesajın", { maxlength: "1000" }, "Kullanıcı adınla görünür. Telefon ya da numara yazma.", "textarea")], "Gönder",
            async (a) => { await istek("POST", `${yol}yaz`, { tur: a.tur.value, metin: a.metin.value }); await goster("yerinde"); }))))),
    ];
  }

  // --- istekler
  async function istekler() {
    const [d, dersler] = await Promise.all([istek("GET", "/istekler"), dersleriAl()]);
    const kart = (i) => {
      const sec = i.dosyalarim.length > 0 && el("select", { "aria-label": "Hangi dosyanla?" }, i.dosyalarim.map((x) => secenek(x.id, x.ad)));
      return el(`li.oge.${konu(i.ad).renk}`, null, el("small", null, i.benim ? i.ders : `${i.ders}, ${i.yazan}`), el("div.odul", null, sayi(i.odul), el("span", null, " puan")), el("p", null, i.metin),
        el("div.sira", null, i.benim ? el("span", null, `Senin isteğin, ${gun(i.son)} gününe kadar açık`)
          : sec ? [sec, el("button.dugme", { type: "button", onclick: is(() => istek("POST", `/istek/${i.id}/karsila`, { dosya: Number(sec.value) }), "İstek karşılandı, ödül cüzdanında.") }, "Bununla karşıla")]
            : el("a.dugme", { href: "#yukle" }, "Bende var, yükle")));
    };
    return [
      bant(baslik("İstekler"), el("p.alt", null, "Aranan dosya sende varsa yükle. Onaylanınca buradan karşıla, ödül cüzdanına geçsin."),
        d.istekler.length ? el("ul.liste", null, d.istekler.map(kart)) : el("div.bos", null, el("h3", null, "Açık istek yok"), el("p", null, "Aradığın bir dosya varsa ilk isteği sen aç."))),
      d.acabilir ? ikili("pembe", "istek", "İstek aç", `Cüzdanında ${sayi(d.cuzdan)} puan var. Ödül cüzdanından düşer, rütbeni etkilemez; 14 günde karşılanmazsa geri gelir.`,
        form([alan("ders", "Ders", {}, null, "select", secenek("", "Seç"), dersler.map((x) => secenek(x.kod, x.kisa ? `${x.kisa}, ${x.ad}` : x.ad))),
          alan("metin", "Ne arıyorsun?", { maxlength: "300" }, "Konusunu ve türünü yaz.", "textarea"), alan("odul", "Ödül (puan)", { type: "number", min: "1", max: "1000", value: "5", inputmode: "numeric" })], "İsteği aç",
        async (a) => { await istek("POST", "/istekler", { ders: a.ders.value, metin: a.metin.value, odul: Number(a.odul.value) }); duyur("İsteğin açıldı."); goster(); }), "h2")
        : bant(blok("pembe", "istek", "İstek açmak için", "Rütben yükselince buradan istek açabilirsin. Şimdiden başkalarının isteğini karşılayabilirsin.", el("a.dugme", { href: "#yukle" }, "Dosya yükle"))),
    ];
  }

  // --- giriş ve kayıt: solda renkli anlatım, sağda form
  const ikili = (renk, ad, b, m, ...sag) => {
    const ust = sag.at(-1) === "h2" ? el("h2", null, sag.pop() && b) : baslik(b);
    return bant(el("div.iki", null, el(`div.yan.${renk}`, null, resim(ad), ust, el("p", null, m)), el(`div.${renk}`, null, ...sag)));
  };
  const girisSecimi = (secili) => el("nav.secim", { "aria-label": "Giriş yolu" }, [["giris", "Giriş yap"], ["kayit", "Hesap iste"], ["davet", "Davetim var"]].map(([h, a]) => el("a", { href: `#${h}`, "aria-current": h === secili ? "page" : null }, a)));
  const adAlani = (yeni) => alan("ad", yeni ? "Takma adın (kullanıcı adı)" : "Kullanıcı adı", { autocomplete: "username", autocapitalize: "none", spellcheck: "false", maxlength: "24", required: true },
    yeni && "Sitede herkes seni bu adla görür; gerçek adını yazma. Ayda 4 kez değiştirebilirsin.");
  const yeniSifre = (ipucu = "En az 10 karakter.") => alan("sifre", "Şifre", { type: "password", autocomplete: "new-password", maxlength: "128", required: true }, ipucu);
  const onaylar = () => [
    el("label.onay", null, el("input", { type: "checkbox", name: "aydinlatma", id: "a-aydinlatma" }), el("span", null, el("a", { href: "#aydinlatma", target: "_blank", rel: "noopener" }, "Aydınlatma metnini"), " okudum.")),
    el("label.onay", null, el("input", { type: "checkbox", name: "sartlar", id: "a-sartlar" }), el("span", null, el("a", { href: "#sartlar", target: "_blank", rel: "noopener" }, "Kullanım şartlarını"), " kabul ediyorum.")),
  ];
  async function iceri(sonuc) {
    belirtec.yaz(sonuc.belirtec);
    cihaz.yaz(sonuc.cihaz);
    ben = await istek("GET", "/ben");
    if (sonuc.kurtarma) return kurtarmaGoster(sonuc.kurtarma);
    git(sonDers || "ana");
  }
  const kopyala = (kod) => el("button.dugme.ikinci", { type: "button", onclick: async () => { try { await navigator.clipboard.writeText(kod); duyur("Kod kopyalandı."); } catch { duyur("Kopyalanamadı; kodu elle yaz."); } } }, "Kodu kopyala");
  function kurtarmaGoster(kod, ust = "Bu kodu sakla", on = "") {
    menuCiz();
    icerik.replaceChildren(ikili("sari", "hesap", ust, `${on}Şifreni unutursan hesabını yalnız bu kod açar. Bir daha gösterilmez, kimse senden istemez.`,
      el("h2", null, "Kurtarma kodun"), el("p.kod-kutu", null, kod), el("div.sira", null,
        el("button.dugme", { type: "button", onclick: () => git("ana") }, "Sakladım, devam et"),
        kopyala(kod))));
    icerik.querySelector("h1").focus();
  }
  const giris = () => [ikili("mavi", "hesap", "Giriş yap", "Rütbene açık dosyaları görür, yenisini yüklersin.", girisSecimi("giris"),
    form([adAlani(), alan("sifre", "Şifre", { type: "password", autocomplete: "current-password", maxlength: "128", required: true })], "Giriş yap",
      async (a) => iceri(await istek("POST", "/giris", { ad: a.ad.value, sifre: a.sifre.value, cihaz: cihaz.al() }))),
    el("p.sira", null, el("a", { href: "#kurtar" }, "Şifremi unuttum"), el("a", { href: "#sah-davet" }, "Davet kodum var")))];
  const kayit = () => [ikili("turuncu", "hesap", "Hesap iste", "Bölümden olduğunu bir moderatör onaylar. İsteğinin durumunu istediğin zaman giriş yapmayı deneyerek görürsün. Gerçek adını yalnız moderasyon görür, üyeler takma adını görür. Telefon, e-posta ya da öğrenci numarası istemiyoruz.", girisSecimi("kayit"),
    form([alan("kisi", "Adın ve soyadın", { autocomplete: "name", maxlength: "80", required: true }, "Soyadının yalnız baş harfini de yazabilirsin."),
      alan("sinif", "Sınıfın", { required: true }, null, "select", secenek("", "Seç"), [1, 2, 3, 4].map((s) => secenek(s, `${s}. sınıf`))),
      adAlani(true), yeniSifre(),
      alan("not", "Not (istersen)", { maxlength: "500" }, "Bölümden seni tanıyan biri varsa yazabilirsin. Numara ya da telefon yazma.", "textarea"), onaylar()], "İsteği gönder",
      async (a) => {
        const s = await istek("POST", "/kayit", { kisi: a.kisi.value, sinif: Number(a.sinif.value), ad: a.ad.value, sifre: a.sifre.value, not: a.not.value, aydinlatma: a.aydinlatma.checked, sartlar: a.sartlar.checked });
        kurtarmaGoster(s.kurtarma, "İsteğin alındı", "Onaylanınca seçtiğin ad ve şifreyle girersin; girmeyi dener denemez durumunu söyleriz. Herkese açık dosyalar şimdiden açık. ");
      }))];
  let davetKodu = "";
  const davet = () => [ikili("sari", "davet", davetKodu ? "Yeniden hoş geldin" : "Davetini kullan", "Takma adını ve şifreni seç. Puanın, rütben ve yüklemelerin aynen gelir.", girisSecimi("davet"),
    form([alan("kod", "Davet kodun", { autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "20", required: true, value: davetKodu }, davetKodu ? "Bağlantından alındı." : "Eski üyelere gönderilen bağlantının sonundaki kod."), adAlani(true), yeniSifre(), onaylar()], "Hesabımı aç",
      async (a) => RUTBE_KODU.test(a.kod.value.trim()) ? rutbeKodu(a.kod.value.trim()) : iceri(await istek("POST", "/davet", { kod: a.kod.value, ad: a.ad.value, sifre: a.sifre.value, aydinlatma: a.aydinlatma.checked, sartlar: a.sartlar.checked }))))];
  // --- rütbe daveti (Şah, Vezir, Kale, Piyon): kod kişiye özel ve tek kullanımlık; hesabı olmayan kodla hesap açar, olan hesabına işler
  const RUTBE_KODU = /^(sah|vez[iıİ]r|kale|p[iıİ]yon)-[0-9a-z]{5}-[0-9a-z]{5}$/i;
  const KOD_ANLATIMI = {
    SAH: ["Şah", "sari", "Şah daveti", "Şahlar yayından önce son bakışı yapar: sana düşen dosyayı açar, yayınlar ya da geri gönderirsin. Bütün dosyalar sana açılır, moderasyon kutusunu da görürsün."],
    VEZIR: ["Vezir", "pembe", "Vezir daveti", "Moderatör onayı beklemeden Vezir olarak başlarsın. Bütün rütbelerin dosyaları sana açılır."],
    KALE: ["Kale", "turuncu", "Kale daveti", "Moderatör onayı beklemeden Kale olarak başlarsın. Dosya yükledikçe puanın birikir, Vezir'e yükselirsin."],
    PIYON: ["Piyon", "cimen", "Piyon daveti", "Moderatör onayı beklemeden Piyon olarak başlarsın. Dosya yükledikçe puanın birikir, Kale'ye yükselirsin."],
  };
  let sahKodu = "";
  const rutbeKodu = (kod) => { sahKodu = kod.toUpperCase().replace(/[İı]/g, "I"); history.replaceState(null, "", "#sah-davet"); return goster(); };
  const sahAlani = () => alan("sahkodu", "Davet kodun", { autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "20", required: true, value: sahKodu, placeholder: "KALE-XXXXX-XXXXX" }, sahKodu ? "Bağlantından alındı." : "Sana özel gönderilen kod. Bir kez kullanılır.");
  const sahForm = () => form([sahAlani()], "Kodu kullan", async (a) => {
    await istek("POST", "/sah-kod", { kod: a.sahkodu.value });
    sahKodu = "";
    dersBellegi = null;
    ben = await istek("GET", "/ben");
    duyur(`Artık rütben ${ben.rutbe}.`);
    git(ben.sah !== null ? "sah" : "hesap");
  });
  const sahDavet = () => {
    const [ad, renk, baslikMetni, anlatim] = KOD_ANLATIMI[sahKodu.split("-")[0]] || ["davet", "sari", "Davet kodunu kullan", "Kodun seni moderatör onayı beklemeden davet edildiğin rütbeyle başlatır."];
    return [ikili(renk, ad, baslikMetni, anlatim,
      ...(ben ? [ben.sah !== null ? el("p.sira", null, el("a.dugme", { href: "#sah" }, "Zaten Şah'sın, dosyalara bak")) : sahForm()] : [
        el("p", null, "Hesabın varsa önce ", el("a", { href: "#giris", onclick: () => { sonDers = "sah-davet"; } }, "giriş yap"), ", kodun seni burada bekler."),
        form([sahAlani(), alan("kisi", "Adın ve soyadın", { autocomplete: "name", maxlength: "80", required: true }, "Yalnız yönetim görür. Soyadının baş harfi de olur."),
          alan("sinif", "Sınıfın", { required: true }, null, "select", secenek("", "Seç"), [1, 2, 3, 4].map((s) => secenek(s, `${s}. sınıf`))),
          adAlani(true), yeniSifre("En az 10 karakter. Başka yerde kullanmadığın bir şifre seç."), onaylar()], "Hesabımı aç",
        async (a) => {
          const s = await istek("POST", "/sah-hesap", { kod: a.sahkodu.value, kisi: a.kisi.value, sinif: Number(a.sinif.value), ad: a.ad.value, sifre: a.sifre.value, aydinlatma: a.aydinlatma.checked, sartlar: a.sartlar.checked });
          sahKodu = "";
          dersBellegi = null;
          await iceri(s);
        })]))];
  };
  async function sah() {
    const { kartlar, nedenler } = await istek("GET", "/sah");
    const kart = (k) => {
      const ad = [k.sinav || k.tur, k.donem].filter(Boolean).join(", ");
      const yayinla = el("button.dugme", { type: "button", disabled: true, onclick: is(() => istek("POST", `/sah/${k.id}`, { karar: "yayinla" }), "Yayınlandı.") }, "Yayınla");
      const indir = el("button.dugme.ikinci", { type: "button", onclick: async () => { indir.disabled = true; try { await kaydet(await istek("GET", `/sah/${k.id}/dosya`)); yayinla.disabled = false; } catch (h) { duyur(h.message); } indir.disabled = false; } }, "İndir");
      const bak = el("button.dugme.ikinci", { type: "button", onclick: async () => { bak.disabled = true; try { await onizle(k, indir, `/sah/${k.id}/onizle`); yayinla.disabled = false; } catch (h) { duyur(h.message); } bak.disabled = false; } }, "Dosyayı aç");
      const neden = el("select", { "aria-label": "Geri gönderme nedeni" }, secenek("", "Neden seç"), nedenler.map((n) => secenek(n.kod, n.ad)));
      return el("li.oge", null, el("small", null, `Açılacağı yer: ${k.katman}`), el("h3", null, `${k.ders}, ${ad}`), k.sinav && el("p", null, k.tur), el("div.sira", null, bak, indir, yayinla),
        ekForm("Sorun var, geri gönder", el("div.sira", null, neden, el("button.dugme.ikinci", { type: "button", onclick: (o) => { if (!neden.value) return duyur("Önce nedenini seç."); return is(() => istek("POST", `/sah/${k.id}`, { karar: "geri", neden: neden.value }), "Geri gönderildi.")(o); } }, "Geri gönder"))));
    };
    if (ben) { ben.sah = kartlar.length; menuCiz(); }
    return [bant(baslik("Son onay"), el("p.alt", null, "Dosyayı açıp bak. İsim, numara, imza ya da okul logosu yoksa ve doğru dersteyse yayınla."),
      kartlar.length ? el("ul.liste", null, kartlar.map(kart)) : el("div.bos", null, el("h3", null, "Sende bekleyen dosya yok"), el("p", null, "Yeni dosya düşünce Hesabım'da sayısını görürsün.")))];
  }
  const kurtar = () => [ikili("mavi", "hesap", "Yeni şifre koy", "Hesap isterken sakladığın kurtarma kodunu gir. Açık oturumların hepsi kapanır, yeni bir kod alırsın.",
    form([adAlani(), alan("kurtarma", "Kurtarma kodu", { autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "24", required: true }), yeniSifre()], "Şifremi değiştir",
      async (a) => iceri(await istek("POST", "/kurtar", { ad: a.ad.value, kurtarma: a.kurtarma.value, sifre: a.sifre.value }))))];

  // --- üyenin işleri
  async function yukle() {
    const fotograflar = (l) => l.length > 1 && l.every((f) => f.type.startsWith("image/"));
    const tekBelge = el("label.onay", { hidden: true }, el("input", { type: "checkbox", name: "tek", checked: true }), el("span", null, "Bunlar tek belgenin sayfaları, seçtiğim sırayla birleştir."));
    const [dersler, { dosyalar }] = await Promise.all([dersleriAl(), istek("GET", "/yuklemelerim")]);
    return [
      ikili("turkuaz", "yukle", "Dosya yükle", "Kendi notun, çözümün ya da çalışma soruların. Hocanın paylaşılmasını istemediği dosyayı yükleme. Dersi, türü ve yılı biz buluruz; bir moderatör bakınca yayına girer ve puanın yazılır.",
        form([alan("dosya", "Dosya", { type: "file", multiple: true, required: true, onchange: (o) => { tekBelge.hidden = !fotograflar([...o.target.files]); } }, "PDF, fotoğraf ya da belge. Her biri en çok 20 MB. Kâğıtta adın, numaran ya da imzan varsa üstünü kapat; gözden kaçanı yayından önce biz sileriz."),
          tekBelge, alan("ders", "Ders (bilmiyorsan boş bırak)", {}, null, "select", secenek("", "Otomatik bulunsun"), dersler.map((d) => secenek(d.kod, d.kisa ? `${d.kisa}, ${d.ad}` : d.ad)))], "Yükle",
        async (a) => {
          const hepsi = [...a.dosya.files];
          if (!hepsi.length) throw new Error("Önce dosya seç.");
          const buyuk = hepsi.find((f) => f.size > YUKLEME_EN_COK);
          if (buyuk) throw new Error(`${buyuk.name} 20 MB'tan büyük.`);
          let varmis = 0;
          const ders = `&ders=${encodeURIComponent(a.ders.value)}`;
          if (fotograflar(hepsi) && a.tek.checked) {
            if (hepsi.reduce((t, f) => t + f.size, 0) > YUKLEME_EN_COK) throw new Error("Fotoğrafların toplamı 20 MB'tan büyük; iki parça hâlinde yükle.");
            const adlar = hepsi.map((f) => f.name.replaceAll("/", "-")).join("/");
            const s = await istek("POST", `/yukle?ad=${encodeURIComponent(adlar)}&boylar=${hepsi.map((f) => f.size).join(",")}${ders}`, undefined, new Blob(hepsi));
            duyur(s.durum === "zaten_var" ? "Bu belge bizde zaten vardı." : `${hepsi.length} fotoğraf tek belge olarak alındı.`);
            return goster();
          }
          for (const f of hepsi) {
            const s = await istek("POST", `/yukle?ad=${encodeURIComponent(f.name)}${ders}`, undefined, f);
            if (s.durum === "zaten_var") varmis++;
          }
          duyur(varmis ? `${hepsi.length - varmis} dosya alındı, ${varmis} tanesi bizde zaten vardı.` : "Dosyan alındı, incelenince puanın yazılacak.");
          goster();
        })),
      bant(dosyalar.length ? el("section.grup.turkuaz", null, el("h3", null, "Yüklediklerin", el("span", null, String(dosyalar.length))),
        el("ul", null, dosyalar.map((d) => el("li", null, el("div", null, el("strong", null, d.ders), el("span", null, [d.tur, new Date(d.zaman).toLocaleDateString("tr-TR")].filter(Boolean).join(", "))), el("b", null, d.durum)))))
        : el("div.bos", null, el("h3", null, "Henüz dosya yüklemedin"), el("p", null, "İlk onaylanan dosyan rütbeni açar."))),
    ];
  }
  const yukleTanit = async () => [bant(blok("turkuaz", "yukle", "Elindeki notu yükle", "Yüklemek için hesap gerekiyor. Dosyan yayına girince puan kazanırsın, rütben yükselir.",
    el("a.dugme", { href: "#kayit" }, "Hesap iste"), el("a.dugme.ikinci", { href: "#giris" }, "Giriş yap"))), await rutbeBandi()];
  async function hesap() {
    const s = ben.siradaki;
    const benim = await istek("GET", "/sira");
    const renk = RUTBE_RENGI[ben.rutbe] || "acik";
    const ust = bant(baslik(ben.giris_adi),
      el("dl.ozet", null, [["Rütben", ben.rutbe], ["Puanın", sayi(ben.puan)], ["Yayındaki dosyan", sayi(ben.onayli_dosya)], ["Cüzdanın", sayi(benim.cuzdan)], benim.sira && ["Sıran", `${benim.sira}.`], benim.rozet && ["Rozetin", benim.rozet]].filter(Boolean).map(([a, b]) => el("div", null, el("dt", null, a), el("dd", null, b)))),
      s && el("div.ilerleme", null, s.yetiyor ? `${s.rutbe} için puanın yetiyor; onaylı bir dosyan da olmalı.` : `Sırada ${s.rutbe} var. Yeni dosya yükledikçe yaklaşırsın.`),
      el("div.sira", null, el("a.dugme", { href: "#yukle" }, "Dosya yükle"), el("button.dugme.ikinci", { type: "button", onclick: () => cik(false) }, "Çıkış yap")));
    ust.classList.add(renk);
    return [
      ust,
      ben.sah !== null && ben.sah !== undefined && bant(blok("sari", "Şah", ben.sah ? `${ben.sah} dosya son onayını bekliyor` : "Bekleyen dosyan yok", "Şah olarak sana düşen dosyaya yayından önce son kez bakarsın.", el("a.dugme", { href: "#sah" }, "Son onay sayfası"))),
      ben.silinecek && bant(blok("sari", "hesap", "Hesabın donduruldu", "Silme isteğin işleniyor. Vazgeçersen hesabın olduğu gibi açılır.",
        el("button.dugme", { type: "button", onclick: async () => { try { await istek("POST", "/hesap-sil-vazgec", {}); ben = await istek("GET", "/ben"); duyur("Hesabın yeniden açık."); goster(); } catch (h) { duyur(h.message); } } }, "Silmekten vazgeç"))),
      bant(el("div.bloklar", null,
        !ben.silinecek && el("section.kutu", null, el("h2", null, "Takma adın"),
          form([alan("yeniad", "Yeni takma ad", { autocapitalize: "none", autocomplete: "off", spellcheck: "false", maxlength: "24", value: ben.giris_adi }, `Sitede herkes seni bu adla görür, girişte de bunu yazarsın. ${ben.ad_hakki ? `Bu ay ${ben.ad_hakki} değişiklik hakkın var.` : "Bu ayki 4 değişiklik hakkın bitti."}`)], "Değiştir",
            async (a) => { ben = { ...ben, ...await istek("POST", "/ad", { ad: a.yeniad.value }) }; duyur(`Yeni adın ${ben.giris_adi}. Bir dahaki girişte bunu yaz.`); goster("yerinde"); })),
        !ben.silinecek && el("section.kutu", null, el("h2", null, "Sınıfın"),
          form([alan("sinif", "Kaçıncı sınıftasın?", {}, null, "select", [1, 2, 3, 4].map((n) => secenek(n, `${n}. sınıf`, n === ben.sinif)))], "Kaydet",
            async (a) => { await istek("POST", "/sinif", { sinif: Number(a.sinif.value) }); ben.sinif = Number(a.sinif.value); duyur("Sınıfın kaydedildi."); })),
        !ben.silinecek && ben.sah === null && el("section.kutu", null, el("h2", null, "Davet kodun mu var?"), sahForm()),
        el("section.kutu", null, el("h2", null, "Güvenlik"),
          form([alan("eski", "Şu anki şifren", { type: "password", autocomplete: "current-password", maxlength: "128" }), alan("yeni", "Yeni şifren", { type: "password", autocomplete: "new-password", maxlength: "128" }, "En az 10 karakter. Öteki cihazlardaki oturumların kapanır.")], "Şifremi değiştir",
            async (a, f) => { cihaz.yaz((await istek("POST", "/sifre", { eski: a.eski.value, yeni: a.yeni.value })).cihaz); f.reset(); duyur("Şifren değişti."); }),
          el("div.sira", null, el("button.dugme.ikinci", { type: "button", onclick: () => cik(true) }, "Bütün cihazlardan çık"))),
        !ben.silinecek && el("section.kutu", null, el("h2", null, "Hesabımı sil"), el("p.alt", null, "Hesabın hemen dondurulur. 30 gün içinde vazgeçebilirsin, sonra kimliğin silinir ve geri gelmez."),
          form([alan("silsifre", "Şifren", { type: "password", autocomplete: "current-password", maxlength: "128" })], "Hesabımı sil",
            async (a) => { await istek("POST", "/hesap-sil", { sifre: a.silsifre.value }); ben = await istek("GET", "/ben"); duyur("Hesabın donduruldu."); goster(); }, ".tehlike")))),
    ];
  }
  async function cik(hepsi) {
    try { await istek("POST", "/cikis", { hepsi }); } catch { /* sunucu kapalıysa da bu sekmeden çıkılır */ }
    belirtec.yaz(null);
    ben = null;
    git("ana");
  }
  const bildir = async () => { const { bildirimler } = await istek("GET", "/bildirimlerim"); return [ikili("acik", "bildir", "Bildir", "Bir hata, yanlış yerdeki bir dosya, güvenlik açığı ya da fikir. Doğrulanan bildirim puan kazandırır.",
    el("p.sira", null, el("a", { href: "#moderasyon" }, "Şikâyet, itiraz ya da soru için moderasyona yaz")),
    form([alan("tur", "Türü", {}, null, "select", secenek("hata", "Hata"), secenek("oneri", "Öneri"), secenek("acik", "Güvenlik açığı")),
      alan("baslik", "Başlık", { maxlength: "120" }), alan("metin", "Ne oldu?", { maxlength: "3000" }, "Kişisel bilgi yazma.", "textarea")], "Gönder",
    async (a, f) => { await istek("POST", "/bildir", { tur: a.tur.value, baslik: a.baslik.value, metin: a.metin.value }); f.reset(); duyur("Bildirimin ulaştı, teşekkürler."); goster("yerinde"); })),
  bildirimler.length > 0 && bant(el("section.grup.acik", null, el("h3", null, "Bildirdiklerin", el("span", null, String(bildirimler.length))),
    el("ul", null, bildirimler.map((b) => el("li", null, el("div", null, el("strong", null, b.baslik), el("span", null, [gun(b.zaman), b.sonuc].filter(Boolean).join(", "))), el("b", null, b.durum))))))]; };
  // --- hesapsız başvuru: içerik kaldırma, kişisel veri, soru. Yanıt yalnız takip koduyla okunur; kod tarayıcıda saklanmaz.
  function basvuruGoster(b, kod, yeni) {
    icerik.replaceChildren(ikili("acik", "bildir", yeni ? "Başvurun ulaştı" : b.konu, yeni ? "Yanıtı bu kodla okursun. Bir daha gösterilmez; sakla." : b.acik ? (b.bekliyor ? "Moderasyon ekibi bakıyor. Yanıt burada görünecek." : "Yanıtın geldi.") : "Bu başvuru bitti.",
      yeni && el("p.kod-kutu", null, kod), yeni && el("div.sira", null, kopyala(kod)),
      el("ol.mesajlar", { "aria-label": "Mesajlar", tabindex: "0" }, b.mesajlar.map((m) => el(m.kim ? "li.gelen" : "li.giden", null, m.kim && simge(m.kim),
        el("div.balon", null, el("small", null, `${m.kim ? m.kim.ad : "Sen"}, ${saat(m.zaman)}`), el("p", null, m.metin))))),
      b.acik && !yeni && form([alan("ekmesaj", "Eklemek istediğin", { maxlength: "2000", rows: "3" }, null, "textarea")], "Gönder",
        async (a) => basvuruGoster(await istek("POST", "/iletisim/yaz", { kod, metin: a.ekmesaj.value }), kod)),
      el("p.sira", null, el("a", { href: "#iletisim", onclick: () => goster() }, "Yeni başvuru ya da başka kod"))));
    icerik.querySelector("h1").focus();
  }
  const iletisim = () => [ikili("acik", "bildir", "İletişim ve içerik kaldırma", "Hesap açman gerekmez, moderasyon ekibi okur. Hocaysan, hak sahibiysen ya da bir dosyada adın geçiyorsa hangi dosya olduğunu yaz; içerik 24 saat içinde kaldırılır.",
    form([alan("konu", "Konu", {}, null, "select", secenek("kaldirma", "İçerik kaldırma"), secenek("veri", "Kişisel verilerim"), secenek("soru", "Soru ya da öneri")),
      alan("basvuru", "Mesajın", { maxlength: "2000", rows: "6" }, "Dersi ve dosyayı yaz. Telefon, e-posta ya da numara yazma; yanıtı vereceğimiz takip koduyla burada okursun.", "textarea")], "Gönder",
    async (a) => { const s = await istek("POST", "/iletisim", { konu: a.konu.value, metin: a.basvuru.value }); basvuruGoster(s, s.kod, true); }),
    el("h2", null, "Yanıtını oku"),
    form([alan("takip", "Takip kodu", { autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "30" })], "Göster",
      async (a) => { const kod = a.takip.value; basvuruGoster(await istek("POST", "/iletisim/bak", { kod }), kod); }),
    ben && el("p.sira", null, el("a", { href: "#moderasyon" }, "Hesabınla moderasyona yaz")))];
  const metin = async (ad, b) => [bant(baslik(b), el("div.metin", null, (await istek("GET", `/metin/${ad}`)).metin))];

  // --- moderasyonla konuşma: ilk yanıtlayan moderatör konuşmayı yürütür, burada lakabı ve simgesiyle görünür
  const SIMGE_RENGI = {
    baykus: "mavi", kedi: "turuncu", penguen: "acik", tilki: "turuncu", panda: "gri", ahtapot: "pembe",
    kaplumbaga: "yesil", kirpi: "gri", ari: "sari", tavsan: "acik", kurbaga: "cimen", ayi: "turuncu",
  };
  const simge = (kim) => el(`div.simge.${SIMGE_RENGI[kim && kim.simge] || "turkuaz"}`, { "aria-hidden": "true" }, cizim(kim && kim.simge ? `m-${kim.simge}` : "i-sohbet"));
  const saat = (z) => new Date(z).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const SOHBET_TURU = {
    sohbet: ["Sohbet", "Merhaba! Ne sormak istersin?", "Soru, istek ya da yardım. İlk uygun moderatör yanıtlar ve konuşmayı o yürütür."],
    sikayet: ["Şikâyet ve itiraz", "Ne oldu?", "Bir karar, dosya ya da davranış hakkında yaz. Puan ve ret itirazları da buraya."],
  };
  let sohbetTuru = "sohbet";
  const SOHBET_ARASI = 8000, SOHBET_BOSTA = 20 * 60000;
  async function moderasyon() {
    let konusmalar = [], imza = "", sonHareket = Date.now();
    const ust = el("div.sohbet-ust"), liste = el("ol.mesajlar", { role: "log", "aria-label": "Mesajlar", tabindex: "0" });
    const eskiler = el("div.eskiler"), sekmeler = el("div.donemler", { role: "group", "aria-label": "Konuşma türü" });
    const mesaj = (m) => el(m.kim ? "li.gelen" : "li.giden", null, m.kim && simge(m.kim),
      el("div.balon", null, el("small", null, `${m.kim ? m.kim.ad : "Sen"}, ${saat(m.zaman)}`), el("p", null, m.metin)));
    const acik = () => konusmalar.find((k) => k.acik && k.tur === sohbetTuru);
    function ciz(zorla) {
      // Yalnız değişince çizilir: okuyanın kaydırması ve ekran okuyucusu boşuna bölünmesin.
      const yeni = JSON.stringify([sohbetTuru, konusmalar]);
      if (!zorla && yeni === imza) return;
      imza = yeni;
      const k = acik(), [, soru, anlatim] = SOHBET_TURU[sohbetTuru];
      sekmeler.replaceChildren(...Object.entries(SOHBET_TURU).map(([t, [ad]]) => el("button", { type: "button", "aria-pressed": String(t === sohbetTuru), onclick: () => { sohbetTuru = t; ciz(); } }, ad)));
      ust.replaceChildren(simge(k && k.kiminle), el("div", null, el("h2", null, k ? (k.kiminle ? k.kiminle.ad : "Mesajın ulaştı") : soru),
        el("p", null, k ? (k.kiminle ? "Bu konuşmayı o yürütüyor." : "Ortak kutuda. İlk uygun moderatör yanıtlayacak.") : anlatim)),
      !k ? "" : el("button.dugme.ikinci", { type: "button", onclick: async (o) => {
        o.currentTarget.disabled = true;
        try { konusmalar = (await istek("POST", `/sohbet/${k.id}/kapat`, {})).konusmalar; duyur("Konuşma bitti. Yeniden yazarsan yenisi açılır."); } catch (h) { duyur(h.message); }
        ciz(true);
      } }, "Bitir"));
      liste.hidden = !k;
      liste.replaceChildren(...(k ? k.mesajlar.map(mesaj) : []));
      liste.scrollTop = liste.scrollHeight;
      const bitenler = konusmalar.filter((x) => !x.acik);
      eskiler.replaceChildren(...bitenler.map((x) => ekForm(`${SOHBET_TURU[x.tur][0]}, ${gun(x.zaman)}`, el("ol.mesajlar", null, x.mesajlar.map(mesaj)))));
      eskiler.hidden = !bitenler.length;
      if (bitenler.length) eskiler.prepend(el("h2", null, "Biten konuşmalar"));
    }
    const al = async () => { konusmalar = (await istek("GET", "/sohbet")).konusmalar; if (ben) ben.yeni_yanit = 0; };
    await al();
    if (!acik()) sohbetTuru = (konusmalar.find((k) => k.acik) || { tur: sohbetTuru }).tur;
    menuCiz();
    ciz();
    const yazi = form([alan("mesaj", "Mesajın", { maxlength: "2000", rows: "3" }, "Yazdıklarını bütün moderasyon ekibi okuyabilir. Telefon ya da numara yazma.", "textarea")], "Gönder", async (a, f) => {
      konusmalar = (await istek("POST", "/sohbet", { tur: sohbetTuru, metin: a.mesaj.value })).konusmalar;
      f.reset();
      ciz();
    });
    yazi.addEventListener("keydown", (o) => {
      if (o.key === "Enter" && !o.shiftKey && !o.isComposing && matchMedia("(pointer:fine)").matches && o.target.name === "mesaj") { o.preventDefault(); yazi.requestSubmit(); }
    });
    const govde = el("div.sohbet", { onpointerdown: () => { sonHareket = Date.now(); }, onkeydown: () => { sonHareket = Date.now(); } }, sekmeler, ust, liste, yazi, eskiler);
    // Sayfa açık ve kullanılıyorken yanıtlar kendiliğinden gelir. Bırakılan sekme sormayı keser: oturum süresi işlesin.
    const sor = async () => {
      if (!govde.isConnected || !ben) return;
      if (!document.hidden && Date.now() - sonHareket < SOHBET_BOSTA) { try { await al(); if (govde.isConnected) ciz(); } catch { /* bir sonrakinde yeniden denenir */ } }
      setTimeout(sor, SOHBET_ARASI);
    };
    setTimeout(sor, SOHBET_ARASI);
    // Sayfa eklenince son mesaj görünsün.
    requestAnimationFrame(() => { liste.scrollTop = liste.scrollHeight; });
    return [ikili("turkuaz", "sohbet", "Moderasyon", "Sorunu, isteğini ya da şikâyetini buradan yaz. Ekipten biri yanıtlar, sonuna kadar aynı kişiyle konuşursun.", govde)];
  }

  // --- moderatörün gelen kutusu: yetkiyi sunucu verir; üyeye bu sayfa "yok" yanıtı alır
  const KUTU_TURU = { sikayet: "Şikâyet", kaldirma: "İçerik kaldırma", veri: "Kişisel veri", soru: "Soru" };
  const SUZGEC = {
    bekleyen: ["Yanıt bekleyen", (k) => k.acik && k.bekliyor], bende: ["Bende", (k) => k.acik && k.bende],
    acik: ["Açık", (k) => k.acik], biten: ["Biten", (k) => !k.acik],
  };
  async function kutu() {
    let veri = await istek("GET", "/ekip"), secili = null, suzgec = veri.konusmalar.some(SUZGEC.bekleyen[1]) ? "bekleyen" : "acik", sonHareket = Date.now(), no = 0;
    const imza = new Map();
    const degisti = (ad, deger) => { const s = JSON.stringify(deger); return imza.get(ad) !== s && !!imza.set(ad, s); };
    const sekmeler = el("div.donemler", { role: "group", "aria-label": "Konuşmaları süz" }), liste = el("ul.gelenler"), sag = el("div.sohbet"), lakap = el("div.alan");
    const uyari = el("p.hata", { role: "alert", hidden: true });
    const yurutur = (k) => k.bende ? "sende" : k.sahip ? `${k.sahip} yürütüyor` : "sahipsiz";
    const al = async (yontem, yol, govde) => {
      const benim = ++no, v = await istek(yontem, yol, govde);
      if (benim !== no) return; // arada yeni istek çıktıysa eski yanıt ekrana yazılmaz
      veri = v;
      ben.ekip = v.bekleyen;
      menuCiz();
      ciz();
    };
    const yenile = () => al("GET", secili === null ? "/ekip" : `/ekip?no=${secili}`);
    const yap = async (is, ek) => {
      uyari.hidden = true;
      try { await al("POST", "/ekip", { is, no: secili, ...ek }); return true; }
      catch (h) { uyari.textContent = h.message; uyari.hidden = false; await yenile().catch(() => {}); return false; } // başkası üstlenmiş olabilir
    };
    const dugme = (ad, is) => el("button.dugme.ikinci", { type: "button", onclick: () => yap(is) }, ad);
    function ciz() {
      if (degisti("lakap", [veri.lakabim, veri.lakap_yazdim, veri.lakaplar])) {
        const b = veri.lakabim, kod = b && veri.lakaplar.some((l) => l.kod === b.simge) ? b.simge : "";
        lakap.replaceChildren(ekForm(b ? `Lakabın: ${b.ad}` : "Lakabını seç", form([
          alan("simge", "Simgen", {}, null, "select", !kod && secenek("", b ? "Şimdiki simgem" : "Rastgele biri", true), veri.lakaplar.map((l) => secenek(l.kod, l.ad, l.kod === kod))),
          alan("lakap", "Lakabın", { maxlength: "24", autocomplete: "off", value: veri.lakap_yazdim ? b.ad : "" }, "İstediğini yaz; boş bırakırsan simgenin adı görünür. Üyeler seni bu lakapla görür, soyadını yazma."),
        ], "Kaydet", async (a) => { await al("POST", "/ekip", { is: "lakap", no: secili, kod: a.simge.value, ad: a.lakap.value }); duyur(`Üyeler seni artık "${veri.lakabim.ad}" olarak görüyor.`); })));
      }
      if (degisti("liste", [suzgec, secili, veri.konusmalar])) {
        sekmeler.replaceChildren(...Object.entries(SUZGEC).map(([s, [ad, f]]) => el("button", { type: "button", "aria-pressed": String(s === suzgec), onclick: () => { suzgec = s; ciz(); } }, `${ad} ${veri.konusmalar.filter(f).length}`)));
        const gorunen = veri.konusmalar.filter(SUZGEC[suzgec][1]);
        liste.replaceChildren(...(gorunen.length ? gorunen.map((k) => el("li", null, el("button", { type: "button", "aria-current": k.id === secili ? "true" : null, onclick: async () => {
          secili = k.id;
          uyari.hidden = true;
          ciz();
          await yenile().catch((h) => duyur(h.message));
          if (matchMedia("(max-width:820px)").matches) sag.scrollIntoView();
        } }, el("strong", null, k.uye, KUTU_TURU[k.tur] && el("em", null, KUTU_TURU[k.tur])), el("span", null, (k.son_ekipten ? "Ekip: " : "") + k.son), el("small", null, `${saat(k.zaman)}, ${yurutur(k)}`))))
          : [el("li.bos", null, "Burada konuşma yok.")]));
      }
      const k = veri.konusma && veri.konusma.id === secili ? veri.konusma : null;
      if (!degisti("sag", k || secili)) return;
      if (!k) return sag.replaceChildren(el("p.bos", null, secili === null ? "Listeden bir konuşma seç." : "Açılıyor"));
      const eski = sag.querySelector("textarea"), taslak = eski && eski.dataset.no === String(k.id) ? eski.value : "", odakta = eski && document.activeElement === eski;
      const akis = el("ol.mesajlar", { "aria-label": "Mesajlar", tabindex: "0" }, k.mesajlar.map((m) => el(m.ekip ? "li.giden" : "li.gelen", null, el("div.balon", null, el("small", null, `${m.ekip ? "Ekip" : k.uye}, ${saat(m.zaman)}`), el("p", null, m.metin)))));
      const yazi = k.yazabilirim && form([alan("yanit", "Yanıtın", { maxlength: "2000", rows: "3", "data-no": k.id }, k.bende ? null : "Yanıtlarsan konuşmayı sen yürütürsün.", "textarea")], k.bende ? "Gönder" : "Yanıtla ve üstlen", async (a) => {
        const metin = a.yanit.value;
        if (!metin.trim()) throw new Error("Önce yanıtını yaz.");
        a.yanit.value = "";
        if (!await yap("yanit", { metin })) { const kutucuk = sag.querySelector("textarea"); if (kutucuk) kutucuk.value = metin; }
      });
      sag.replaceChildren(el("div", null, el("h2", null, k.uye), el("p.alt", null, `${KUTU_TURU[k.tur] || "Sohbet"}, ${k.acik ? yurutur(k) : "bitti"}`)), akis,
        yazi || el("p.alt", null, !k.acik ? "Bu konuşma bitti." : k.sahip ? "Yanıtı onu yürüten moderatör yazar, sen okuyabilirsin." : "Kendi konuşmanı başka bir moderatör yanıtlar."),
        ...(k.yazabilirim ? [el("div.sira", null, dugme("Konuşmayı bitir", "kapat"), k.ayni > 1 && !k.sahip && dugme(`Aynı yazılan ${k.ayni} başvuruyu bitir`, "ayni_kapat"), k.bende && dugme("Ortak kutuya bırak", "birak"))] : []));
      akis.scrollTop = akis.scrollHeight;
      if (yazi) { const t = yazi.querySelector("textarea"); t.value = taslak; if (odakta) t.focus(); }
    }
    ciz();
    const govde = bant(el("div.kutu-ust", null, el("div", null, baslik("Gelen kutusu"), el("p.alt", null, "İlk yanıtlayan konuşmayı üstlenir, bütün ekip okur. ", el("a", { href: "#moderasyon" }, "Kendi mesajların"))), lakap),
      uyari, sekmeler, el("div.kutu-duzen", null, liste, sag));
    for (const o of ["pointerdown", "keydown"]) govde.addEventListener(o, () => { sonHareket = Date.now(); });
    const sor = async () => {
      if (!govde.isConnected || !ben) return;
      if (!document.hidden && Date.now() - sonHareket < SOHBET_BOSTA) await yenile().catch(() => {});
      setTimeout(sor, SOHBET_ARASI);
    };
    setTimeout(sor, SOHBET_ARASI);
    return [govde];
  }

  const GIRISLI = { yukle, hesap, bildir, yeniler, projeler, istekler, moderasyon, kutu, sah };
  const ACIK = { ana, kesfet, giris, kayit, davet, "sah-davet": sahDavet, kurtar, iletisim, aydinlatma: () => metin("aydinlatma", "Aydınlatma metni"), sartlar: () => metin("sartlar", "Kullanım şartları") };

  async function goster(ilk) {
    const yer = decodeURIComponent(location.hash.slice(1)) || "ana";
    if (yer === "icerik") return icerik.focus();
    const kod = /^davet-([A-Za-z0-9-]{8,20})$/.exec(yer);
    if (kod) { davetKodu = kod[1]; history.replaceState(null, "", "#davet"); return goster(); } // kod geçmişte ve adreste kalmasın
    const rutbeBagi = yer.replace(/^sah-(?=sah-)/i, "");
    if (RUTBE_KODU.test(rutbeBagi)) return rutbeKodu(rutbeBagi);
    const benim = ++sira;
    menuCiz();
    if (!icerik.querySelector("h1")) icerik.replaceChildren(bant(el("h1", null, yer === "ana" ? "Hangi ders?" : "Açılıyor")));
    let bolumler;
    try {
      const e = /^ders-([A-Za-z0-9]{2,20})$/.exec(yer);
      if (e || yer === "ana" || yer === "kesfet") sonDers = yer === "ana" ? null : yer;
      if (e) bolumler = await ders(e[1]);
      else if (ben && /^proje-[0-9]{1,9}$/.test(yer)) bolumler = await proje(yer.slice(6));
      else if (yer === "yukle" && !ben) bolumler = await yukleTanit();
      else if (Object.hasOwn(GIRISLI, yer) || yer.startsWith("proje-")) {
        if (!ben) { sonDers = yer; duyur("Bunun için giriş yap ya da hesap iste."); return git("giris"); }
        bolumler = await GIRISLI[yer]();
      } else bolumler = await (Object.hasOwn(ACIK, yer) ? ACIK[yer] : ana)();
    } catch (h) {
      if (h.durum === 401) { duyur(h.message); return git("giris"); }
      bolumler = [bant(baslik(h.message), el("div.sira", null, el("button.dugme", { type: "button", onclick: () => goster() }, "Yeniden dene"), el("a.dugme.ikinci", { href: "#ana" }, "Derslere dön")))];
    }
    if (benim !== sira) return;
    if (ben && Date.now() - benZamani > 60000) { // menüdeki yeni yanıt sayısı tazelensin; sayfa bunu beklemez
      benZamani = Date.now();
      istek("GET", "/ben").then((b) => { if (ben) { ben = b; menuCiz(); } }).catch(() => {});
    }
    icerik.replaceChildren(...bolumler.filter(Boolean));
    const b = icerik.querySelector("h1");
    document.title = yer === "ana" || !b ? "EgeDersbank" : `${b.textContent} - EgeDersbank`;
    if (ilk === "yerinde") icerik.focus({ preventScroll: true });
    else if (ilk !== true) { scrollTo(0, 0); if (b) b.focus({ preventScroll: true }); }
  }

  async function basla() {
    if (belirtec.al()) { try { ben = await istek("GET", "/ben"); } catch { /* oturum bitmişse girişsiz devam */ } }
    addEventListener("hashchange", goster);
    goster(true);
  }
  // Başka bir site bizi çerçeve içine alıp tıklatamasın (GitHub Pages yanıt başlığı koydurmuyor).
  if (window.top === window.self) basla();
  else icerik.replaceChildren(bant(baslik("EgeDersbank başka bir sayfanın içinde açılmaz.")));
}
