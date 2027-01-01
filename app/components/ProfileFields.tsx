"use client";

import { useLang } from "../lang/client";
import { spellingFromName } from "../lib/spelling";

export interface TesterProfile {
  full_name: string;
  first_name_spelling: string;
  last_name_spelling: string;
  date_of_birth: string;
  phone_number: string;
  address: string;
}

// 이름과 연락처만 먼저 묻고, 나머지는 펼쳐야 보인다.
export default function ProfileFields({
  value,
  onChange,
  openMore,
}: {
  value: TesterProfile;
  onChange: (next: TesterProfile) => void;
  openMore: boolean;
}) {
  const t = useLang().text.profile;

  const field = (
    key: keyof TesterProfile,
    label: string,
    example: string,
    options: { wide?: boolean; tel?: boolean } = {}
  ) => (
    <div className={options.wide ? "sm:col-span-2" : ""}>
      <label htmlFor={`profile-${key}`} className="field-label">
        {label}
      </label>
      <input
        id={`profile-${key}`}
        type="text"
        inputMode={options.tel ? "tel" : undefined}
        value={value[key]}
        onChange={(e) =>
          onChange({
            ...value,
            [key]: e.target.value,
            ...(key === "full_name" && spellingFromName(e.target.value)),
          })
        }
        placeholder={example}
        className="field"
      />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {field("full_name", t.fullName, t.fullNameExample)}
        {field("phone_number", t.phone, t.phoneExample, { tel: true })}
      </div>
      <details open={openMore}>
        <summary className="cursor-pointer py-1 text-sm font-semibold text-soft">{t.more}</summary>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field("first_name_spelling", t.firstSpelling, t.firstSpellingExample)}
          {field("last_name_spelling", t.lastSpelling, t.lastSpellingExample)}
          {field("date_of_birth", t.birth, t.birthExample)}
          {field("address", t.address, t.addressExample, { wide: true })}
        </div>
      </details>
    </div>
  );
}
