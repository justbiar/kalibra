// Qualification tests for the Turkish sample projects, keyed by listing title. Shared by the seed script
// and scripts/set-quizzes.ts (which adds them to pools that were posted before tests existed).
type Q = { prompt: string; options: string[]; correct: number };

export const QUIZZES_TR: Record<string, Q[]> = {
  "Saatlik: Türkçe metin cevaplarını derinlemesine değerlendir": [
    { prompt: "Hangisi Türkçede doğru yazılmıştır?", options: ["Herkez geldi.", "Herkes geldi.", "Herkeş geldi."], correct: 1 },
    { prompt: "\"de/da\" bağlacı için hangisi doğrudur?", options: ["Her zaman bitişik yazılır", "Ayrı yazılır", "Sadece büyük harfle yazılır"], correct: 1 },
    {
      prompt: "Bir özetin iyi olması için en önemli şart hangisidir?",
      options: ["Ana fikri doğru ve kısa aktarması", "Orijinal metinden uzun olması", "Yabancı kelime kullanması"],
      correct: 0,
    },
  ],
  "Yapay zekâ cevaplarını kontrol et: günlük bilgi ve mantık": [
    {
      prompt: "Bir yapay zekâ cevabı yanlış bir bilgiyi kendinden emin bir dille söylüyor. En doğru değerlendirme hangisi?",
      options: ["Akıcı olduğu için iyi bir cevaptır", "Yanlış bilgi içerdiği için kötü bir cevaptır", "Uzun olduğu için iyi bir cevaptır"],
      correct: 1,
    },
    { prompt: "Bir saat kaç saniyedir?", options: ["3600", "600", "6000"], correct: 0 },
    {
      prompt: "İki cevabı karşılaştırırken en önemli ölçüt hangisidir?",
      options: ["Hangisinin daha uzun olduğu", "Hangisinde daha çok emoji olduğu", "Hangisinin doğru ve işe yarar olduğu"],
      correct: 2,
    },
  ],
  "Yapay zekâ kod cevaplarını incele: TypeScript ve Python": [
    {
      prompt: "JavaScript'te `const` ile tanımlanan bir dizi için hangisi doğrudur?",
      options: ["Diziye eleman eklenemez", "Değişken yeniden atanamaz ama dizinin içeriği değişebilir", "Dizi otomatik olarak dondurulur"],
      correct: 1,
    },
    {
      prompt: "SQL injection'a karşı doğru yöntem hangisidir?",
      options: ["Parametreli sorgu (prepared statement) kullanmak", "Kullanıcı girdisini sorgu metnine eklemek", "Girdiyi büyük harfe çevirmek"],
      correct: 0,
    },
    { prompt: "Python'da `len([1, 2, 3])` ne döndürür?", options: ["2", "4", "3"], correct: 2 },
    { prompt: "Git'te başka bir dalı mevcut dala birleştiren komut hangisidir?", options: ["git clone", "git merge", "git init"], correct: 1 },
  ],
  "Biyoloji ve tıp alanındaki yapay zekâ cevaplarını değerlendir": [
    { prompt: "İnsülini hangi hücreler salgılar?", options: ["Karaciğer hücreleri", "Böbrek hücreleri", "Pankreastaki beta hücreleri"], correct: 2 },
    { prompt: "Antibiyotikler hangisine karşı etkilidir?", options: ["Bakteriler", "Virüsler", "Prionlar"], correct: 0 },
    { prompt: "DNA'dan RNA sentezlenmesine ne denir?", options: ["Translasyon", "Transkripsiyon", "Replikasyon"], correct: 1 },
    { prompt: "Sağlıklı bir yetişkinin dinlenme kalp atış hızı yaklaşık hangi aralıktadır?", options: ["60-100/dk", "20-40/dk", "150-200/dk"], correct: 0 },
  ],
};

export function quizFor(title: string) {
  const qs = QUIZZES_TR[title];
  if (!qs) return undefined;
  return {
    questions: qs.map((q, i) => ({ id: `q${i + 1}`, prompt: q.prompt, options: q.options })),
    answers: Object.fromEntries(qs.map((q, i) => [`q${i + 1}`, q.correct])),
  };
}
