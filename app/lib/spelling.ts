function spellOut(word: string): string {
  return word.replace(/[^A-Za-z]/g, "").toUpperCase().split("").join("-");
}

// 마지막 단어를 성, 나머지를 이름으로 본다. 예: Minho Kim -> M-I-N-H-O / K-I-M
export function spellingFromName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const first = parts.length > 1 ? parts.slice(0, -1) : parts;
  return {
    first_name_spelling: first.map(spellOut).filter(Boolean).join(" "),
    last_name_spelling: spellOut(last),
  };
}
