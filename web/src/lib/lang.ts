import { cookies } from "next/headers";
import { DICT, LANG_COOKIE, isLang, type Lang } from "./dict";

/** The visitor's interface language from the cookie the language switch sets; English by default. */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
}

export async function getDict() {
  return DICT[await getLang()];
}

export async function getTx() {
  const lang = await getLang();
  return (en: string, tr: string) => (lang === "tr" ? tr : en);
}
