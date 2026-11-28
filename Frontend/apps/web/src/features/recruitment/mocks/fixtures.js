/**
 * Recruitment fixtures (MOCK ONLY). Titles and descriptions are i18n keys so
 * both locales read correctly; candidate names are sample people, not staff.
 *
 * The pipeline stages are the ones the API accepts (PIPELINE_STAGES). A
 * candidate who reaches `hired` is handed to the shared employee store — there
 * is no second, disconnected employee record.
 */
export const PIPELINE_STAGES = [
  'applied',
  'screening',
  'shortlisted',
  'interview',
  'assessment',
  'offer',
  'hired',
  'rejected',
];

export const JOBS_SEED = [
  {
    id: 'job_1',
    titleKey: 'frontendEngineer',
    dept: 'engineering',
    designationKey: 'frontend',
    employmentType: 'full_time',
    site: 'Baneshwor',
    openings: 2,
    status: 'open',
    postedAt: '2026-10-01',
    hiringManagerId: 'u_anita',
  },
  {
    id: 'job_2',
    titleKey: 'qaEngineer',
    dept: 'engineering',
    designationKey: 'qa',
    employmentType: 'full_time',
    site: 'Baneshwor',
    openings: 1,
    status: 'open',
    postedAt: '2026-09-24',
    hiringManagerId: 'u_ramesh',
  },
  {
    id: 'job_3',
    titleKey: 'productDesigner',
    dept: 'design',
    designationKey: 'design',
    employmentType: 'contract',
    site: 'Lalitpur',
    openings: 1,
    status: 'paused',
    postedAt: '2026-09-12',
    hiringManagerId: 'u_aarav',
  },
];

export const CANDIDATES_SEED = [
  {
    id: 'cand_1',
    name: 'Bina Maharjan',
    email: 'bina.maharjan@example.com',
    phone: '+977 98-5500-2001',
    jobId: 'job_1',
    stage: 'interview',
    source: 'referral',
    appliedAt: '2026-10-02',
    rating: 4,
    note: 'Strong React portfolio; two rounds done.',
  },
  {
    id: 'cand_2',
    name: 'Sujan Tamang',
    email: 'sujan.tamang@example.com',
    phone: '+977 98-5500-2002',
    jobId: 'job_1',
    stage: 'screening',
    source: 'linkedin',
    appliedAt: '2026-10-06',
    rating: 3,
    note: 'Portfolio review pending.',
  },
  {
    id: 'cand_3',
    name: 'Rekha Koirala',
    email: 'rekha.koirala@example.com',
    phone: '+977 98-5500-2003',
    jobId: 'job_2',
    stage: 'offer',
    source: 'jobBoard',
    appliedAt: '2026-09-28',
    rating: 5,
    note: 'Offer drafted; waiting on candidate.',
  },
  {
    id: 'cand_4',
    name: 'Nirajan Bista',
    email: 'nirajan.bista@example.com',
    phone: '+977 98-5500-2004',
    jobId: 'job_2',
    stage: 'applied',
    source: 'careersPage',
    appliedAt: '2026-10-08',
    rating: null,
    note: '',
  },
  {
    id: 'cand_5',
    name: 'Sabina Lama',
    email: 'sabina.lama@example.com',
    phone: '+977 98-5500-2005',
    jobId: 'job_3',
    stage: 'shortlisted',
    source: 'dribbble',
    appliedAt: '2026-09-18',
    rating: 4,
    note: 'Portfolio fits the brand system.',
  },
  {
    id: 'cand_6',
    name: 'Deepak Chaudhary',
    email: 'deepak.chaudhary@example.com',
    phone: '+977 98-5500-2006',
    jobId: 'job_1',
    stage: 'rejected',
    source: 'jobBoard',
    appliedAt: '2026-09-20',
    rating: 2,
    note: 'Not enough frontend depth for this role.',
  },
];

export const INTERVIEWS_SEED = [
  {
    id: 'int_1',
    candidateId: 'cand_1',
    jobId: 'job_1',
    at: '2026-11-02T11:00:00+05:45',
    mode: 'video',
    interviewer: 'Anita Thapa',
    status: 'scheduled',
  },
  {
    id: 'int_2',
    candidateId: 'cand_3',
    jobId: 'job_2',
    at: '2026-11-03T14:30:00+05:45',
    mode: 'onsite',
    interviewer: 'Ramesh Adhikari',
    status: 'scheduled',
  },
];
