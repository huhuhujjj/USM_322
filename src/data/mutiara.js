export const CONTRACTORS = [
  { id: 'CTR-01', name: 'Penang Works Consortium Sdn Bhd' },
  { id: 'CTR-02', name: 'Mutiara Infra Builders Sdn Bhd' }
];

export const AREA_PRESETS = [
  { id: 'jelutong', area: 'Jelutong corridor (demo area)', lat: 5.3946, lng: 100.3051 },
  { id: 'georgetown', area: 'George Town approach (demo area)', lat: 5.4164, lng: 100.3295 },
  { id: 'bayan-lepas', area: 'Bayan Lepas route section (demo area)', lat: 5.3276, lng: 100.2856 },
  { id: 'air-itam', area: 'Air Itam link road (demo area)', lat: 5.3986, lng: 100.2792 },
  { id: 'pulau-tikus', area: 'Pulau Tikus walkway (demo area)', lat: 5.4288, lng: 100.3099 },
  { id: 'gelugor-usm', area: 'Gelugor / USM station zone (demo area)', lat: 5.3562, lng: 100.3025 },
  { id: 'sungai-nibong', area: 'Sungai Nibong transit hub (demo area)', lat: 5.3392, lng: 100.2981 }
];

export const CHANGE_KINDS = { EXTENSION: 'Extension Request', EARLY: 'Early Completion' };
export const FEEDBACK_TYPES = ['Traffic', 'Construction Noise', 'Access Issue', 'Pedestrian Safety', 'Other'];
export const FEEDBACK_STATUSES = ['Submitted', 'Under Review', 'In Progress', 'Resolved'];

export const noticeSeed = [
  {
    id: 'MN-001', title: 'Simulated station-area utility works', area: 'Jelutong corridor (demo area)',
    startDate: '2026-10-20', endDate: '2026-11-07', status: 'Published', ownerId: 'CTR-01',
    impact: 'Short daytime lane narrowing and intermittent pedestrian diversions may occur.',
    advice: 'Allow extra travel time and follow on-site signs. Use alternative pedestrian crossings where marked.',
    pdfReport: { name: 'MN-001_Jelutong_Utility_Works_Application.pdf', sizeKb: 420 },
    lat: 5.3946, lng: 100.3051
  },
  {
    id: 'MN-002', title: 'Simulated traffic-management setup', area: 'George Town approach (demo area)',
    startDate: '2026-10-28', endDate: '2026-11-14', status: 'Published', ownerId: 'CTR-02',
    impact: 'Temporary traffic-management equipment may affect turning movements during setup.',
    advice: 'Plan journeys before travel and consider public transport where practical.',
    pdfReport: { name: 'MN-002_GeorgeTown_TMP_Report.pdf', sizeKb: 580 },
    lat: 5.4164, lng: 100.3295
  },
  {
    id: 'MN-003', title: 'Simulated overnight inspection activity', area: 'Bayan Lepas route section (demo area)',
    startDate: '2026-11-03', endDate: '2026-11-05', status: 'Published', ownerId: 'CTR-01',
    impact: 'Limited overnight work may create temporary noise near the work zone.',
    advice: 'Residents should keep windows closed where suitable and refer to future notices for timing updates.',
    pdfReport: { name: 'MN-003_BayanLepas_Inspection_Permit.pdf', sizeKb: 315 },
    lat: 5.3276, lng: 100.2856
  },
  {
    id: 'MN-004', title: 'Simulated drainage upgrading (awaiting review)', area: 'Air Itam link road (demo area)',
    startDate: '2026-11-12', endDate: '2026-12-04', status: 'Pending', ownerId: 'CTR-02',
    impact: 'One lane may be closed during drainage upgrading if the submission is approved.',
    advice: 'Details are provisional and will only be published after authority review.',
    pdfReport: { name: 'MN-004_AirItam_Drainage_Engineering_Report.pdf', sizeKb: 740 },
    lat: 5.3986, lng: 100.2792
  },
  {
    id: 'MN-005', title: 'Simulated footpath renewal (draft)', area: 'Pulau Tikus walkway (demo area)',
    startDate: '2026-11-20', endDate: '2026-12-10', status: 'Draft', ownerId: 'CTR-01',
    impact: 'Footpath sections may be closed in stages during renewal works.',
    advice: 'Draft record — not submitted for review and not visible to community users.',
    pdfReport: { name: 'MN-005_PulauTikus_Footpath_Draft.pdf', sizeKb: 290 },
    lat: 5.4288, lng: 100.3099
  }
];

export const feedbackSeed = [
  {
    id: 'MC-2026-DEMO01', type: 'Pedestrian Safety',
    location: 'Jelutong corridor (demo area)', status: 'In Progress',
    message: 'Temporary walkway barriers near the bus stop narrow the pedestrian path during evening peak hours.',
    reply: 'Site marshal team has been instructed to widen the barrier buffer by 1.2m and add reflective signage.',
    repliedAt: 1761105600000, createdAt: 1761019200000
  },
  {
    id: 'MC-2026-DEMO02', type: 'Construction Noise',
    location: 'Bayan Lepas route section (demo area)', status: 'Under Review',
    message: 'Requesting advance notice of exact hours for overnight testing equipment near residential blocks.',
    reply: 'Acoustic monitoring schedule is being verified with the corridor engineer.',
    repliedAt: 1761148800000, createdAt: 1761112800000
  }
];
