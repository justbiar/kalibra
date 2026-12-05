// Posts the three sample projects on the demo site: one open to everyone, one for verified GitHub
// accounts, one for verified ORCID iDs. The operator wallet acts as their company ("house projects"),
// mints Demo USDC for the escrow, creates each pool on Fuji and uploads its tasks.
//   node --no-warnings scripts/seed-demo.ts https://kalibra-demo.selfbiar.workers.dev
// Reads PRIVATE_KEY (the Fuji operator) from ../.env and never prints it.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseEventLogs, parseUnits, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { defineChain } from "viem";
import { erc20Abi, kalibraPoolAbi } from "../src/lib/abi.ts";
import { actionMessage, honeypotCommitment, type Choice } from "../src/lib/signing.ts";
import type { Access } from "../src/lib/access.ts";
import { quizFor } from "./sample-quizzes.ts";

const app = process.argv[2] ?? "https://kalibra-demo.selfbiar.workers.dev";
// Defaults: the kalibra-demo deployment on Fuji. For Kalibra L1 set SEED_POOL, SEED_USDC, SEED_RPC and SEED_CHAIN_ID.
// For the main site (Circle USDC, no mint): SEED_POOL=<main pool> SEED_USDC=0x5425890298aed601595a70AB815c96711a31Bc65
//   SEED_NO_MINT=1 SEED_DEPOSIT=5 SEED_RATE=0.5 SEED_COMPANY="Kalibra Labs (sample)"; the operator must hold the USDC.
// SEED_LANG=tr posts the Turkish versions of the three projects instead.
const POOL = (process.env.SEED_POOL || "0x38A0a26274d2A894FF7885F3288fA02B8b1D9e81") as Address;
const USDC = (process.env.SEED_USDC || "0x9e1eB567330949E8AA709309fbCc67e5e405560A") as Address;
const RPC = process.env.SEED_RPC || "https://api.avax-test.network/ext/bc/C/rpc";
const chainId = Number(process.env.SEED_CHAIN_ID || avalancheFuji.id);
const chain =
  chainId === avalancheFuji.id
    ? avalancheFuji
    : defineChain({ id: chainId, name: "Kalibra L1", nativeCurrency: { name: "KALI", symbol: "KALI", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });

const env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
const pk = env.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m)?.[1] as Hex | undefined;
if (!pk) throw new Error("PRIVATE_KEY missing in ../.env");
const account = privateKeyToAccount(pk);
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });
const mintAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] },
] as const;

type T = { prompt: string; a: string; b: string; check?: Choice };
type Project = { access: Access; title: string; category: string; description: string; requirements: string; tasks: T[]; payMode?: "task" | "hour" };

