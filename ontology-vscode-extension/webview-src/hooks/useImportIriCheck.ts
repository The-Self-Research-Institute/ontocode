import { useCallback, useEffect, useRef, useState } from "react";
import apiClient from "../services/apiClient";
import { draftBodyFields, withDraftScope } from "../utils/draftScope";
import { ImportCheckAnswer, answerFromCheckError, quickImportAnswer } from "../utils/importIri";

export const IMPORT_CHECK_DELAY_MS = 600;

interface Options {
  projectId?: string | null;
  enabled: boolean;
  existing: string[];
  originalIri?: string;
}

export function useImportIriCheck(iri: string, { projectId, enabled, existing, originalIri }: Options) {
  const [answer, setAnswer] = useState<ImportCheckAnswer | null>(null);
  const [checking, setChecking] = useState(false);
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const immediate = useRef<string | null>(null);
  const current = useRef(iri);
  current.current = iri;

  const cancel = useCallback(() => {
    sequence.current += 1;
    controller.current?.abort();
    controller.current = null;
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = null;
  }, []);

  const run = useCallback(
    async (value: string) => {
      const mine = ++sequence.current;
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      setChecking(true);
      try {
        const result = await apiClient.post<ImportCheckAnswer>(
          withDraftScope(`/api/ontology/metadata/${projectId}/imports/check`),
          { importIri: value.trim(), ...draftBodyFields() },
          { signal: abort.signal },
        );
        if (mine === sequence.current) {
          setAnswer(result?.message ? result : null);
        }
      } catch (error) {
        if (mine === sequence.current && !abort.signal.aborted) {
          setAnswer(answerFromCheckError(error));
        }
      } finally {
        if (mine === sequence.current) {
          setChecking(false);
        }
      }
    },
    [projectId],
  );

  const settle = useCallback(
    (value: string): boolean => {
      cancel();
      setChecking(false);
      const quick = quickImportAnswer(value, { ready: enabled && !!projectId, existing, originalIri });
      if (quick.settled) {
        setAnswer(quick.answer);
      }
      return quick.settled;
    },
    [cancel, enabled, projectId, existing, originalIri],
  );

  useEffect(() => {
    if (settle(iri)) {
      return cancel;
    }
    if (immediate.current === iri) {
      immediate.current = null;
      void run(iri);
      return cancel;
    }
    timer.current = setTimeout(() => void run(iri), IMPORT_CHECK_DELAY_MS);
    return cancel;
  }, [iri, settle, run, cancel]);

  const checkNow = useCallback(
    (value: string) => {
      if (value !== current.current) {
        immediate.current = value;
        return;
      }
      if (!settle(value)) {
        void run(value);
      }
    },
    [settle, run],
  );

  return { answer, checking, checkNow };
}
