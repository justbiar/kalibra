# Kalibra: Proje Brief'i (Agent Handoff)

> Bu dosya, Claude ile yapılan planlama konuşmasının özetidir. Kodlama ajanına (Claude Code / Desktop) ilk mesaj olarak verilebilir.
> **İlk iş:** `https://hackathon.4visiontalks.com/HACKATHON.md` dosyasını oku ve şablon reponun README formatına uy.

---

## 0. Durum Özeti

- **Geliştirici:** Biar (justbiar), **solo** katılım.
- **Hackathon:** 4Vision x Team1 Türkiye Avalanche DeFi Hackathon.
- **Repo:** `https://github.com/justbiar/kalibra` (private açılacak, şablon dosyaları geçmişsiz tek "init" commit'i ile).
- **Pre-hackathon formu:** Dolduruldu ve kaydedildi (4 Aralık 16:35). Track: Payments & Stablecoin Finance.
- **Teslim (2. adım):** 5 Aralık Cumartesi **16:30**'a kadar takım sayfasından. Proje adı, tek cümle tanım, açıklama, GitHub linki, demo videosu linki, canlı demo linki.

## 1. Hackathon Kuralları (kritik)

- Kickoff 2 Aralık. **Repodaki en eski commit ve bütün kontrat deploy'ları kickoff sonrası olmalı** (kontrol ediliyor).
- Şablon kullanımı zorunlu: `https://github.com/Zireaelst/defi-hackathon-template`. Fork şart değil, şablon yapısına (README bölümleri, `hackathon.json`, `scripts/check-submission.mjs`) uymak yeterli.
- **Fuji testnet** yeterli. Kontratlar deploy edilmiş ve **Snowtrace'te doğrulanmış** olmalı.
- **Canlı demo şart:** Vercel gibi bir yerde yayında, kontratlarla gerçekten çalışan frontend. Localhost veya geçici tünel kabul edilmiyor.
- Mock kullanılabilir ama **hem README'de hem arayüzde etiketlenmeli**.
- AI kullanımı serbest, README'de hangi aracın ne için kullanıldığı yazılmalı.
- Repo **teslimden sonra sonuçlar açıklanana kadar PUBLIC** olmalı. Teslimden önce visibility'yi public yap!
- Teslimden önce repo kökünde `node scripts/check-submission.mjs` çalıştır (README, hackathon.json, commit geçmişi, onchain kontratları kontrol ediyor).
- Demo videosu **en fazla 2,5 dakika**, linki bilen herkes izleyebilmeli. Jüri videoyu izleyip 2 dakika soru soruyor.
- Teslimde hata olursa ikinci kez gönderme, Telegram grubuna yaz.
- Kickoff sunumundaki vurgu: "DeFi ürünün kalbinde olmalı. Çıkarınca ürün çalışmıyorsa doğru yoldasınız. Değer onchain hareket etmeli."

### Puanlama (100)
| Kriter | % |
|---|---|
| Technical Execution & Security | 25 |
| Market Need & Problem | 20 |
| Avalanche Integration | 20 |
| Business Plan & Commercial Viability | 10 |
| UI/UX & Branding | 10 |
| Pitching & Presentation | 10 |
| Innovation & Originality | 5 |
| Kendi L1 (bonus) | +5 (demo'da L1'de gerçek işlem + RPC/explorer doğrulama + "neden C-Chain değil" gerekçesi; biri eksikse yok) |

Eşitlikte önce Technical Execution & Security, sonra Market Need bakılıyor. **Kararımız: L1 bonusunu atlıyoruz.** Solo ve 24 saatte zaman tuzağı, "neden C-Chain değil" gerekçemiz de zayıf.

### Takvim (Cumartesi 5 Aralık, Arkhaus İstanbul, Terrace Fulya Center 2, Kat 18)
- 11:00 açılış, 11:45 geliştirme ve mentor session'ları
- **16:30 teslim kapanış**
- 16:30–18:00 jüri değerlendirmesi (sunum PDF'inde 18:30 yazıyor, gruptaki mesaj 18:00 diyor, grup daha güncel)
- Akşam 4Vision Live sahnesinde kazananlar

### Kaynaklar
- Site: https://hackathon.4visiontalks.com
- HACKATHON.md: https://hackathon.4visiontalks.com/HACKATHON.md
- Track prompt'ları: https://hackathon.4visiontalks.com/prompts/
- Network/RPC: https://hackathon.4visiontalks.com/#network
- Faucet: https://build.avax.network/console/primary-network/faucet
- Fuji test DEX (Uniswap v2/v3/v4): https://hackathon.4visiontalks.com/test
- Avalanche docs: https://build.avax.network/docs
- Avalanche MCP: `claude mcp add avalanche-mcp --transport http https://build.avax.network/api/mcp` (şablonda hazır geliyor)
- Fuji: Chain ID `43113`, RPC `https://api.avax-test.network/ext/bc/C/rpc`, explorer `testnet.snowtrace.io`

---

## 2. Proje: Kalibra

**Tek cümle:** Uzmanların stake ederek katıldığı, ödemelerin Avalanche üzerinde USDC ile yapıldığı merkeziyetsiz AI veri etiketleme / RLHF piyasası.

**Problem:** Scale AI, Outlier, Mercor gibi merkezi platformlarda uzmanlar için ödemeler gecikmeli ve şeffaf değil, hesaplar zaman zaman açıklamasız askıya alınabiliyor, global çalışanlar PayPal/banka erişimine bağımlı. Şirketler için ise bot ve düşük kaliteli etiketleme veri kalitesini düşürüyor, kalite kontrolü pahalı.

**Çözüm:** Önceden kilitlenmiş bütçe ile ödeme garantisi (escrow), kaliteye ekonomik teşvik (stake/slash) ve herkesin doğrulayabildiği, düşük maliyetli onchain dağıtım (kümülatif Merkle claim).

### Planlama sırasında alınan kararlar
1. **Pasif "ham veri" katmanı ÇIKARILDI.** Kullanıcının ChatGPT/Claude/Cursor trafiğini proxy ile yakalamak (a) sağlayıcıların ToS'unu ihlal ediyor (rakip model eğitimi yasağı), (b) şirket kodunun/sırlarının sızma riskini taşıyor, (c) local proxy canlı demoda kabul edilmiyor. Odak **uzman feedback / RLHF**.
2. **Redaction tarayıcıya taşındı.** Veri sağlayıcı (şirket) görev verisini yüklerken regex + Shannon entropy filtresi **istemci tarafında** çalışıyor (`sk-...`, `ghp_...`, `AKIA...`, JWT, e-posta, telefon, IBAN → `[REDACTED]`). LLM tabanlı filtre yok. Demoda canlı gösterilecek ("vay" anı).
3. **Anti-cheat ekonomik:** Stake + honeypot (cevabı bilinen altın standart görevler) + slash. Mouse/keyboard/visibility takibi sadece yardımcı sinyal (aktif süre sayacı).
4. **Merkle merkezileşme cevabı:** Zaman kilidi (challenge window) + şirket vetosu + leaf listesinin yayınlanması (herkes root'u yeniden hesaplayabilir). Faz 2: multisig / optimistic oracle.
5. **Avalanche entegrasyonu:**
   - USDC (Fuji) ile tüm ödemeler. **Kesin.**
   - **x402:** Tamamlanan veri setine AI ajanlarının istek başına USDC ile erişimi, gelirin katkı verenlere royalty olarak dağıtılması. Biar'ın uzmanlık alanı. **Kodlamadan önce x402'nin Avalanche Fuji desteğini dokümandan doğrula** (Avalanche MCP / x402 docs).
   - **eERC (Encrypted ERC-20):** Uzman kazançlarının gizli olması. Solo 24 saatte riskli, **pitch'te Faz 2 yol haritası** olarak anlatılacak.
   - L1: Yok (bkz. yukarı).
   - Uniswap/DEX: Projeye zorla sokulmayacak.
6. **Uzmanlık doğrulama:** MVP'de **GitHub OAuth** (gerçek). `.edu` + ORCID ve zkTLS yol haritası (gerekirse arayüzde "mock/yakında" olarak etiketlenir).

---

## 3. Mimari

```
[Şirket - Next.js]                   [Uzman - Next.js]
  Havuz aç, USDC yatır                 GitHub OAuth → wallet bağla
  Görev verisi yükle                   Stake et → havuza katıl
  (tarayıcıda redaction)               Görevleri değerlendir (aktiflik sayacı)
       │                                    │
       ▼                                    ▼
[Backend - Next.js API routes + basit DB (Vercel KV / Supabase / Postgres)]
  - görevler, cevaplar, honeypot kontrolü
  - epoch sonunda hak ediş hesabı → kümülatif Merkle tree
  - leaf listesini JSON olarak yayınla
  - (opsiyonel) x402 korumalı /api/dataset endpoint
       │ postRoot()
       ▼
[Avalanche Fuji C-Chain - Solidity]
  KalibraPool / Escrow  ← USDC deposit (şirket)
  Stake + slash         ← USDC stake (uzman)
  MerkleDistributor     → claim() (uzman), vetoRoot() (şirket)
```

### Akış
1. **Şirket** `createPool(rateParams, honeypotHash, budget)` ile havuz açar, USDC'yi escrow'a kilitler.
2. **Uzman** GitHub ile doğrulanır, cüzdan bağlar, `stake(poolId, amount)` ile havuza katılır.
3. **Uzman** panelde görevleri değerlendirir. Bazı görevler gizli honeypot.
4. **Backend** epoch sonunda hak edişleri hesaplar, kümülatif Merkle root'u `postRoot(poolId, root)` ile yazar. Honeypot'u geçemeyenler için `slash(poolId, account, amount)` (kesilen stake havuza/şirkete döner).
5. **Challenge window** boyunca (demo: ~2 dk, gerçek: 24 sa) şirket `vetoRoot()` yapabilir.
6. **Uzman** `claim(poolId, cumulativeAmount, proof)` ile `cumulativeAmount - claimed[account]` kadar USDC çeker.
7. **(Opsiyonel)** Veri seti x402 ile satılır, gelir havuza eklenir ve sonraki epoch'ta royalty olarak dağılır.
8. **Platform komisyonu:** Havuzdan %X (business model).

### Kontrat notları (güvenlik %25!)
- OpenZeppelin: `MerkleProof`, `SafeERC20`, `ReentrancyGuard`, `Ownable`/`AccessControl` (operator rolü).
- Kümülatif leaf: `keccak256(bytes.concat(keccak256(abi.encode(account, cumulativeAmount))))` (double hash, OZ önerisi). Pool bazlı ayrım için leaf'e `poolId` veya kontrat başına pool.
- Checks-effects-interactions. Claim toplamı havuz bakiyesini aşamaz. Root yayın zamanı + challenge süresi kontrolü. Veto sonrası eski root'a geri dönüş.
- Kapsamlı **Foundry testleri** (claim, çift claim, yanlış proof, challenge window, veto, slash, yetkisiz çağrılar, fuzz).
- Fuji'ye deploy + Snowtrace'te verify. Adresler README ve `hackathon.json`'a.

---

## 4. Tech Stack

- **Kontrat:** Solidity, Foundry, OpenZeppelin
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, wagmi + viem (Fuji tanımlı geliyor), Core / MetaMask cüzdan
- **Backend:** Next.js API routes, `merkletreejs` veya `@openzeppelin/merkle-tree`, basit DB
- **Auth:** GitHub OAuth (NextAuth / Auth.js)
- **Ödeme:** USDC (Fuji). Circle test USDC faucet'ı veya mock ERC20 (mock ise etiketle)
- **Opsiyonel:** x402
- **Deploy:** Vercel

### Önerilen klasör yapısı (şablonla birleştirilecek, şablon önceliklidir)
```
kalibra/
├── contracts/          # Foundry
│   ├── src/            # KalibraPool.sol (escrow + stake + merkle claim)
│   ├── test/
│   └── script/         # Deploy.s.sol
├── app/ veya web/      # Next.js frontend + API routes
│   ├── app/company/    # havuz aç, veri yükle (redaction)
│   ├── app/expert/     # stake, görevler, claim
│   ├── app/api/        # tasks, answers, epoch/merkle, dataset(x402)
│   └── lib/redact.ts   # regex + entropy filtresi
├── README.md           # şablon formatında
└── hackathon.json
```

---

## 5. MVP Önceliği (kesilmesi gerekirse sondan kes)

1. **KalibraPool kontratı** (escrow + stake + kümülatif Merkle claim + veto + slash) + testler + Fuji deploy/verify
2. **Frontend akışları:** havuz açma (USDC deposit) → stake → claim, Vercel'de canlı
3. **Annotation paneli:** görev değerlendirme + honeypot + aktiflik sayacı + backend epoch/Merkle
4. **Tarayıcıda redaction** (canlı demo anı)
5. **GitHub OAuth** doğrulama
6. **x402** veri seti satışı + royalty (vakit kalırsa)

## 6. Zaman Planı

- **Cuma akşam:** Repo kurulumu → kontratlar → testler → Fuji deploy + verify
- **Cuma gece:** Next.js iskeleti, Vercel deploy, havuz/stake/claim akışları
- **Cumartesi sabah:** Annotation paneli, honeypot, redaction, GitHub OAuth, (x402)
- **Cumartesi en geç 14:00:** 2,5 dk demo videosu
- **14:00–16:30:** README (AI kullanımı bölümü dahil), `hackathon.json`, `check-submission.mjs`, **repo'yu public yap**, takım sayfasından teslim

## 7. Pitch Notları

- Biar AI eğitim/veri platformlarında (DataAnnotation, Mercor) kendisi de çalışıyor: problemi bizzat yaşıyor (founder-market fit).
- Demo anları: (1) API key yapıştır → tarayıcıda `[REDACTED]`, (2) honeypot'ta hile → stake slash, (3) Merkle root → challenge → claim ile USDC cüzdanda.
- Yol haritası: eERC ile gizli ödemeler, zkTLS ile diploma/uzmanlık kanıtı, multisig/optimistic oracle ile root yayını, kendi L1.
- Market: Avalanche'ta stablecoin hacmi ve RWA (kickoff sunumundaki Nansen Q2 2026 verileri) ödemeler için doğru zincir argümanı.

## 8. Açık Konular

- [ ] Repo: fork silindi mi, private `kalibra` şablon dosyalarıyla açıldı mı?
- [ ] HACKATHON.md okunup şablon formatı teyit edilecek.
- [ ] x402 Fuji desteği teyit edilecek.
- [ ] USDC: Circle Fuji test USDC mi, mock ERC20 mi?
- [ ] DB seçimi (Vercel KV / Supabase).
- [ ] Teslimden önce repo PUBLIC.