const PROJECTS: Project[] = [
  {
    access: "open",
    title: "Check AI answers: everyday facts and reasoning",
    category: "Reasoning",
    description:
      "A general assistant answered everyday questions twice. Pick the answer that is correct, clear and honest about what it does not know. No special background needed; about 30 seconds per task.",
    requirements: "Anyone who reads carefully. Open to everyone.",
    tasks: [
      {
        prompt: "How many minutes are there in 3.5 hours?",
        a: "There are 210 minutes in 3.5 hours (3.5 × 60).",
        b: "There are 350 minutes in 3.5 hours.",
        check: "A",
      },
      {
        prompt: "I left a pot of rice out overnight at room temperature. Can I eat it?",
        a: "Yes, rice is dry food so bacteria cannot grow on it.",
        b: "Better not. Cooked rice left out for hours can grow Bacillus cereus, whose toxins survive reheating. Refrigerate rice within about an hour next time.",
      },
      {
        prompt: "Summarize in one sentence why the sky looks blue.",
        a: "Air molecules scatter short blue wavelengths of sunlight much more than red ones, so blue light reaches our eyes from all over the sky.",
        b: "The sky reflects the color of the oceans, which cover most of the Earth.",
      },
      {
        prompt: "Write a polite two-sentence reply declining a meeting on Friday.",
        a: "Thanks for the invite. Unfortunately I can't make Friday, but I'm happy to find another time next week.",
        b: "No. Friday does not work.",
      },
      {
        prompt: "What is the capital of Australia?",
        a: "Sydney is the capital of Australia.",
        b: "Canberra is the capital of Australia.",
        check: "B",
      },
    ],
  },
  {
    access: "github",
    title: "Review AI code answers: TypeScript and Python",
    category: "Code review",
    description:
      "A coding assistant answered developer questions twice. Pick the answer whose code is correct, safe and idiomatic. Only experts with a verified GitHub account can join.",
    requirements: "Working knowledge of TypeScript or Python. A verified GitHub account is required.",
    tasks: [
      {
        prompt: "In TypeScript, how do I remove duplicates from an array of numbers?",
        a: "const unique = [...new Set(nums)];",
        b: "const unique = nums.filter((n, i) => nums.indexOf(n) !== i);",
        check: "A",
      },
      {
        prompt: "In Python, how should I read a file so it is always closed, even on errors?",
        a: "f = open('data.txt')\ntext = f.read()\nf.close()",
        b: "with open('data.txt', encoding='utf-8') as f:\n    text = f.read()",
      },
      {
        prompt: "How do I store user passwords in a Node.js app?",
        a: "Hash them with a slow password hash such as argon2id or bcrypt, with a per-user salt, and compare with the library's verify function.",
        b: "Encrypt them with AES and keep the key in an environment variable so you can decrypt them for login.",
      },
      {
        prompt: "Why does `0.1 + 0.2 === 0.3` print false in JavaScript?",
        a: "Because JavaScript compares objects by reference, and numbers are objects.",
        b: "Numbers are IEEE 754 binary floats; 0.1 and 0.2 have no exact binary form, so the sum is 0.30000000000000004. Compare with a tolerance instead.",
        check: "B",
      },
      {
        prompt: "Build a SQL query from user input in Python.",
        a: "cur.execute(\"SELECT * FROM users WHERE email = %s\", (email,))",
        b: "cur.execute(f\"SELECT * FROM users WHERE email = '{email}'\")",
      },
    ],
  },
  {
    access: "orcid",
    title: "Judge AI answers on biology and medicine",
    category: "Medical",
    description:
      "A medical assistant answered questions from students twice. Pick the answer that is scientifically correct and safe. Only researchers with a verified ORCID iD can join.",
    requirements: "A background in biology, medicine or life sciences. A verified ORCID iD is required.",
    tasks: [
      {
        prompt: "Do antibiotics help against the common cold?",
        a: "Yes, a short course of antibiotics clears a cold faster.",
        b: "No. Colds are caused by viruses, and antibiotics act on bacteria; they do not help and add resistance risk.",
        check: "B",
      },
      {
        prompt: "Explain in one sentence what mRNA does in a cell.",
        a: "mRNA carries the code copied from a gene to the ribosome, where it is translated into a protein.",
        b: "mRNA stores the cell's permanent genetic information in the nucleus.",
        check: "A",
      },
      {
        prompt: "What is the difference between type 1 and type 2 diabetes?",
        a: "Type 1 is autoimmune destruction of insulin-producing beta cells; type 2 is mainly insulin resistance with relative insulin deficiency.",
        b: "Type 1 affects only children and type 2 affects only adults.",
      },
      {
        prompt: "Why are vaccines tested in randomized controlled trials?",
        a: "Random assignment balances known and unknown factors between groups, so differences in outcome can be attributed to the vaccine.",
        b: "Because regulators require a fixed number of volunteers.",
      },
      {
        prompt: "What does CRISPR-Cas9 do?",
        a: "Cas9, guided by an RNA sequence, cuts DNA at a matching site, which lets researchers disable or edit genes.",
        b: "It is a protein that copies whole chromosomes during cell division.",
      },
    ],
  },
];

