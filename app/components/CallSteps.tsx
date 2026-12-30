const STEPS = ["전화 거는 중", "대화 중", "통화 끝", "요약 완료"];

// current: 지금 단계(0부터). 요약까지 끝나면 4를 넘겨 모두 완료로 표시한다.
export default function CallSteps({ current }: { current: number }) {
  return (
    <ol className="grid grid-cols-4" aria-label="통화 진행 단계">
      {STEPS.map((label, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li
            key={label}
            aria-current={now ? "step" : undefined}
            className="relative flex flex-col items-center gap-1.5 text-center"
          >
            {i > 0 && (
              <span
                className={
                  "absolute right-1/2 top-2 h-1 w-full -translate-y-1/2 " +
                  (i <= current ? "bg-sun-400" : "bg-line")
                }
              />
            )}
            <span
              className={
                "relative z-10 size-4 rounded-full " +
                (now
                  ? "bg-coral ring-4 ring-coral-soft motion-safe:animate-pulse"
                  : done
                    ? "bg-sun-400"
                    : "border-2 border-line bg-white")
              }
            />
            <span className={"text-xs sm:text-sm " + (now ? "font-bold" : "text-soft")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
