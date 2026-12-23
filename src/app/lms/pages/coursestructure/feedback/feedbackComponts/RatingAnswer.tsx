// The rating a student gave, drawn in the style they answered in: stars,
// numbers, emojis or a slider, with their pick highlighted. Read only.

import React from 'react';
import { Star } from 'lucide-react';
import type { FeedbackQuestion, RatingStyle } from '../types/feedback';
import { ratingColorVars, ratingEmoji } from '@/app/lms/pages/courses/feedback/components/ratingLook';

export const RATING_STYLE_LABEL: Record<RatingStyle, string> = {
  number: 'Number',
  star: 'Star',
  emoji: 'Emoji',
  slider: 'Slider',
};

export default function RatingAnswer({ question, answer, fallbackMax, fallbackLabel }: {
  /** Undefined when the question was edited or removed after the answer. */
  question?: FeedbackQuestion;
  answer: unknown;
  fallbackMax: number;
  /** The word for a rating whose question has no labels of its own. */
  fallbackLabel: (value: number, max: number) => string;
}) {
  const value = Number(answer);
  if (!Number.isFinite(value) || value <= 0) {
    return <span className="text-[12px] text-gray-400">No answer provided</span>;
  }
  const min = question?.ratingConfig?.minRating ?? 1;
  const max = Math.max(question?.ratingConfig?.maxRating ?? fallbackMax, value);
  const style: RatingStyle = question?.ratingStyle || 'number';
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const label = question?.ratingConfig?.ratingLabels?.[value - min]?.trim() || fallbackLabel(value, max);
  const at = (v: number) => (max > min ? ((v - min) / (max - min)) * 100 : 0);

  return (
    <div
      role="img"
      aria-label={`${RATING_STYLE_LABEL[style]} rating: ${value} of ${max}, ${label}`}
      className="flex flex-wrap items-center gap-x-4 gap-y-2"
      style={ratingColorVars(value, min, max)}
    >
      {style === 'slider' ? (
        <div className="w-64 max-w-full px-2.5 py-1">
          <div className="relative h-2 rounded-full bg-gray-200 dark:bg-gray-700">
            <div className="h-full rounded-full bg-[color:var(--rate)]" style={{ width: `${at(value)}%` }} />
            <span
              className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[color:var(--rate)] shadow"
              style={{ left: `${at(value)}%` }}
            />
          </div>
          <div className="relative mt-2 h-4">
            {values.map((v) => (
              <span
                key={v}
                className={`absolute -translate-x-1/2 text-[11px] leading-4 tabular-nums ${v === value ? 'font-bold text-[color:var(--rate)]' : 'text-gray-400'}`}
                style={{ left: `${at(v)}%` }}
              >
                {v}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {values.map((v, i) => {
            const picked = v === value;
            if (style === 'star') {
              return (
                <Star
                  key={v}
                  className={`size-6 ${v <= value ? 'fill-amber-400 text-amber-500' : 'text-gray-300 dark:text-gray-600'}`}
                />
              );
            }
            return (
              <span
                key={v}
                className={`inline-flex size-8 items-center justify-center rounded-lg border tabular-nums ${
                  style === 'emoji'
                    ? picked
                      ? 'border-2 border-[color:var(--rate)] bg-[color:var(--rate-soft)] text-xl'
                      : 'border-transparent text-lg opacity-35 grayscale'
                    : picked
                      ? 'border-[color:var(--rate)] bg-[color:var(--rate)] text-[13px] font-bold text-white'
                      : 'border-gray-200 text-[13px] text-gray-400 dark:border-gray-700'
                }`}
              >
                {style === 'emoji' ? ratingEmoji(i, values.length) : v}
              </span>
            );
          })}
        </div>
      )}
      <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-gray-900 dark:text-white">
        <span className="tabular-nums">
          {value} <span className="font-normal text-gray-400">/ {max}</span>
        </span>
        <span className="rounded bg-[color:var(--rate-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[color:var(--rate)]">
          {label}
        </span>
      </span>
    </div>
  );
}