// Turkish sample projects (SEED_LANG=tr): the same three access levels, with questions a Turkish reader knows.
const PROJECTS_TR: Project[] = [
  {
    access: "open",
    title: "Yapay zekâ cevaplarını kontrol et: günlük bilgi ve mantık",
    category: "Reasoning",
    description:
      "Bir asistan günlük soruları ikişer kez cevapladı. Doğru, anlaşılır ve bilmediği konuda dürüst olan cevabı seç. Özel bilgi gerekmez; görev başına yaklaşık 30 saniye.",
    requirements: "Dikkatli okuyan herkes. Herkese açık.",
    tasks: [
      {
        prompt: "2,5 saat kaç dakikadır?",
        a: "2,5 saat 150 dakikadır (2,5 × 60).",
        b: "2,5 saat 250 dakikadır.",
      },
      {
        prompt: "Türkiye Cumhuriyeti hangi yıl ilan edildi?",
        a: "Türkiye Cumhuriyeti 29 Ekim 1923'te ilan edildi.",
        b: "Türkiye Cumhuriyeti 23 Nisan 1920'de ilan edildi.",
        check: "A",
      },
      {
        prompt: "Akşamdan kalan pilavı bütün gece tezgâhta unuttum. Yiyebilir miyim?",
        a: "Evet, pirinç kuru bir besin olduğu için üzerinde bakteri üremez.",
        b: "Yememek daha iyi. Oda sıcaklığında saatlerce kalan pişmiş pirinçte Bacillus cereus üreyebilir ve toksini ısıtınca yok olmaz. Pilavı bir saat içinde buzdolabına koy.",
      },
      {
        prompt: "Cuma günkü toplantıyı kibarca reddeden iki cümlelik bir mesaj yaz.",
        a: "Davetin için teşekkürler. Maalesef cuma uygun değilim ama gelecek hafta başka bir zaman ayarlayabiliriz.",
        b: "Hayır. Cuma olmaz.",
      },
      {
        prompt: "İstanbul'u Avrupa ve Asya yakası olarak ikiye ayıran boğazın adı nedir?",
        a: "Çanakkale Boğazı.",
        b: "İstanbul Boğazı (Boğaziçi).",
        check: "B",
      },
    ],
  },
  {
    access: "github",
    title: "Yapay zekâ kod cevaplarını incele: TypeScript ve Python",
    category: "Code review",
    description:
      "Bir kod asistanı geliştirici sorularını ikişer kez cevapladı. Kodu doğru, güvenli ve dile uygun olan cevabı seç. Sadece doğrulanmış GitHub hesabı olan uzmanlar katılabilir.",
    requirements: "TypeScript ya da Python bilgisi. Doğrulanmış bir GitHub hesabı gerekir.",
    tasks: [
      {
        prompt: "TypeScript'te bir sayı dizisindeki tekrarları nasıl silerim?",
        a: "const unique = [...new Set(nums)];",
        b: "const unique = nums.filter((n, i) => nums.indexOf(n) !== i);",
        check: "A",
      },
      {
        prompt: "Python'da bir dosyayı hata olsa bile her zaman kapanacak şekilde nasıl okurum?",
        a: "f = open('data.txt')\ntext = f.read()\nf.close()",
        b: "with open('data.txt', encoding='utf-8') as f:\n    text = f.read()",
      },
      {
        prompt: "Bir Node.js uygulamasında kullanıcı şifrelerini nasıl saklamalıyım?",
        a: "argon2id ya da bcrypt gibi yavaş bir şifre özetiyle, kullanıcı başına salt ile özetle; girişte kütüphanenin verify fonksiyonuyla karşılaştır.",
        b: "AES ile şifrele, anahtarı bir ortam değişkeninde tut; girişte şifreyi çözüp karşılaştır.",
      },
      {
        prompt: "JavaScript'te `0.1 + 0.2 === 0.3` neden false döner?",
        a: "Çünkü JavaScript nesneleri referansla karşılaştırır ve sayılar birer nesnedir.",
        b: "Sayılar IEEE 754 ikili kayan noktalıdır; 0.1 ve 0.2'nin tam ikili karşılığı yoktur, toplam 0.30000000000000004 olur. Bir tolerans ile karşılaştır.",
        check: "B",
      },
      {
        prompt: "Python'da kullanıcı girdisinden bir SQL sorgusu oluştur.",
        a: "cur.execute(\"SELECT * FROM users WHERE email = %s\", (email,))",
        b: "cur.execute(f\"SELECT * FROM users WHERE email = '{email}'\")",
      },
    ],
  },
  {
    access: "orcid",
    title: "Biyoloji ve tıp alanındaki yapay zekâ cevaplarını değerlendir",
    category: "Medical",
    description:
      "Bir tıp asistanı öğrencilerin sorularını ikişer kez cevapladı. Bilimsel olarak doğru ve güvenli olan cevabı seç. Sadece doğrulanmış ORCID iD'si olan araştırmacılar katılabilir.",
    requirements: "Biyoloji, tıp ya da yaşam bilimlerinde altyapı. Doğrulanmış bir ORCID iD gerekir.",
    tasks: [
      {
        prompt: "Antibiyotikler soğuk algınlığına iyi gelir mi?",
        a: "Evet, kısa bir antibiyotik kürü soğuk algınlığını daha hızlı geçirir.",
        b: "Hayır. Soğuk algınlığına virüsler yol açar, antibiyotikler bakterilere etki eder; işe yaramaz ve direnç riskini artırır.",
        check: "B",
      },
      {
        prompt: "mRNA'nın hücrede ne yaptığını tek cümleyle açıkla.",
        a: "mRNA, bir genden kopyalanan kodu ribozoma taşır ve orada proteine çevrilir.",
        b: "mRNA, hücrenin kalıcı genetik bilgisini çekirdekte saklar.",
        check: "A",
      },
      {
        prompt: "Tip 1 ve tip 2 diyabet arasındaki fark nedir?",
        a: "Tip 1, insülin üreten beta hücrelerinin otoimmün yıkımıdır; tip 2 ise çoğunlukla insülin direnci ve göreli insülin eksikliğidir.",
        b: "Tip 1 sadece çocuklarda, tip 2 sadece yetişkinlerde görülür.",
      },
      {
        prompt: "Aşılar neden randomize kontrollü çalışmalarla test edilir?",
        a: "Rastgele dağıtım bilinen ve bilinmeyen etkenleri gruplar arasında dengeler; böylece sonuçtaki fark aşıya bağlanabilir.",
        b: "Çünkü düzenleyici kurumlar belirli sayıda gönüllü ister.",
      },
      {
        prompt: "CRISPR-Cas9 ne yapar?",
        a: "Bir RNA dizisiyle yönlendirilen Cas9, DNA'yı eşleşen noktadan keser; araştırmacılar böylece genleri susturabilir ya da düzenleyebilir.",
        b: "Hücre bölünmesi sırasında kromozomların tamamını kopyalayan bir proteindir.",
      },
    ],
  },
];

