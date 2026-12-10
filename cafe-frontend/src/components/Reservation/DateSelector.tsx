'use client';

import { useState, useEffect, useRef } from 'react';
import { Calendar, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import styles from './Reservation.module.css';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function toLocalYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalYMD(ymd: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatReadableDate(ymd: string): string {
  const d = parseLocalYMD(ymd);
  if (!d) return ymd;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getQuickDates() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  // Next Saturday (or Sunday if today is Saturday)
  const dayOfWeek = today.getDay(); // 0=Sun .. 6=Sat
  const daysUntilWeekend = dayOfWeek === 6 ? 1 : (6 - dayOfWeek);
  const weekend = new Date(today);
  weekend.setDate(today.getDate() + daysUntilWeekend);

  return [
    { label: 'Today', ymd: toLocalYMD(today) },
    { label: 'Tomorrow', ymd: toLocalYMD(tomorrow) },
    { label: dayOfWeek === 6 ? 'This Sunday' : 'This Weekend', ymd: toLocalYMD(weekend) },
  ];
}

interface DateSelectorProps {
  value: string;
  onChange: (ymd: string) => void;
  hasError?: boolean;
}

export default function DateSelector({ value, onChange, hasError = false }: DateSelectorProps) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayYMD = toLocalYMD(today);

  const selectedDate = value ? parseLocalYMD(value) : null;
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(selectedDate ? selectedDate.getFullYear() : today.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate ? selectedDate.getMonth() : today.getMonth());

  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleOpenToggle = () => {
    if (!open && selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
    setOpen((o) => !o);
  };

  const canGoPrev =
    viewYear > today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth > today.getMonth());

  const goPrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const firstDayIdx = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const quickDates = getQuickDates();

  const selectDate = (ymd: string) => {
    onChange(ymd);
    const parsed = parseLocalYMD(ymd);
    if (parsed) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
    setOpen(false);
  };

  return (
    <div className={styles.datePickerWrap} ref={wrapRef}>
      {/* Trigger Button */}
      <button
        type="button"
        id="reservation-date-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={hasError ? 'true' : 'false'}
        data-date={value || ''}
        className={`${styles.dateTrigger} ${hasError ? 'invalid error input-error' : ''}`}
        onClick={handleOpenToggle}
      >
        <span className={styles.dateTriggerLeft}>
          <Calendar size={16} className={styles.dateTriggerIcon} />
          <span className={value ? styles.dateTriggerValue : styles.dateTriggerPlaceholder}>
            {value ? formatReadableDate(value) : 'Select reservation date'}
          </span>
        </span>
        <ChevronDown
          size={15}
          className={`${styles.dateTriggerChev} ${open ? styles.dateTriggerChevOpen : ''}`}
        />
      </button>

      {/* Quick-Pick Date Chips */}
      <div className={styles.quickDates} aria-label="Quick date options">
        {quickDates.map((q) => (
          <button
            key={q.label}
            type="button"
            className={`${styles.quickDateBtn} ${value === q.ymd ? styles.quickDateActive : ''}`}
            onClick={() => selectDate(q.ymd)}
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Calendar Popover */}
      {open && (
        <div
          className={styles.calendarPopover}
          role="dialog"
          aria-label="Choose reservation date"
        >
          <div className={styles.calHeader}>
            <button
              type="button"
              className={styles.calNavBtn}
              onClick={goPrevMonth}
              disabled={!canGoPrev}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <span className={styles.calMonthLabel}>
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              className={styles.calNavBtn}
              onClick={goNextMonth}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className={styles.calWeekdays}>
            {WEEKDAYS.map((wd) => (
              <span key={wd} className={styles.calWeekday}>{wd}</span>
            ))}
          </div>

          <div className={styles.calDaysGrid}>
            {Array.from({ length: firstDayIdx }).map((_, idx) => (
              <span key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const ymd = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const isPast = ymd < todayYMD;
              const isToday = ymd === todayYMD;
              const isSelected = ymd === value;

              return (
                <button
                  key={ymd}
                  type="button"
                  disabled={isPast}
                  onClick={() => selectDate(ymd)}
                  aria-label={formatReadableDate(ymd)}
                  aria-pressed={isSelected}
                  className={[
                    styles.calDayBtn,
                    isToday ? styles.calDayToday : '',
                    isSelected ? styles.calDaySelected : '',
                    isPast ? styles.calDayDisabled : '',
                  ].filter(Boolean).join(' ')}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
