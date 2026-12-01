export interface DLQueryResult {
  type: 'class' | 'individual';
  iri: string;
  label: string;
  description?: string;
}

export interface DLQueryResponse {
  success: boolean;
  async?: boolean;
  jobId?: string;
  status?: string;
  queuePosition?: number;
  estimatedWaitTimeMs?: number;
  query?: string;
  queryType?: string[];
  results?: {
    superclasses?: DLQueryResult[];
    directSuperclasses?: DLQueryResult[];
    subclasses?: DLQueryResult[];
    directSubclasses?: DLQueryResult[];
    equivalentClasses?: DLQueryResult[];
    instances?: DLQueryResult[];
    directInstances?: DLQueryResult[];
  };
  executionTime?: number;
  executionTimeMs?: number;
  error?: string;
  downgradedWarning?: string;
}

export interface DLQueryJobUpdate {
  jobId: string;
  projectId: string;
  status: string;
  queuePosition?: number;
  estimatedWaitTimeMs?: number;
  message?: string;
  executionTimeMs?: number;
  result?: DLQueryResponse['results'];
  error?: string;
}