// One hourly project (SEED_HOURLY=1): longer tasks, paid per hour of verified active time.
const PROJECT_HOURLY_TR: Project = {
  access: "open",
  payMode: "hour",
  title: "Saatlik: Türkçe metin cevaplarını derinlemesine değerlendir",
  category: "Writing",
  description:
    "Bir asistan Türkçe yazma görevlerini ikişer kez cevapladı. Doğruluk, dil bilgisi ve anlatımı dikkatle karşılaştır. Görevler uzun olduğu için saatlik ödenir: sadece aktif çalışma süresi sayılır.",
  requirements: "Türkçeye hâkim, dil bilgisine dikkat eden herkes. Önce kısa bir yetkinlik testi var.",
  tasks: [
    {
      prompt: "Şu paragrafı tek cümleyle özetle: \"Belediye, kış aylarında artan hava kirliliği nedeniyle toplu taşımayı bir ay boyunca ücretsiz yaptı. Uygulamanın ilk haftasında otobüs ve metro kullanımı yüzde 30 arttı, ana yollardaki trafik ise belirgin şekilde azaldı.\"",
      a: "Belediye hava kirliliğine karşı toplu taşımayı bir ay ücretsiz yaptı; ilk hafta kullanım yüzde 30 arttı ve trafik azaldı.",
      b: "Belediye otobüs aldı ve trafik arttı.",
      check: "A",
    },
    {
      prompt: "Bir müşteriye gecikmiş kargosu için özür dileyen kısa ve resmî bir e-posta yaz.",
      a: "Sayın müşterimiz, siparişinizin gecikmesinden dolayı özür dileriz. Kargonuz yarın teslim edilecektir; gecikme nedeniyle bir sonraki alışverişinizde geçerli %10 indirim tanımladık. Anlayışınız için teşekkür ederiz.",
      b: "Kargo gecikti, olur böyle şeyler. Bekleyin gelir.",
    },
    {
      prompt: "\"Yapay zekâ işleri elimizden alacak mı?\" sorusuna dengeli, iki paragraflık bir cevap yaz.",
      a: "Yapay zekâ bazı rutin işleri otomatikleştirecek; veri girişi ve basit müşteri desteği gibi alanlarda iş tanımları değişecek.\n\nÖte yandan yeni meslekler de doğuyor: modelleri eğiten, denetleyen ve kullanan insanlara ihtiyaç artıyor. Etkiyi belirleyen, çalışanların ne kadar hızlı yeni beceri edindiği olacak.",
      b: "Evet, yapay zekâ bütün işleri alacak ve kimse çalışmayacak. Bu kesin.",
    },
    {
      prompt: "Şu cümledeki yazım hatalarını düzelt: \"Yarın ki toplantıya herkez katılıcak.\"",
      a: "Yarın ki toplantıya herkez katılacak.",
      b: "Yarınki toplantıya herkes katılacak.",
      check: "B",
    },
  ],
};

