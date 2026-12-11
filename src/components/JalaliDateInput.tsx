import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatJalaliParts,
  getJalaliMonthDays,
  getJalaliMonthStartWeekday,
  isoToJalali,
  isoToJalaliParts,
  JALALI_MONTH_NAMES,
  JALALI_WEEKDAY_SHORT,
  jalaliPartsToIso,
  jalaliToIso,
  todayIso,
} from '../lib/jalali';

export interface JalaliDateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  id?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

export function JalaliDateInput({
  value,
  onChange,
  id,
  label,
  placeholder = '1404/01/01',
  disabled = false,
  required = false,
  className = '',
}: JalaliDateInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(() => isoToJalali(value));
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const today = useMemo(() => todayIso(), []);
  const todayParts = useMemo(() => isoToJalaliParts(today)!, [today]);

  const selectedParts = useMemo(() => isoToJalaliParts(value), [value]);

  const [viewYear, setViewYear] = useState(() => selectedParts?.jy ?? todayParts.jy);
  const [viewMonth, setViewMonth] = useState(() => selectedParts?.jm ?? todayParts.jm);

  // Sync displayed Jalali text when external ISO value changes
  useEffect(() => {
    setText(isoToJalali(value));
    setError(null);
    const parts = isoToJalaliParts(value);
    if (parts) {
      setViewYear(parts.jy);
      setViewMonth(parts.jm);
    }
  }, [value]);

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!open) return;

    function handleMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleTextChange(nextText: string) {
    setText(nextText);
    const trimmed = nextText.trim();
    if (!trimmed) {
      setError(null);
      if (value !== '') onChange('');
      return;
    }

    const iso = jalaliToIso(trimmed);
    if (iso) {
      setError(null);
      const parts = isoToJalaliParts(iso);
      if (parts) {
        setViewYear(parts.jy);
        setViewMonth(parts.jm);
      }
      if (iso !== value) onChange(iso);
    }
  }

  function handleBlur() {
    const trimmed = text.trim();
    if (!trimmed) {
      setError(required ? 'وارد کردن تاریخ الزامی است.' : null);
      return;
    }
    const iso = jalaliToIso(trimmed);
    if (!iso) {
      setError('تاریخ شمسی نامعتبر است (مثال: 1404/01/15).');
      return;
    }
    setError(null);
    setText(isoToJalali(iso));
    if (iso !== value) onChange(iso);
  }

  function handleSelectDay(day: number) {
    const iso = jalaliPartsToIso(viewYear, viewMonth, day);
    if (!iso) return;
    setError(null);
    setText(formatJalaliParts(viewYear, viewMonth, day));
    onChange(iso);
    setOpen(false);
  }

  function handleSelectToday() {
    const iso = todayIso();
    const parts = isoToJalaliParts(iso);
    if (parts) {
      setViewYear(parts.jy);
      setViewMonth(parts.jm);
    }
    setError(null);
    setText(isoToJalali(iso));
    onChange(iso);
    setOpen(false);
  }

  function stepMonth(delta: number) {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  }

  const daysInMonth = getJalaliMonthDays(viewYear, viewMonth);
  const startWeekday = getJalaliMonthStartWeekday(viewYear, viewMonth);

  const cells: Array<number | null> = [];
  for (let i = 0; i < startWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-neutral-700">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          dir="ltr"
          inputMode="numeric"
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          className="w-full rounded-md border border-neutral-300 bg-white py-2 pl-9 pr-3 text-left text-sm tabular-nums text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          className="absolute left-2 rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-50"
          aria-label="باز کردن تقویم شمسی"
        >
          <Calendar className="h-4 w-4" />
        </button>
      </div>

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {open && !disabled && (
        <div className="absolute right-0 z-50 mt-1 w-72 rounded-lg border border-neutral-200 bg-white p-3 shadow-lg">
          {/* Header: Month & Year Navigation */}
          <div className="mb-3 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              className="rounded p-1.5 text-neutral-600 hover:bg-neutral-100"
              aria-label="ماه قبل"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-neutral-900">
                {JALALI_MONTH_NAMES[viewMonth - 1]}
              </span>
              <input
                type="number"
                dir="ltr"
                value={viewYear}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  if (Number.isInteger(y) && y >= 1300 && y <= 1500) {
                    setViewYear(y);
                  }
                }}
                aria-label="سال شمسی"
                className="w-16 rounded border border-neutral-200 px-1.5 py-0.5 text-center text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => stepMonth(1)}
              className="rounded p-1.5 text-neutral-600 hover:bg-neutral-100"
              aria-label="ماه بعد"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs font-medium text-neutral-500">
            {JALALI_WEEKDAY_SHORT.map((dayName) => (
              <div key={dayName} className="py-1">
                {dayName}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} />;
              }

              const isSelected =
                selectedParts?.jy === viewYear &&
                selectedParts?.jm === viewMonth &&
                selectedParts?.jd === day;
              const isToday =
                todayParts.jy === viewYear &&
                todayParts.jm === viewMonth &&
                todayParts.jd === day;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  dir="ltr"
                  className={[
                    'rounded py-1.5 text-center text-xs tabular-nums transition-colors',
                    isSelected
                      ? 'bg-neutral-900 font-semibold text-white'
                      : isToday
                        ? 'border border-neutral-400 font-semibold text-neutral-900 hover:bg-neutral-100'
                        : 'text-neutral-700 hover:bg-neutral-100',
                  ].join(' ')}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer: Today shortcut */}
          <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2">
            <button
              type="button"
              onClick={handleSelectToday}
              className="rounded px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              امروز
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100"
            >
              بستن
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
