import { LEVEL_ORDER, COURSE_TOPIC_LABELS } from "../lib/sections.js";

/**
 * Horizontal chip row. Used for course topics and levels.
 * Chips wrap on mobile so nothing gets clipped.
 */
export function ChipRow({ options, value, onChange, allLabel = "All", className = "" }) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      <Chip active={!value} onClick={() => onChange("")}>
        {allLabel}
      </Chip>
      {options.map((option) => (
        <Chip
          key={option.value}
          active={value === option.value}
          onClick={() => onChange(option.value)}
          count={option.count}
        >
          {option.label}
        </Chip>
      ))}
    </div>
  );
}

function Chip({ active, onClick, children, count }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
        active
          ? "border-rose-500/40 bg-rose-50 text-rose-700 dark:border-rose-300/30 dark:bg-rose-400/10 dark:text-rose-200"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
      }`}
    >
      {children}
      {typeof count === "number" ? <span className="text-[10px] opacity-60">{count}</span> : null}
    </button>
  );
}

export function LevelChips({ value, onChange, counts }) {
  return (
    <ChipRow
      allLabel="Any level"
      value={value}
      onChange={onChange}
      options={LEVEL_ORDER.map((level) => ({
        value: level,
        label: level[0].toUpperCase() + level.slice(1),
        count: counts?.[level],
      }))}
    />
  );
}

export function TopicChips({ value, onChange, topics }) {
  return (
    <ChipRow
      allLabel="All topics"
      value={value}
      onChange={onChange}
      options={topics.map((topic) => ({
        value: topic.value,
        label: COURSE_TOPIC_LABELS[topic.value] || topic.value,
        count: topic.count,
      }))}
    />
  );
}