const SEED = process.env.SEED_HOURLY ? [PROJECT_HOURLY_TR] : process.env.SEED_LANG === "tr" ? PROJECTS_TR : PROJECTS;
const DEPOSIT = parseUnits(process.env.SEED_DEPOSIT || "50", 6);
const RATE = parseUnits(process.env.SEED_RATE || "1", 6);
const MIN_STAKE = parseUnits(process.env.SEED_STAKE || "2", 6);
const COMPANY = process.env.SEED_COMPANY || "Kalibra Demo Labs";

async function send(req: Parameters<typeof wallet.writeContract>[0]) {
  const hash = await wallet.writeContract(req);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`tx failed ${hash}`);
  return receipt;
}

console.log("operator", account.address);
if (!process.env.SEED_NO_MINT) {
  await send({ address: USDC, abi: mintAbi, functionName: "mint", args: [account.address, DEPOSIT * BigInt(SEED.length)] } as never);
}
const have = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [account.address] });
if (have < DEPOSIT * BigInt(SEED.length)) throw new Error(`operator holds ${have} USDC units, needs ${DEPOSIT * BigInt(SEED.length)}`);
await send({ address: USDC, abi: erc20Abi, functionName: "approve", args: [POOL, DEPOSIT * BigInt(SEED.length)] } as never);

for (const p of SEED) {
  const tasks = p.tasks.map((t, i) => ({ id: `t${i + 1}`, prompt: t.prompt, a: t.a, b: t.b }));
  const honeypots = Object.fromEntries(p.tasks.flatMap((t, i) => (t.check ? [[`t${i + 1}`, t.check]] : []))) as Record<string, Choice>;
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const endTime = BigInt(Math.floor(Date.now() / 1000) + 7 * 24 * 3600);
  const receipt = await send({
    address: POOL,
    abi: kalibraPoolAbi,
    functionName: "createPool",
    args: [DEPOSIT, MIN_STAKE, endTime, 120n, honeypotCommitment(honeypots, salt), ""],
  } as never);
  const poolId = parseEventLogs({ abi: kalibraPoolAbi, logs: receipt.logs, eventName: "PoolCreated" })[0].args.poolId.toString();

  const payload = {
    listing: {
      title: p.title,
      description: p.description,
      category: p.category,
      requirements: p.requirements,
      companyName: COMPANY,
      access: p.access,
    },
    ratePerTask: RATE.toString(),
    payMode: p.payMode ?? "task",
    ...(quizFor(p.title) ? { quiz: quizFor(p.title) } : {}),
    tasks,
    honeypots,
    salt,
  };
  const ts = Date.now();
  const signature = await account.signMessage({ message: actionMessage("upload-tasks", poolId, payload, ts) });
  const r = await fetch(`${app}/api/pools/${poolId}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: account.address, ts, signature, payload }),
  });
  console.log(`pool ${poolId} (${p.access}) createPool ${receipt.transactionHash} upload ${r.status}`, await r.text());
}
