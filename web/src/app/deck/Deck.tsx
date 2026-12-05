"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/* Pitch deck in the site’s own visual language. 1280×720 slides scaled to the window.
   Keys: → / Space next, ← back, F full screen. ?all=1 shows every slide stacked (for printing to PDF). */

const W = 1280;
const H = 720;

function Frame({ n, meta, children, dark = false }: { n?: string; meta?: string; children: ReactNode; dark?: boolean }) {
  return (
    <div
      className={`relative flex h-full w-full flex-col overflow-hidden px-[88px] pb-[64px] pt-[72px] ${dark ? "bg-ink text-paper" : "bg-canvas text-ink"}`}
    >
      {n && <div className={`mb-5 font-mono text-[15px] uppercase tracking-[0.2em] ${dark ? "text-paper/50" : "text-ink/50"}`}>{n}</div>}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <div className={`mt-6 flex items-end justify-between text-[14px] ${dark ? "text-paper/55" : "text-ink/50"}`}>
        <span className="font-semibold tracking-tight">
          <span className={`font-serif text-[1.35em] font-normal italic ${dark ? "text-paper" : "text-ink"}`}>kalibra</span>
          <span className="mr-1 inline-block h-[0.45em] w-[0.45em] rounded-full bg-flame" /> · 4Vision × Team1 Türkiye
        </span>
        {meta && <span className="font-mono">{meta}</span>}
      </div>
    </div>
  );
}

const H1 = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <h1 className={`display text-[92px] uppercase ${className}`}>{children}</h1>
);

function Row({ k, v, dark = false }: { k: string; v: ReactNode; dark?: boolean }) {
  return (
    <div className={`grid grid-cols-[150px_1fr] gap-4 border-t py-3 text-[19px] ${dark ? "border-paper/15" : "border-ink/10"}`}>
      <span className={`font-mono text-[13px] uppercase tracking-[0.15em] ${dark ? "text-paper/50" : "text-ink/45"}`}>{k}</span>
      <span>{v}</span>
    </div>
  );
}

const Chip = ({ children, tone = "paper" }: { children: ReactNode; tone?: "paper" | "flame" | "violet" }) => (
  <div
    className={`rounded-xl px-4 py-2.5 text-[17px] ${
      tone === "flame" ? "bg-flame text-white" : tone === "violet" ? "bg-violet text-white" : "bg-white text-ink"
    }`}
  >
    {children}
  </div>
);

