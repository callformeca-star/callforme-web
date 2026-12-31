import { ko } from "./ko";
import type { LangPack } from "./types";

// 언어를 추가할 때는 app/lang/ko 폴더를 본떠 만들고 여기에 넣는다.
export const LANGS: LangPack[] = [ko];
export const DEFAULT_LANG = ko;

export const findLang = (code: unknown) => LANGS.find((l) => l.code === code);
export const getLang = (code: unknown) => findLang(code) ?? DEFAULT_LANG;

// 화면이 어떤 언어인지 서버에 알려 주는 헤더
export const LANG_HEADER = "x-lang";
export const langOf = (req: Request) => getLang(req.headers.get(LANG_HEADER));

// calls 표의 language 칸은 언어를 추가할 때 만든다. 칸이 없거나 비어 있으면 한국어 통화다.
export const callLang = (call: object) => getLang((call as { language?: string | null }).language);
export const callLangColumn = (lang: LangPack) =>
  lang === DEFAULT_LANG ? {} : { language: lang.code };
