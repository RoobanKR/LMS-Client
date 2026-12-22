// hooks/useFeedback.ts

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CreateFeedbackPayload, UpdateFeedbackPayload, ToggleStatusPayload, Feedback, ReminderOptions } from '../types/feedback';
import toast from 'react-hot-toast';
import { feedbackService } from '@/app/lms/pages/coursestructure/feedback/api/feedbackService';
import { feedbackIdOf, hasStudentSubmitted, notifyFeedbackSubmitted } from '../../../feedback/components/submissionStatus';

// Query Keys
export const feedbackKeys = {
  all: ['feedback'] as const,
  lists: () => [...feedbackKeys.all, 'list'] as const,
  list: (courseId?: string) => [...feedbackKeys.lists(), { courseId }] as const,
  details: () => [...feedbackKeys.all, 'detail'] as const,
  detail: (id: string) => [...feedbackKeys.details(), id] as const,
  statistics: (id: string) => [...feedbackKeys.all, 'statistics', id] as const,
  courseStatistics: (courseId: string) => [...feedbackKeys.all, 'course-statistics', courseId] as const,
  previewResponses: (courseId: string) => [...feedbackKeys.all, 'preview-responses', courseId] as const,
  // `?summary=1` — the same list minus studentResponses/questions/statistics.
  // Its own entry (the payload shape differs from list()) but under the same
  // 'feedback' root, so the mutations below still invalidate it.
  listSummary: (courseId: string) => [...feedbackKeys.lists(), { courseId }, 'summary'] as const,
};

// Helper to get token
const getToken = (): string | null => {
  return localStorage.getItem('smartcliff_token') || localStorage.getItem('token');
};

// Get all feedback
export const useGetAllFeedback = (courseId?: string, { fresh = false } = {}) => {
  return useQuery({
    queryKey: feedbackKeys.list(courseId),
    queryFn: () => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.getAllFeedback(courseId, token);
    },
    staleTime: fresh ? 0 : 5 * 60 * 1000,
    ...(fresh ? { enabled: !!courseId, refetchOnMount: 'always' as const, refetchOnWindowFocus: true } : {}),
    retry: 1,
    onError: (error: any) => {
      console.error('Error fetching feedback:', error);
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to load feedback';
      toast.error(message);
    },
  });
};

// Get feedback by ID
export const useGetFeedbackById = (id: string) => {
  return useQuery({
    queryKey: feedbackKeys.detail(id),
    queryFn: () => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.getFeedbackById(id, token);
    },
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });
};

// Get feedback by course
export const useGetFeedbackByCourse = (courseId: string) => {
  return useQuery({
    queryKey: feedbackKeys.list(courseId),
    queryFn: () => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.getFeedbackByCourse(courseId, token);
    },
    enabled: !!courseId,
    staleTime: 5 * 60 * 1000,
  });
};

// Get feedback statistics
export const useGetFeedbackStatistics = (id: string) => {
  return useQuery({
    queryKey: feedbackKeys.statistics(id),
    queryFn: () => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.getFeedbackStatistics(id, token);
    },
    enabled: !!id,
    staleTime: 2 * 60 * 1000,
  });
};

// Get course feedback statistics
export const useGetCourseFeedbackStatistics = (courseId: string) => {
  return useQuery({
    queryKey: feedbackKeys.courseStatistics(courseId),
    queryFn: () => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.getCourseFeedbackStatistics(courseId, token);
    },
    enabled: !!courseId,
    staleTime: 2 * 60 * 1000,
  });
};

// Create feedback mutation. `silent`: the caller shows its own success toast.
export const useCreateFeedback = ({ silent = false } = {}) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateFeedbackPayload) => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.createFeedback(data, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.lists() });
      if (!silent) toast.success('Feedback created successfully!');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to create feedback';
      toast.error(message);
    },
  });
};

// Update feedback mutation. `silent`: the caller shows its own success toast.
export const useUpdateFeedback = ({ silent = false } = {}) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateFeedbackPayload }) => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.updateFeedback(id, data, token);
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.lists() });
      queryClient.invalidateQueries({ queryKey: feedbackKeys.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: feedbackKeys.statistics(variables.id) });
      if (!silent) toast.success('Feedback updated successfully!');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to update feedback';
      toast.error(message);
    },
  });
};

// Delete feedback mutation
export const useDeleteFeedback = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.deleteFeedback(id, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.lists() });
      toast.success('Feedback deleted successfully!');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to delete feedback';
      toast.error(message);
    },
  });
};