const SLIDES: ReactNode[] = [
  // Cover
  <div key="cover" className="relative grid h-full w-full grid-cols-[1.25fr_1fr] bg-canvas">
    <div className="flex flex-col justify-between px-[88px] pb-[64px] pt-[72px]">
      <div className="font-mono text-[15px] uppercase tracking-[0.2em] text-ink/50">AVALANCHE DEFI HACKATHON · PAYMENTS &amp; STABLECOINS</div>
      <div className="space-y-7">
        <h1 className="flex items-end font-serif text-[230px] italic leading-[0.8] tracking-[-0.02em]">
          kalibra<span className="mb-[0.1em] ml-[0.06em] inline-block h-[0.36em] w-[0.36em] rounded-full bg-flame" />
        </h1>
        <p className="max-w-[640px] text-[30px] leading-snug text-ink/80">
          Yapay zekâyı eğiten uzmanlar için USDC ile ödenen, merkeziyetsiz bir RLHF (insan geri bildirimiyle model eğitimi: uzmanlar AI cevaplarını puanlar) ve veri etiketleme pazarı.
        </p>
        <div className="space-y-1 text-[20px] text-ink/60">
          <div className="font-semibold text-ink">Biar</div>
          <div>Avalanche Fuji · 5 Aralık 2026 · Arkhaus İstanbul</div>
        </div>
      </div>
      <div className="text-[14px] font-semibold text-ink/50">4Vision × Team1 Türkiye</div>
    </div>
    <div className="halftone relative m-6 ml-0 overflow-hidden rounded-[2rem]">
      <div className="absolute bottom-6 left-6 right-6 rounded-2xl bg-paper/95 p-5 font-mono text-[15px] leading-relaxed shadow-lg">
        <div className="mb-1 inline-block rounded-full bg-lemon px-2 py-0.5 text-[11px] uppercase tracking-wider">FUJI’DE GERÇEK TX</div>
        <div className="text-ink/50">claim(poolId, cumulative, proof)</div>
        <div>
          <span className="text-mint">✓</span> 5.00 USDC → uzman cüzdanı
        </div>
        <div className="text-ink/50">root kesinleşti · itiraz süresi doldu</div>
      </div>
    </div>
  </div>,

  // 01 Problem
  <Frame key="problem" n="01 · Problem" meta="Market Need & Problem · README §5">
    <H1>
      AI’ı eğiten uzmanlar
      <br />
      <span className="text-violet">geç ve belirsiz ödeniyor.</span>
    </H1>
    <div className="mt-auto grid grid-cols-3 gap-4">
      {[
        ["Geç, şeffaf olmayan ödeme", "Etiketleme platformları kendi takvimiyle öder; uzman kazancının nasıl hesaplandığını göremez."],
        ["Gerekçesiz dondurulan hesaplar", "Tek bir işaret aylarca kazancı kilitleyebilir; itiraz yolu ve kayıt yok."],
        ["Veride bot ve özensiz cevap", "Şirketler uzman geri bildirimine para öder, karşılığında modeli bozan otomatik cevaplar alır."],
      ].map(([t, b]) => (
        <div key={t} className="halftone-soft space-y-3 rounded-[1.5rem] bg-paper p-7">
          <div className="text-[24px] font-semibold leading-tight">{t}</div>
          <div className="text-[18px] leading-snug text-ink/65">{b}</div>
        </div>
      ))}
    </div>
  </Frame>,

  // 02 Market
  <Frame key="market" n="02 · Pazar" meta="Market Need & Problem · README §5.1">
    <H1 className="!text-[64px]">
      Uzman verisi: <span className="text-flame">milyar dolarlık</span> pazar
    </H1>
    <div className="mt-auto grid grid-cols-[1fr_1.35fr] gap-5">
      <div className="flex flex-col gap-3">
        {[
          ["TAM", "~$5 milyar+ / yıl", "AI lab’larının uzman insan verisine harcaması (4 büyük platformun brüt geliri)"],
          ["SAM", "~$3 milyar+ / yıl", "Bunun uzmanlara ödenen kısmı (brüt gelirin ~%60–70’i)"],
          ["SOM · 12 ay", "$1,2M bütçe → $30K", "5 lab × ayda $20K × 12 ay, %2,5 ücret"],
        ].map(([k, big, sub], i) => (
          <div key={k} className={`rounded-[1.5rem] px-5 py-4 ${i === 2 ? "bg-flame text-white" : "bg-paper"}`}>
            <div className={`font-mono text-[13px] uppercase tracking-[0.15em] ${i === 2 ? "text-white/75" : "text-ink/45"}`}>{k}</div>
            <div className="text-[26px] font-semibold leading-tight">{big}</div>
            <div className={`text-[16px] leading-snug ${i === 2 ? "text-white/90" : "text-ink/60"}`}>{sub}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[
          ["Scale AI · Outlier", "~$29 milyar", "Meta %49 hisse için ~$14,3B ödedi (Haziran 2025). Outlier uzmanlara $500M+ ödedi."],
          ["Mercor", "$20 milyar", "Series D, Kasım 2026. Yıllık brüt gelir ~$2B (Haziran 2026)."],
          ["Surge AI", "~$1,2 milyar gelir", "2024 geliri, dış yatırım almadan. ~$25B değerleme görüşmesi (kapanmadı)."],
          ["Diğerleri", "micro1 · Turing · Handshake", "micro1 ~$4B, Turing $2,2B değerleme; Handshake ~$1,1B yıllık brüt gelir."],
        ].map(([k, big, sub]) => (
          <div key={k} className="rounded-[1.5rem] bg-paper px-5 py-4">
            <div className="eyebrow mb-1">{k}</div>
            <div className="text-[26px] font-semibold leading-tight">{big}</div>
            <div className="mt-1 text-[15px] leading-snug text-ink/60">{sub}</div>
          </div>
        ))}
      </div>
    </div>
    <div className="mt-2 text-[13px] text-ink/45">Özel şirket rakamları basın tahminidir; kaynaklar README §5.1’de.</div>
  </Frame>,

  // 03 Solution
  <Frame key="solution" n="03 · Çözüm" meta="Innovation & Originality · README §6">
    <div className="grid h-full grid-cols-[1.05fr_1fr] gap-12">
      <div className="space-y-7">
        <H1 className="!text-[64px]">
          KALIBRA: ödeme <span className="text-flame">kontratta</span>, kalite <span className="text-flame">stake’te</span>.
        </H1>
        <ul className="space-y-3 text-[20px]">
          {[
            "Şirket bütçeyi iş başlamadan USDC escrow’a kilitler.",
            "Uzman ücretsiz yetkinlik testini geçip stake eder; kontrol görevlerinde isabeti %80’in altına düşerse stake’i kesilir.",
            "Ödeme cevap başına ya da sunucu saatiyle sınırlanan aktif saat başına; türünü Kalibra AI seçer.",
            "Her ödeme onchain Merkle root; şirket tüm cevapları indirip doğrular, uzman USDC’yi kendisi claim eder.",
          ].map((t) => (
            <li key={t} className="flex gap-3">
              <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mint text-[15px] text-white">✓</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <div className="rounded-[1.5rem] bg-paper p-6">
          <div className="eyebrow mb-3">Görev ekranı</div>
          <div className="mb-3 rounded-xl bg-canvas p-4 text-[17px]">Antibiyotikler soğuk algınlığına iyi gelir mi?</div>
          <div className="grid grid-cols-2 gap-3 text-[15px]">
            <div className="rounded-xl border border-ink/10 bg-white p-3">
              <b>A</b> · Evet, kısa bir kür iyileşmeyi hızlandırır.
            </div>
            <div className="rounded-xl border-2 border-flame bg-white p-3">
              <b>B</b> · Hayır. Soğuk algınlığı virüs kaynaklıdır, antibiyotik bakteriye etki eder.
            </div>
          </div>
        </div>
        <div className="flex-1 rounded-[1.5rem] bg-ink p-6 font-mono text-[15px] leading-relaxed text-paper">
          <div className="text-paper/50">{"// epoch 1 · ORCID’li proje · Fuji"}</div>
          <div>
            stake(4, 2 USDC) <span className="text-mint">✓</span>
          </div>
          <div>
            postRoot(4, root, 5 USDC) <span className="text-mint">✓</span>
          </div>
          <div>
            claim(4, 5 USDC, proof) <span className="text-mint">✓</span>
          </div>
          <div className="mt-2 text-paper/50">tx 0x5d3e9d7a…863a · Snowtrace</div>
        </div>
      </div>
    </div>
  </Frame>,

  // 04 Before / after
  <Frame key="before" n="04 · Öncesi / Sonrası" meta="Market Need & Problem · README §5–6">
    <H1 className="!text-[60px]">
      <span className="text-flame">KALIBRA</span> ile ne değişiyor
    </H1>
    <div className="mt-auto grid grid-cols-[1fr_auto_1fr] items-center gap-4">
      <div className="rounded-[1.5rem] bg-paper px-7 py-5">
        <div className="eyebrow mb-1">Bugün</div>
        <div className="mb-2 text-[26px] font-semibold">Kapalı etiketleme platformu</div>
        <Row k="Ödeme" v="Platformun takviminde, iç hesapla" />
        <Row k="Hesap" v="Tek işaretle dondurulabilir" />
        <Row k="Kalite" v="Bot ve özensiz cevap veriye karışır" />
      </div>
      <div className="text-[40px] text-ink/40">→</div>
      <div className="rounded-[1.5rem] bg-ink px-7 py-5 text-paper">
        <div className="mb-1 text-xs font-medium uppercase tracking-[0.18em] text-paper/50">KALIBRA ile</div>
        <div className="mb-2 text-[26px] font-semibold text-flame">Escrow + stake + Merkle claim</div>
        <Row dark k="Ödeme" v="Bütçe önceden kilitli; itiraz süresinden sonra claim" />
        <Row dark k="Hesap" v="Cüzdan senin; kimse kazancı donduramaz" />
        <Row dark k="Kalite" v="Gizli kontrol görevi + kanıtlı stake kesintisi" />
      </div>
    </div>
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-6 rounded-[1.5rem] border-2 border-flame bg-flame/10 px-7 py-4">
      <div className="text-[26px] font-semibold leading-tight">
        Başkasının parasıyla hile kolay.
        <br />
        <span className="text-flame">Kendi parası ortadayken değil.</span>
      </div>
      <div className="text-[16px] leading-snug text-ink/75">
        Bugün hileci banlanır, yeni hesapla döner; kaybı yok. Kalibra’da uzman kendi USDC’sini stake eder. Gizli kontrol görevinde hile yaparsa stake’i kesilir ve bütçeye döner. Kanıt, cevaplarına attığı imza: gönderim başına tek imza, gas ödemeden.
      </div>
    </div>
  </Frame>,

  // 05 Competitors
  <Frame key="rivals" n="05 · Rakipler" meta="Market Need & Problem · README §5.1">
    <H1 className="!text-[72px]">
      Pazar büyük, <span className="text-violet">güven katmanı merkezi</span>
    </H1>
    <div className="mt-auto overflow-hidden rounded-[1.5rem] bg-paper text-[18px]">
      <div className="grid grid-cols-[200px_1fr_1fr_1fr_1.15fr] bg-ink font-mono text-[13px] uppercase tracking-[0.12em] text-paper/70">
        {["", "OUTLIER (SCALE)", "MERCOR", "SURGE AI", "KALIBRA"].map((h, i) => (
          <div key={i} className={`px-4 py-3 ${i === 4 ? "bg-flame text-white" : ""}`}>{h}</div>
        ))}
      </div>
      {[
        ["Ödeme garantisi", "Platform taahhüdü", "Platform taahhüdü", "Platform taahhüdü", "Bütçe escrow kontratında"],
        ["Aracı payı", "Açıklanmıyor", "~%30–40 (tahmin)", "Açıklanmıyor", "%2,5"],
        ["Hileye karşı", "Hesap kapatma", "Hesap kapatma", "Hesap kapatma", "Zincirde kanıtlı stake kesintisi"],
        ["Kazanç kaydı", "Kapalı, iç hesap", "Kapalı, iç hesap", "Kapalı, iç hesap", "Onchain Merkle root"],
        ["Ödeme rayı", "Geleneksel aracılar", "Geleneksel aracılar", "Geleneksel aracılar", "USDC, saniyeler içinde"],
      ].map((r) => (
        <div key={r[0]} className="grid grid-cols-[200px_1fr_1fr_1fr_1.15fr] border-t border-ink/10">
          {r.map((c, i) => (
            <div
              key={i}
              className={`px-4 py-3 ${i === 0 ? "font-mono text-[13px] uppercase tracking-[0.12em] text-ink/45" : i === 4 ? "bg-flame/10 font-semibold" : "text-ink/70"}`}
            >
              {c}
            </div>
          ))}
        </div>
      ))}
    </div>
    <div className="mt-3 text-[14px] text-ink/45">Mercor payı: yükleniciler brüt gelirin ~%60–70’ini alır (basın tahmini). Kalibra bu şirketlerin müşterisi olan lab’lara aynı işi açık bir rayla sunar.</div>
  </Frame>,

  // 06 Why Avalanche
  <Frame key="avax" n="06 · Neden Avalanche" meta="Avalanche Integration · README §2–3">
    <H1 className="!text-[84px]">
      Avalanche ürünün <span className="text-flame">kalbinde</span>
    </H1>
    <div className="mt-auto grid grid-cols-[1fr_1.05fr] gap-10">
      <div className="space-y-6 text-[21px] leading-snug">
        <div>
          <div className="eyebrow mb-2">Avalanche bu üründe ne yapıyor</div>
          Escrow, stake, kesinti ve claim: her değer transferi zincirde. C-Chain’de Circle USDC ile, kendi L1’imizde aynı kontratla. Hızlı
          kesinlik sayesinde uzman aynı dakikada stake edip işe başlar.
        </div>
        <div>
          <div className="eyebrow mb-2">Neden kendi L1’imiz</div>
          C-Chain’de yeni uzman ilk iş AVAX almak zorunda. Kalibra L1’de gas token KALI bizim: Native Minter ile basıp faucet’ten dağıtıyoruz,
          uzman hiçbir şey satın almadan kazanır. Circle USDC ICTT ile C-Chain’den gelecek.
        </div>
      </div>
      <div className="rounded-[1.5rem] bg-paper p-7">
        <div className="eyebrow mb-2">ONCHAIN kanıt</div>
        <Row k="C-Chain" v="Fuji · 43113 · Circle USDC" />
        <Row k="Contract" v={<span className="font-mono text-[17px]">KalibraPool · 0xf152…dBB6</span>} />
        <Row k="Kendi L1" v="Kalibra L1 · 288960 · gas KALI" />
        <Row k="L1’de akış" v="stake → postRoot → claim canlı" />
        <Row k="ICM / ICTT" v="Home + Remote kurulu; relayer bekliyor" />
      </div>
    </div>
  </Frame>,

  // 07 Architecture
  <Frame key="arch" n="07 · Teknik mimari" meta="Technical Execution & Security · README §8">
    <H1 className="!text-[84px]">Teknik mimari</H1>
    <div className="mt-auto grid grid-cols-[1fr_auto_1.2fr_auto_1.25fr] items-center gap-4">
      <div className="space-y-2.5 rounded-[1.5rem] bg-paper p-5">
        <div className="mb-1 text-[22px] font-semibold">İstemci</div>
        <Chip>Next.js 16 · Cloudflare Workers</Chip>
        <Chip>wagmi · viem</Chip>
        <Chip>Tarayıcıda redaksiyon</Chip>
        <Chip>Cevap imzası: gönderim başına 1, gas yok</Chip>
      </div>
      <div className="text-[28px] text-ink/40">⇄</div>
      <div className="space-y-2.5 rounded-[1.5rem] bg-paper p-5">
        <div className="mb-1 text-[22px] font-semibold">Offchain</div>
        <Chip>API + D1 (görev, cevap)</Chip>
        <Chip>Settlement: puanlama, Merkle</Chip>
        <Chip>Kalibra AI · MCP sunucusu</Chip>
        <Chip>GitHub · ORCID OAuth</Chip>
      </div>
      <div className="text-[28px] text-ink/40">⇄</div>
      <div className="space-y-2.5 rounded-[1.5rem] bg-ink p-5 text-paper">
        <div className="mb-1 text-[22px] font-semibold">
          Avalanche <span className="text-flame">Fuji + Kalibra L1</span>
        </div>
        <div className="font-mono text-[12px] uppercase tracking-[0.15em] text-paper/50">Bizim contract</div>
        <Chip tone="flame">KalibraPool.sol</Chip>
        <div className="pt-1 font-mono text-[12px] uppercase tracking-[0.15em] text-paper/50">Entegrasyon</div>
        <Chip tone="violet">Circle USDC</Chip>
        <Chip tone="violet">ICM · ICTT</Chip>
      </div>
    </div>
    <div className="mt-6 rounded-full bg-paper px-6 py-3.5 text-[18px]">
      <b>Güvenlik:</b> kesinti kanıtla (uzmanın kendi imzası + şirketin gizli cevabı), veto <span className="text-flame">en fazla 2</span> ve ödemeyi iptal edemez · 35 Foundry testi
      ve uçtan uca script
    </div>
  </Frame>,

  // 08 Business model
  <Frame key="biz" n="08 · İş modeli" meta="Business Plan · README §6, §6.1">
    <H1 className="!text-[84px]">Kim öder, ne için, ne kadar</H1>
    <div className="mt-auto grid grid-cols-3 gap-4">
      {[
        ["Kim öder", "Şirketler", "Modelini uzman geri bildirimiyle eğiten AI ekipleri"],
        ["Ne için", "Proje bütçesi", "Escrow’a yatırılan her proje"],
        ["Ne kadar", "%2,5", "Yatırımda alınır (kontratta tavan %10). Uzman kazancının %100’ünü alır."],
      ].map(([k, big, sub], i) => (
        <div key={k} className={`space-y-3 rounded-[1.5rem] p-7 ${i === 2 ? "bg-flame text-white" : "bg-paper"}`}>
          <div className={`text-xs font-medium uppercase tracking-[0.18em] ${i === 2 ? "text-white/80" : "text-ink/50"}`}>{k}</div>
          <div className="display text-[64px] uppercase">{big}</div>
          <div className={`text-[19px] leading-snug ${i === 2 ? "text-white" : "text-ink/65"}`}>{sub}</div>
        </div>
      ))}
    </div>
    <div className="mt-6 text-[20px]">
      <b>İlk 12 ay hedefi:</b> 5 lab × ayda $20K bütçe × 12 ay = $1,2M → %2,5 ile ~$30K gelir. <b>Sonra:</b> biten veri setlerini AI ajanlarına istek başına satmak, katkı veren uzmanlara pay. <b>Sonraki adım:</b> bir AI lab ve 20 uzmanla
      pilot.
    </div>
  </Frame>,

  // 09 Go to market and unit economics
  <Frame key="gtm" n="09 · Pazara giriş" meta="Business Plan · README §6.1">
    <H1 className="!text-[84px]">
      Önce uzman, sonra <span className="text-flame">lab</span>
    </H1>
    <div className="mt-auto grid grid-cols-[1.2fr_1fr] gap-8">
      <div className="space-y-4 text-[20px] leading-snug">
        {[
          ["1 · Uzmanlar", "Outlier ve Mercor’da çalışan uzman toplulukları (Discord, Reddit, Türk uzman grupları). Kurucu bu toplulukların içinde. Mesaj: geç ödeme yok, hesap kapatma yok, ödeme kontratta."],
          ["2 · Küçük AI ekipleri", "Scale’in asgari bütçesine yetmeyen startup’lar, açık kaynak model ekipleri ve üniversite labları (ORCID filtresi bunun için). Mesaj: asgari tutar yok, %2,5."],
          ["3 · Pilot", "Bir lab, 20 uzman, 4 hafta. Ölçülen: ödeme süresi, kontrol görevi başarısı, tekrar gelen uzman oranı."],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="eyebrow mb-1">{k}</div>
            {v}
          </div>
        ))}
      </div>
      <div className="rounded-[1.5rem] bg-paper p-7">
        <div className="eyebrow mb-2">Birim ekonomisi · $20K’lık proje</div>
        <Row k="Platform geliri" v="$500 (%2,5)" />
        <Row k="Zincir maliyeti" v="< $5 (root, slash, gas)" />
        <Row k="Altyapı" v="Cloudflare Workers + D1" />
        <Row k="Brüt marj" v="~%99 (varsayım)" />
        <Row k="Uzmana giden" v="Bütçenin %100’ü" />
      </div>
    </div>
  </Frame>,

  // 10 Team
  <Frame key="team" n="10 · Ekip" meta="Pitching & Presentation · README §14">
    <H1 className="!text-[84px]">Neden bu ekip?</H1>
    <div className="mt-auto grid grid-cols-[1fr_1.4fr] gap-6">
      <div className="flex items-center gap-6 rounded-[1.5rem] bg-paper p-7">
        <span className="halftone grid h-28 w-28 shrink-0 place-items-center rounded-full text-[40px] font-bold text-white">B</span>
        <div>
          <div className="text-[34px] font-semibold">Biar</div>
          <div className="font-mono text-[14px] uppercase tracking-[0.15em] text-ink/50">Tek kişi · contract, frontend, backend</div>
          <div className="mt-1 text-[18px] text-ink/65">github.com/justbiar</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 text-[19px]">
        <div className="col-span-2 rounded-[1.5rem] bg-flame p-5 text-white">
          <div className="mb-1 font-mono text-[13px] uppercase tracking-[0.15em] text-white/75">Pazarın içinden</div>
          Outlier gibi AI eğitim platformlarında uzman olarak çalışıyorum ve düzenli gelirimi buradan elde ediyorum. Kalibra’nın çözdüğü sorunları her gün yaşıyorum.
        </div>
        {[
          ["Bu hafta", "Kontrat, 30 test, canlı site, demo"],
          ["Doğrulama", "GitHub ve ORCID OAuth, canlıda"],
          ["AI", "Kalibra AI asistanı ve MCP sunucusu"],
          ["Hackathondan sonra", "Tasarım ortağı bir AI lab ile pilot"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-[1.5rem] bg-paper p-5">
            <div className="eyebrow mb-1">{k}</div>
            {v}
          </div>
        ))}
      </div>
    </div>
  </Frame>,

  // 10 Live demo
  <Frame key="demo" n="11 · Canlı demo" meta="Canlı demo · Fuji">
    <H1 className="!text-[120px]">
      Şimdi <span className="text-flame">canlı demo</span>
    </H1>
    <div className="mt-4 font-mono text-[26px] text-violet">kalibra-demo.selfbiar.workers.dev</div>
    <div className="mt-auto grid grid-cols-3 gap-4">
      {[
        ["1 · Kullanıcı aksiyonu", "Uzman 2 USDC stake eder, 5 görevi cevaplar"],
        ["2 · İşlem", "Settle: operatör Merkle root’u Fuji’ye yazar"],
        ["3 · Sonuç", "İtiraz süresinden sonra claim; Snowtrace’te tx, bakiyede +5 USDC"],
      ].map(([k, v]) => (
        <div key={k} className="rounded-[1.5rem] bg-paper p-6">
          <div className="mb-2 font-mono text-[13px] uppercase tracking-[0.15em] text-flame">{k}</div>
          <div className="text-[22px] leading-snug">{v}</div>
        </div>
      ))}
    </div>
    <div className="mt-4 inline-flex self-start rounded-full bg-paper px-5 py-2.5 text-[17px]">
      <b className="mr-1">Gerçek:</b> KalibraPool ve Fuji tx’leri · <b className="mx-1">Mock:</b> demo sitede Demo USDC ve simüle GitHub/ORCID
    </div>
  </Frame>,

  // Thanks
  <Frame key="thanks" dark>
    <div className="font-mono text-[15px] uppercase tracking-[0.2em] text-paper/50">Teşekkürler</div>
    <h1 className="display mt-4 text-[170px] uppercase">
      KALI<span className="text-flame">BRA</span>
    </h1>
    <p className="mt-2 max-w-[900px] text-[32px] leading-snug text-paper/85">
      AI’ı eğitenler, emeğinin karşılığını kontrattan alsın.
    </p>
    <div className="mt-auto grid grid-cols-4 gap-3">
      {[
        ["GITHUB", "github.com/justbiar/kalibra"],
        ["Canlı site", "kalibra.selfbiar.workers.dev"],
        ["Demo (cüzdansız)", "kalibra-demo.selfbiar.workers.dev"],
        ["CONTRACT · FUJI", "0xf152…dBB6"],
      ].map(([k, v]) => (
        <div key={k} className="rounded-[1.25rem] bg-paper/10 p-5">
          <div className="mb-1 font-mono text-[12px] uppercase tracking-[0.15em] text-paper/50">{k}</div>
          <div className="break-all text-[16px]">{v}</div>
        </div>
      ))}
    </div>
  </Frame>,
];

export function Deck({ all }: { all: boolean }) {
  const [i, setI] = useState(0);
  const [scale, setScale] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const go = useCallback((d: number) => setI((x) => Math.min(SLIDES.length - 1, Math.max(0, x + d))), []);

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " "].includes(e.key)) go(1);
      else if (["ArrowLeft", "PageUp"].includes(e.key)) go(-1);
      else if (e.key === "Home") setI(0);
      else if (e.key === "End") setI(SLIDES.length - 1);
      else if (e.key.toLowerCase() === "f") void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen());
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  if (all) {
    return (
      <div lang="tr" className="flex flex-col items-center gap-6 bg-ink py-6 print:gap-0 print:bg-transparent print:py-0">
        {SLIDES.map((s, k) => (
          <div key={k} style={{ width: W, height: H }} className="shrink-0 overflow-hidden print:break-after-page">
            {s}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div ref={box} lang="tr" className="fixed inset-0 grid select-none place-items-center overflow-hidden bg-ink">
      <div
        style={{ width: W, height: H, transform: `scale(${scale})` }}
        className="shrink-0 overflow-hidden"
        onClick={(e) => go(e.clientX > window.innerWidth / 3 ? 1 : -1)}
      >
        {SLIDES[i]}
      </div>
      <div className="fixed right-4 top-3 flex items-center gap-3 rounded-full bg-ink/70 px-2 font-mono text-xs text-white/70">
        <button aria-label="Previous slide" className="rounded-full px-2 py-1 hover:bg-white/10" onClick={() => go(-1)}>
          ←
        </button>
        {i + 1} / {SLIDES.length}
        <button aria-label="Next slide" className="rounded-full px-2 py-1 hover:bg-white/10" onClick={() => go(1)}>
          →
        </button>
      </div>
    </div>
  );
}
