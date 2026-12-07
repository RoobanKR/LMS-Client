"use client";
import { getToken } from "@/lib/session";

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import OthersExam from '@/app/lms/pages/courses/coursesdetailedview/components/OthersExam';
import { othersExamSignature, othersRefusal, readStashedOthersExercise, useIsoLayoutEffect } from '@/app/lms/pages/courses/coursesdetailedview/components/othersInstantOpen';
import { API_ORIGIN } from '@/lib/apiBase'

const OthersPageContent = () => {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [exerciseData, setExerciseData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [courseId, setCourseId] = useState<string>("");
  const [courseName, setCourseName] = useState<string>("Course");
  const [hierarchy, setHierarchy] = useState<string[]>([]);

  const subcategory = searchParams.get('subcategory') || "Assessment";
  const category = searchParams.get('category') || "You_Do";
  const exerciseName = searchParams.get('exerciseName');
  const urlCourseId = searchParams.get('courseId') || "";
  const urlCourseName = searchParams.get('courseName') || "";
  const exerciseId = searchParams.get('exerciseId');
  const nodeId = searchParams.get('nodeId');
  const nodeName = searchParams.get('nodeName');
  const nodeType = searchParams.get('nodeType');
  const hierarchyParam = searchParams.get('hierarchy') || "";

  useIsoLayoutEffect(() => {
    let cancelled = false;

    const applyMeta = (ex: any) => {
      setCourseId(urlCourseId || ex.courseId || ex.context?.courseId || "");
      setCourseName(urlCourseName || ex.courseName || "Course");
      if (hierarchyParam) {
        setHierarchy(hierarchyParam.split(',').map((s: string) => s.trim()).filter(Boolean));
      } else if (ex.context?.hierarchy) {
        setHierarchy(ex.context.hierarchy);
      }
    };

    // quiet: the exam is already open from the stored copy, so no loader, and only a
    // refusal (no token, 401 / 403 / 404) swaps it for the error screen.
    const fetchExerciseData = async (quiet: boolean) => {
      if (!quiet) {
        setIsLoading(true);
        setError(null);
      }
      try {
        const token = getToken() || localStorage.getItem('token') || '';
        if (!token) throw othersRefusal('Authentication token not found');

        const response = await fetch(`${API_ORIGIN}/exercise/${exerciseId}`, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
        });

        if (!response.ok) {
          const message = `HTTP error! status: ${response.status}`;
          throw [401, 403, 404].includes(response.status) ? othersRefusal(message) : new Error(message);
        }
        const data = await response.json();

        if (data.message?.[0]?.key === 'success' && data.data?.exercise) {
          const fetchedExercise = data.data.exercise;
          if (cancelled) return;
          // Keep the open exam's object when nothing it shows changed: its timer
          // restarts whenever the exercise prop changes.
          setExerciseData((prev: any) =>
            prev && othersExamSignature(prev) === othersExamSignature(fetchedExercise) ? prev : fetchedExercise);
          applyMeta(fetchedExercise);
        } else {
          throw new Error('Invalid exercise data received from API');
        }
      } catch (err: any) {
        if (cancelled) return;
        if (quiet && !err?.refused) {
          console.warn('Others exercise: background refresh failed, keeping the stored copy', err);
          return;
        }
        console.error("Error loading Others exercise:", err);
        setError(err.message || 'Failed to load exercise');
        toast.error(err.message || 'Failed to load exercise');
      } finally {
        if (!cancelled && !quiet) setIsLoading(false);
      }
    };

    if (!exerciseId) {
      setError('No exercise ID provided');
      setIsLoading(false);
      return;
    }
    // Open at once from the copy the launcher stored; the server copy follows quietly.
    const stashed = readStashedOthersExercise(exerciseId);
    if (stashed) {
      setExerciseData(stashed);
      applyMeta(stashed);
      setError(null);
      setIsLoading(false);
      fetchExerciseData(true);
    } else {
      fetchExerciseData(false);
    }
    return () => { cancelled = true; };
  }, [exerciseId, urlCourseId, urlCourseName, hierarchyParam]);

  const handleClose = () => {
    if (courseId) {
      // Return to the EXACT spot: re-open the same node + tab + activity (exercise list).
      const method = category === 'We_Do' ? 'we-do' : category === 'I_Do' ? 'i-do' : category === 'You_Do' ? 'you-do' : '';
      const qp = new URLSearchParams();
      if (nodeId) qp.set('restoreNodeId', nodeId);
      if (method) qp.set('method', method);
      if (subcategory) qp.set('activity', subcategory);
      router.push(`/lms/pages/courses/coursesdetailedview/${courseId}?${qp.toString()}`);
    } else router.back();
  };

  const getStudentId = () => {
    if (typeof window !== 'undefined') {
      try {
        const userData = localStorage.getItem('userData');
        if (userData) {
          const parsed = JSON.parse(userData);
          return parsed._id || parsed.id || parsed.userId || 'unknown_student';
        }
      } catch {}
    }
    return 'unknown_student';
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-gray-900 animate-spin mx-auto" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8 max-w-md text-center">
          <h2 className="text-xl font-bold text-gray-900 mb-2">Unable to Load</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button onClick={() => router.back()} className="bg-gray-900 text-white px-6 py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors w-full">
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (!exerciseData) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="text-center">
          <h2 className="text-xl font-bold text-gray-900 mb-2">No Data Available</h2>
          <button onClick={() => router.back()} className="bg-gray-900 text-white px-6 py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors">
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <OthersExam
        exercise={exerciseData}
        courseId={courseId}
        courseName={courseName}
        nodeId={nodeId || exerciseData?.nodeId || ''}
        nodeName={nodeName || ''}
        nodeType={nodeType || ''}
        studentId={getStudentId()}
        category={category}
        subcategory={subcategory}
        hierarchy={hierarchy}
        onClose={handleClose}
      />
    </div>
  );
};

export default function OthersPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center">
          <Loader2 className="w-10 h-10 text-gray-900 animate-spin" />
        </div>
      }
    >
      <OthersPageContent />
    </Suspense>
  );
}
