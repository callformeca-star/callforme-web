// 발신할 수 있는 번호만 +1XXXXXXXXXX 형태로 바꾼다.
// 공개 링크로 열어 두므로 해외, 유료(900), 긴급 번호로는 걸리지 않게 한다.
const CANADA =
  "204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942";
const TOLL_FREE = "800 833 844 855 866 877 888";
const ALLOWED = new Set(`${CANADA} ${TOLL_FREE}`.split(" "));

export type PhoneResult = { ok: true; phone: string } | { ok: false; error: string };

export function parseCanadianPhone(raw: unknown): PhoneResult {
  const text = String(raw ?? "").trim();
  const digits = text.replace(/\D/g, "");
  const foreign = {
    ok: false as const,
    error: "테스트 기간에는 캐나다 번호와 1-800 같은 무료 번호로만 걸 수 있어요.",
  };
  if ((text.startsWith("+") && !digits.startsWith("1")) || digits.startsWith("011")) return foreign;

  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(ten)) {
    return { ok: false, error: "전화번호 10자리를 확인해 주세요. 예: 604-555-0123" };
  }
  if (!ALLOWED.has(ten.slice(0, 3))) return foreign;
  return { ok: true, phone: `+1${ten}` };
}