// Toggle feedback status mutation
export const useToggleFeedbackStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: ToggleStatusPayload }) => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required');
      }
      return feedbackService.toggleFeedbackStatus(id, data, token);
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.lists() });
      queryClient.invalidateQueries({ queryKey: feedbackKeys.detail(variables.id) });
      toast.success('Feedback status updated successfully!');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to update status';
      toast.error(message);
    },
  });
};

// Remind students who haven't answered. The toast says what the server did,
// skips included; the list refetch brings back who was reminded when.
export const useRemindFeedbackStudents = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ feedbackId, studentIds, options }: { feedbackId: string; studentIds: string[]; options: ReminderOptions }) =>
      feedbackService.remindStudents(feedbackId, studentIds, options),
    onSuccess: (res, variables) => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.lists() });
      queryClient.invalidateQueries({ queryKey: feedbackKeys.detail(variables.feedbackId) });
      const n = (k: number, what: string) => (k ? `${k} ${what}` : '');
      const notes = [
        n(res.skipped.justReminded, 'reminded in the last 2 minutes'),
        n(res.skipped.answered, 'already answered'),
        n(res.skipped.notInBatch, 'not in this batch'),
      ].filter(Boolean).join(', ');
      const delivered = [
        res.channels.dashboard ? `Dashboard: ${res.delivery.dashboard} sent` : '',
        res.channels.email ? `Email: ${res.delivery.email} sent` : '',
      ].filter(Boolean).join(' · ');
      const failures = [
        n(res.delivery.dashboardFailed, 'dashboard notifications failed'),
        n(res.delivery.emailFailed, 'emails failed'),
        n(res.delivery.missingEmail, 'students without a valid email'),
      ].filter(Boolean).join(', ');
      const summary = [
        res.text || (res.sent > 0 ? 'Reminder sent' : 'No reminder sent'),
        delivered,
        notes ? `Skipped: ${notes}` : '',
        failures ? `Not delivered: ${failures}` : '',
      ].filter(Boolean).join('. ');
      if (failures) {
        if (res.sent > 0) toast(summary, { icon: '⚠️' });
        else toast.error(summary);
      } else if (res.sent > 0) toast.success(summary);
      else toast(summary);
    },
    onError: (error: { response?: { data?: { message?: { value?: string }[] } }; message?: string }) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to send reminders';
      toast.error(message);
    },
  });
};

// Submit student response mutation
export const useSubmitStudentResponse = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ feedbackId, data }: { feedbackId: string; courseId: string; data: { answers: any[]; overallReason?: string } }) => {
      const token = getToken();
      if (!token) {
        throw new Error('Authentication required. Please login again.');
      }
      return feedbackService.submitStudentResponse(feedbackId, data, token);
    },
    onSuccess: (response, { feedbackId, courseId }) => {
      // The POST returns the saved response. Update this tab immediately and
      // notify any other open feedback list to refresh its own cache.
      const studentId = feedbackIdOf(response?.studentId);
      if (studentId) {
        queryClient.setQueryData<Feedback[]>(feedbackKeys.list(courseId), (forms) =>
          forms?.map((form) =>
            feedbackIdOf(form._id) === feedbackId && !hasStudentSubmitted(form, studentId)
              ? { ...form, studentResponses: [...(form.studentResponses || []), response] }
              : form,
          ),
        );
        notifyFeedbackSubmitted(feedbackId, courseId, studentId);
      }
      queryClient.invalidateQueries({ queryKey: feedbackKeys.all });
      toast.success('Feedback submitted successfully!');
    },
    onError: (error: any, { courseId }) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Failed to submit feedback';
      if (typeof message === 'string' && message.toLowerCase().includes('already submitted')) {
        queryClient.invalidateQueries({ queryKey: feedbackKeys.list(courseId) });
      }
      toast.error(message);
    },
  });
};
// Staff preview data is kept in a separate query from student responses.
export const useGetFeedbackPreviewResponses = (courseId: string) =>
  useQuery({
    queryKey: feedbackKeys.previewResponses(courseId),
    queryFn: () => feedbackService.getPreviewResponses(courseId),
    enabled: !!courseId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  });

export const useSubmitPreviewResponse = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ feedbackId, data }: {
      feedbackId: string; courseId: string;
      data: { answers: any[]; overallReason?: string };
    }) => feedbackService.submitPreviewResponse(feedbackId, data),
    onSuccess: (_response, { courseId }) => {
      queryClient.invalidateQueries({ queryKey: feedbackKeys.previewResponses(courseId) });
      toast.success('Preview feedback saved.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message?.[0]?.value || error?.message || 'Could not save preview feedback';
      toast.error(message);
    },
  });
};
