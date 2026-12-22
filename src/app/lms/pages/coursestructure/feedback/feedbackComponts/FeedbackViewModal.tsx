'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { Feedback } from '../types/feedback';
import { FeedbackStudentModal } from '../../../courses/feedback/components/FeedbackStudentModal';

interface FeedbackViewModalProps {
  feedback: Feedback | null;
  courseName?: string;
  isOpen: boolean;
  onClose: () => void;
}

/** Review the student form and optionally submit a separate staff preview. */
export const FeedbackViewModal: React.FC<FeedbackViewModalProps> = ({ feedback, courseName, isOpen, onClose }) => (
  <Dialog.Root open={isOpen && !!feedback} onOpenChange={(open) => { if (!open) onClose(); }}>
    {feedback && isOpen && (
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-dropdown bg-black/45 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed inset-0 z-dropdown h-dvh min-h-0 overflow-hidden p-3 outline-none sm:p-4"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Dialog.Title className="sr-only">Review questions</Dialog.Title>
          <Dialog.Description className="sr-only">
            A student-view preview of this feedback form. Submitted previews are saved separately.
          </Dialog.Description>
          <FeedbackStudentModal
            key={feedback._id}
            feedback={feedback}
            isOpen={isOpen}
            onClose={onClose}
            courseId={feedback.courseId}
            courseName={courseName}
            studentId=""
            preview
            variant="embedded"
          />
        </Dialog.Content>
      </Dialog.Portal>
    )}
  </Dialog.Root>
);
