import { api } from './client';

export type MinimumSubject = 'work-items' | 'tickets';

export interface MinimumDocItem {
  code: string;
  name: string;
  how: string;
  state: 'LISTO' | 'PENDIENTE' | 'NO_APLICA' | 'SI_OCURRE';
  /** Condicional: cuándo se exige. */
  when?: string | null;
  source: 'AUTO' | 'MANUAL' | 'CLIENTE' | null;
  detail: string | null;
  filename: string | null;
  canMarkNotApplicable: boolean;
}

export interface MinimumChecklist {
  items: MinimumDocItem[];
  done: number;
  total: number;
  missing: string[];
}

export interface MinimumSummary {
  type: 'RQ' | 'TICKET';
  id: number;
  code: string | null;
  title: string;
  status: string;
  priority: string | null;
  done: number;
  total: number;
  missing: string[];
}

const base = (s: MinimumSubject, id: number) => `/minimum-docs/${s}/${id}`;

export const minimumDocsApi = {
  get: (s: MinimumSubject, id: number) => api.get<MinimumChecklist>(base(s, id)).then((r) => r.data),
  mark: (s: MinimumSubject, id: number, code: string, input: { status: 'LISTO' | 'NO_APLICA' | 'OCURRIO'; note?: string; file?: File | null }) => {
    const form = new FormData();
    form.append('status', input.status);
    if (input.note) form.append('note', input.note);
    if (input.file) form.append('file', input.file, input.file.name);
    return api.post<MinimumChecklist>(`${base(s, id)}/${code}`, form).then((r) => r.data);
  },
  reset: (s: MinimumSubject, id: number, code: string) => api.delete<MinimumChecklist>(`${base(s, id)}/${code}`).then((r) => r.data),
  download: async (s: MinimumSubject, id: number, code: string, filename: string) => {
    const res = await api.get(`${base(s, id)}/${code}/file`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  forProject: (projectId: number) => api.get<MinimumSummary[]>(`/projects/${projectId}/minimum-docs`).then((r) => r.data),
};
