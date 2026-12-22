'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import DOMPurify from 'dompurify';
import { X } from 'lucide-react';
import type { Feedback } from '../types/feedback';
import { RatingInput } from '../../../courses/feedback/components/FeedbackStudentModal';

interface FeedbackViewModalProps {
  feedback: Feedback | null;
  isOpen: boolean;
  onClose: () => void;
}

const answerBoxCls =
  'mt-3 min-h-20 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500';

/** Staff check of a form: every question on one page, view only. */
export const FeedbackViewModal: React.FC<FeedbackViewModalProps> = ({ feedback, isOpen, onClose }) => {
  const questions = feedback?.questions || [];
  const required = questions.filter((q) => q.isRequired).length;

  return (
    <Dialog.Root open={isOpen && !!feedback} onOpenChange={(open) => { if (!open) onClose(); }}>
      {feedback && isOpen && (
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-dropdown bg-black/45 backdrop-blur-sm" />
          <Dialog.Content className="fixed inset-0 z-dropdown m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-[860px] flex-col overflow-hidden rounded-2xl bg-white shadow-xl outline-none">
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-8">
              <div className="min-w-0">
                <Dialog.Title className="break-words text-xl font-semibold text-slate-900">
                  {feedback.feedbackTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-slate-600">
                  Preview · {questions.length} question{questions.length === 1 ? '' : 's'} · {required} required
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Close preview"
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-slate-600"
              >
                <X className="h-5 w-5" />
              </Dialog.Close>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 [scrollbar-width:thin] sm:px-8">
              {feedback.feedbackDescription && (
                <div
                  className="mb-5 break-words text-sm leading-relaxed text-slate-600"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(feedback.feedbackDescription) }}
                />
              )}

              {questions.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-600">This form has no questions yet.</p>
              ) : (
                <ol className="divide-y divide-slate-200">
                  {questions.map((question, i) => (
                    <li key={i} className="py-5 first:pt-0">
                      {question.category?.trim() && (
                        <p className="mb-1 text-xs font-medium text-slate-500">{question.category.trim()}</p>
                      )}
                      <h3 className="break-words text-base font-semibold text-slate-900">
                        {i + 1}. {question.questionText.trimEnd()}
                        {question.isRequired && <span className="text-red-600" aria-label="required">{'\u2060\u00a0*'}</span>}
                      </h3>
                      {question.questionType === 'rating' ? (
                        <RatingInput question={question} selectedAnswer={undefined} readOnly />
                      ) : (
                        <div className={answerBoxCls}>{question.placeholder || 'Type your answer here…'}</div>
                      )}
                    </li>
                  ))}
                  {(feedback as Feedback & { allowOverallReason?: boolean }).allowOverallReason !== false && (
                    <li className="py-5 last:pb-0">
                      <h3 className="text-base font-semibold text-slate-900">
                        Additional comments <span className="text-sm font-normal text-slate-500">(optional)</span>
                      </h3>
                      <div className={answerBoxCls}>Your thoughts here…</div>
                    </li>
                  )}
                </ol>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  );
};
