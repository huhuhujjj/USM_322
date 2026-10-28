// ISO date-only strings avoid browser timezone shifts. Both boundary days are included.
export function isAffectedOnDate(notice, date) {
  if (!date) return true;
  // Completed works stop affecting the corridor on the recorded actual end date.
  const endDate = notice.status === 'Completed' && notice.actualEnd
    ? notice.actualEnd
    : notice.endDate;
  return Boolean(notice.startDate && endDate
    && notice.startDate <= date && date <= endDate);
}

// Apply only after role visibility has been checked by visibleNotices().
export function filterNotices(notices, subscriptions, {
  query = '', status = 'ALL', subscribedOnly = false, affectedOn = ''
} = {}) {
  const keyword = query.trim().toLowerCase();
  return notices.filter(notice => {
    if (status !== 'ALL' && notice.status !== status) return false;
    if (subscribedOnly && !subscriptions.includes(notice.id)) return false;
    if (!isAffectedOnDate(notice, affectedOn)) return false;
    return !keyword || [notice.id, notice.title, notice.area, notice.impact, notice.advice]
      .join(' ').toLowerCase().includes(keyword);
  });
}
